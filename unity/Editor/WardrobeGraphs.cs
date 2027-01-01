using System;
using System.Collections.Generic;
using System.Linq;
using BS.VisualScripting;
using Unity.VisualScripting;
using UnityEngine;

namespace AltspaceVRKit.Dressing
{
    // The two graphs of a set: one shows and sizes what the page says is worn, the other turns its sleeves every frame.
    public static partial class Wardrobe
    {
        // the words src/features/wardrobe/wardrobe.ts shares; a test holds both sides to them
        public const string ShownMessage = ":shown", Mark = "|";
        public const string GarmentWord = ":", ClothesSizeWord = "=", HatSizeWord = "^", MineWord = "me", BendsWord = "bends", RestsWord = "rests";

        const string WornVariable = "Worn", MineVariable = "Mine", BendsVariable = "Bends", RestsVariable = "Rests ", IsShownVariable = "Is shown";
        const string SaysVariable = "Says ", GarmentVariable = "Garment ", ClothVariable = "Cloth ", SpotVariable = "Spot ", SizeVariable = "Size ", FrameVariable = "Frame ";
        const string SaysSizeVariable = "Says size ", SaysHatSizeVariable = "Says hat size ", SleevesVariable = "Sleeves";
        const string HatScaleVariable = "Hat scale", HatAtVariable = "Hat at", RoomVariable = "Room ";
        const string ReadingsVariable = "Readings", StrayedVariable = "Strayed", WideVariable = "Wide", TallVariable = "Tall", DeepVariable = "Deep";

        // For the wearer the app hangs a head's things on their eyes, for everyone else on the head's bone, which looks backwards
        // (measured on SDK 4.0.50).
        static readonly Vector3 HeadFromEyes = new Vector3(0f, -0.085f, -0.09f);
        static readonly Quaternion HeadUpright = Quaternion.Euler(0f, 180f, 0f);
        // Invisible: only mirrors show it to the wearer
        const int OutOfOwnView = 21;

        // a joint that isn't on its wearer yet gives a size no player has
        const float LeastSize = 0.4f, MostSize = 2.5f;
        // shoulders rise with a raised arm, so another size counts only once it has stayed for this many messages
        const float SizeStrays = 0.05f, StrayedLong = 3f;
        // the joints reach their wearer a moment after the first message, so each of the first readings counts at once
        const float FirstReadings = 3f;

        // a hand nearer or further from the elbow than this, in forearms, isn't where the avatar shows it
        const float HandNearest = 0.63f, HandFurthest = 1.42f;
        // how a right arm hangs beside its chest on a flat screen, where the empty hand hovers unseen
        static readonly Vector3 UpperArmHangs = new Vector3(0.156f, -0.988f, 0f), ForearmHangs = new Vector3(0.05f, -0.965f, 0.259f);

        static void Follow(GameObject holder, int number, Design design, Rig rig)
        {
            var variables = GraphHolder.Need<Variables>(holder);
            variables.declarations.Clear();
            void Set(string name, object value) => variables.declarations.Set(name, value);
            string Said(string word) => $"{Mark}{number}{word}{Mark}";
            // every wearer has a size, so this word alone tells whether the set is on anyone
            Set(WornVariable, $"{Mark}{number}{ClothesSizeWord}");
            Set(MineVariable, Said(MineWord));
            Set(BendsVariable, Said(BendsWord));
            foreach (var side in Sides) Set(RestsVariable + side, Said(RestsWord + side));
            for (var step = 0; step < design.ClothesSizes; step++) Set(SaysSizeVariable + step, Said(ClothesSizeWord + step));
            for (var step = 0; step < design.hatSizes.Length; step++) Set(SaysHatSizeVariable + step, Said(HatSizeWord + step));
            foreach (var garment in design.Garments)
            {
                Set(SaysVariable + garment.name, Said(GarmentWord + garment.name));
                Set(GarmentVariable + garment.name, rig.worn[garment.name]);
            }
            foreach (var hat in design.hats)
                foreach (var (surface, index) in Surfaces(rig.worn[hat.name].transform)) Set($"{ClothVariable}{hat.name} {index}", surface.gameObject);
            foreach (var garment in design.clothes)
                foreach (var (surface, index) in Surfaces(rig.worn[garment.name].transform)) Set($"{ClothVariable}{garment.name} {index}", surface);
            foreach (var (name, spot) in rig.spots) Set(SpotVariable + name, spot);
            foreach (var (name, size) in rig.sizes) Set(SizeVariable + name, size);
            foreach (var (key, percents) in design.rooms) Set(RoomVariable + key, percents[0]);
            Set(SleevesVariable, rig.sleeves.gameObject);
            Set(HatScaleVariable, design.hatSizes[0]);
            Set(HatAtVariable, Vector3.zero);
            Set(IsShownVariable, false);
            foreach (var count in new[] { ReadingsVariable, StrayedVariable }) Set(count, 0f);
            foreach (var measured in new[] { WideVariable, TallVariable }) Set(measured, 1f);
            GraphHolder.Changed(variables);
            foreach (var old in holder.GetComponents<ScriptMachine>()) UnityEditor.Undo.DestroyObjectImmediate(old);
            GraphHolder.Attach($"{design.graphFolder}{design.name}.asset", seed => WriteShown(seed, design, rig), holder);
            FollowArms(design, rig);
        }

        static void FollowArms(Design design, Rig rig)
        {
            var variables = GraphHolder.Need<Variables>(rig.sleeves.gameObject);
            foreach (var (name, parent, next) in ArmParts)
            {
                foreach (var frame in new[] { name, parent }) variables.declarations.Set(FrameVariable + frame, rig.frames[frame]);
                foreach (var spot in new[] { name, next }) variables.declarations.Set(SpotVariable + spot, rig.spots[spot]);
            }
            variables.declarations.Set(MineVariable, false);
            variables.declarations.Set(DeepVariable, 1f);
            foreach (var side in Sides) variables.declarations.Set(RestsVariable + side, false);
            GraphHolder.Changed(variables);
            GraphHolder.Attach($"{design.graphFolder}{design.name} sleeves.asset", seed => WriteSleeves(seed, design), rig.sleeves.gameObject);
        }

        static IEnumerable<(Renderer surface, int index)> Surfaces(Transform garment) =>
            garment.GetComponentsInChildren<Renderer>(true).Select((surface, index) => (surface, index));

        static ValueOutput Read(GraphWriter writer, string name) => writer.Get(VariableKind.Object, name);

        static ValueOutput PlaceOf(GraphWriter writer, string joint) => writer.Member(typeof(Transform), "position", Read(writer, SpotVariable + joint));

        static ValueOutput Apart(GraphWriter writer, ValueOutput one, ValueOutput other) =>
            writer.Call(typeof(Vector3), "Distance", new[] { typeof(Vector3), typeof(Vector3) }, null, one, other).result;

        static ValueOutput Scaled(GraphWriter writer, object vector, object factor) =>
            writer.Call(typeof(Vector3), "LerpUnclamped", new[] { typeof(Vector3), typeof(Vector3), typeof(float) }, null, Vector3.zero, vector, factor).result;

        static ValueOutput Point(GraphWriter writer, object across, object above, object ahead) =>
            writer.Call(typeof(Vector3), ".ctor", new[] { typeof(float), typeof(float), typeof(float) }, null, across, above, ahead).result;

        static SetMember Put(GraphWriter writer, string member, ValueOutput transform, ValueOutput value) =>
            writer.SetMember(typeof(Transform), member, transform, value);

        static InvokeMember Switch(GraphWriter writer, ValueOutput target, ValueOutput isOn) =>
            writer.Call(typeof(GameObject), "SetActive", new[] { typeof(bool) }, target, isOn);

        static FlowGraph WriteShown(string seed, Design design, Rig rig)
        {
            var writer = new GraphWriter(seed);
            var told = writer.Add(new OnJsReturnValue());
            told.id.SetDefaultValue(design.name + ShownMessage);
            ValueOutput Says(string variable) => writer.Call(typeof(string), "Contains", new[] { typeof(string) }, told.result, Read(writer, variable)).result;
            var isWorn = Says(WornVariable);
            // a set on nobody rests once it has put everything away
            var isBusy = writer.When(told.trigger, writer.Either(isWorn, Read(writer, IsShownVariable)));
            var path = new GraphPath(writer, isBusy.ifTrue).Do(writer.Set(VariableKind.Object, IsShownVariable, isWorn));

            // the value of the size that is said, or the one before while none is
            SetVariable Step(string variable, string says, IReadOnlyList<object> values) =>
                writer.Set(VariableKind.Object, variable, values.Select((value, step) => (value, step))
                    .Aggregate(Read(writer, variable), (otherwise, size) => writer.Choose(Says(says + size.step), size.value, otherwise)));

            path.Do(Step(HatScaleVariable, SaysHatSizeVariable, design.hatSizes.Cast<object>().ToArray()));
            // a hat grows about its own band, or a larger one would rise off the head
            path.Do(Step(HatAtVariable, SaysHatSizeVariable, design.hatSizes.Select(scale => (object)((design.hatBand - design.rest["Head"]) * (1f - scale))).ToArray()));
            foreach (var (key, percents) in design.rooms) path.Do(Step(RoomVariable + key, SaysSizeVariable, percents.Cast<object>().ToArray()));

            var isMine = Says(MineVariable);
            WriteHats(writer, path, design, rig, isMine);
            WriteRoom(writer, path, design, rig);
            foreach (var garment in design.Garments) path.Do(Switch(writer, Read(writer, GarmentVariable + garment.name), Says(SaysVariable + garment.name)));

            var bends = Says(BendsVariable);
            foreach (var joint in new[] { "Hips", "Chest" }) path.Do(Switch(writer, writer.Member(typeof(Transform), "gameObject", Read(writer, SpotVariable + joint)), bends));
            var sleeves = Read(writer, SleevesVariable);
            path.Do(writer.Set(VariableKind.Object, MineVariable, isMine, sleeves));
            foreach (var side in Sides) path.Do(writer.Set(VariableKind.Object, RestsVariable + side, Says(RestsVariable + side), sleeves));
            var sleeved = design.clothes.Where(garment => SkinnedTo(garment).Overlaps(ArmNames)).ToList();
            path.Do(Switch(writer, sleeves, sleeved.Aggregate(writer.Constant(false), (isAny, garment) => writer.Either(isAny, Says(SaysVariable + garment.name)))));

            var isBending = writer.When(path.End, bends);
            writer.Flow(isBending.ifFalse, writer.Set(VariableKind.Object, ReadingsVariable, writer.Constant(0f)).assign);
            WriteMeasure(writer, isBending.ifTrue, design, isMine);
            return writer.graph;
        }

        static void WriteHats(GraphWriter writer, GraphPath path, Design design, Rig rig, ValueOutput isMine)
        {
            foreach (var hat in design.hats)
            {
                foreach (var (surface, index) in Surfaces(rig.worn[hat.name].transform))
                    path.Do(writer.SetMember(typeof(GameObject), "layer", Read(writer, $"{ClothVariable}{hat.name} {index}"), writer.Choose(isMine, OutOfOwnView, surface.gameObject.layer)));
                var placed = writer.Member(typeof(GameObject), "transform", Read(writer, GarmentVariable + hat.name));
                path.Do(Put(writer, "localScale", placed, Scaled(writer, Vector3.one, Read(writer, HatScaleVariable))));
                path.Do(Put(writer, "localPosition", placed, Read(writer, HatAtVariable)));
            }
            var head = Read(writer, SpotVariable + "Head");
            // a larger hat is worn by a larger head, whose eyes lie as much further from its bone
            path.Do(Put(writer, "localPosition", head, writer.Choose(isMine, Scaled(writer, HeadFromEyes, Read(writer, HatScaleVariable)), Vector3.zero)));
            path.Do(Put(writer, "localRotation", head, writer.Choose(isMine, Quaternion.identity, HeadUpright)));
        }

        static void WriteRoom(GraphWriter writer, GraphPath path, Design design, Rig rig)
        {
            foreach (var garment in design.clothes)
                foreach (var (surface, index) in Surfaces(rig.worn[garment.name].transform))
                    foreach (var (key, _) in design.rooms)
                    {
                        var shape = ((SkinnedMeshRenderer)surface).sharedMesh.GetBlendShapeIndex(key);
                        if (shape < 0) continue;
                        path.Do(writer.Call(typeof(SkinnedMeshRenderer), "SetBlendShapeWeight", new[] { typeof(int), typeof(float) },
                            Read(writer, $"{ClothVariable}{garment.name} {index}"), shape, Read(writer, RoomVariable + key)));
                    }
        }

        // How large the wearer is beside the avatar the garments were made on, read off the joints: across the shoulders and up the
        // trunk, with the depth between the two, as nothing measures it. A limb's own bone gives its length.
        static void WriteMeasure(GraphWriter writer, ControlOutput source, Design design, ValueOutput isMine)
        {
            ValueOutput left = PlaceOf(writer, "LeftUpperArm"), right = PlaceOf(writer, "RightUpperArm");
            var middle = writer.Call(typeof(Vector3), "Lerp", new[] { typeof(Vector3), typeof(Vector3), typeof(float) }, null, left, right, 0.5f).result;
            float RestApart(string one, string other) => Vector3.Distance(design.rest[one], design.rest[other]);
            var wideNow = writer.Set(VariableKind.Flow, "wide now", writer.Share(Apart(writer, left, right), RestApart("LeftUpperArm", "RightUpperArm")));
            var tallNow = writer.Set(VariableKind.Flow, "tall now", writer.Share(Apart(writer, middle, PlaceOf(writer, "Hips")), Vector3.Distance(design.Middle, design.rest["Hips"])));
            writer.Chain(source, new[] { wideNow, tallNow });
            ValueOutput wide = writer.Get(VariableKind.Flow, "wide now"), tall = writer.Get(VariableKind.Flow, "tall now");
            ValueOutput IsSize(ValueOutput size) => writer.Both(writer.IsOver(size, LeastSize), writer.Not(writer.IsOver(size, MostSize)));
            var isBody = writer.When(tallNow.assigned, writer.Both(IsSize(wide), IsSize(tall)));

            ValueOutput HasStrayed(ValueOutput now, string measured) =>
                writer.IsOver(writer.Call(typeof(Mathf), "Abs", new[] { typeof(float) }, null, writer.Minus(now, Read(writer, measured))).result, SizeStrays);
            var strayed = writer.Set(VariableKind.Object, StrayedVariable,
                writer.Choose(writer.Either(HasStrayed(wide, WideVariable), HasStrayed(tall, TallVariable)), writer.Plus(Read(writer, StrayedVariable), 1f), 0f));
            writer.Flow(isBody.ifTrue, strayed.assign);
            var counted = writer.Set(VariableKind.Object, ReadingsVariable, writer.Plus(Read(writer, ReadingsVariable), 1f));
            writer.Flow(strayed.assigned, counted.assign);
            var isNew = writer.When(counted.assigned, writer.Either(writer.Not(writer.IsOver(Read(writer, ReadingsVariable), FirstReadings + 0.5f)), writer.IsOver(Read(writer, StrayedVariable), StrayedLong - 0.5f)));

            var deep = writer.Times(writer.Plus(Read(writer, WideVariable), Read(writer, TallVariable)), 0.5f);
            SetMember Stretch(string part, ValueOutput across, ValueOutput along) => Put(writer, "localScale", Read(writer, SizeVariable + part), Point(writer, across, along, deep));
            var take = new GraphPath(writer, isNew.ifTrue)
                .Do(writer.Set(VariableKind.Object, StrayedVariable, writer.Constant(0f)))
                .Do(writer.Set(VariableKind.Object, WideVariable, wide))
                .Do(writer.Set(VariableKind.Object, TallVariable, tall))
                .Do(Stretch("Chest", Read(writer, WideVariable), Read(writer, TallVariable)))
                .Do(Stretch("Hips", deep, Read(writer, TallVariable)))
                .Do(Stretch("Spine", deep, Read(writer, TallVariable)))
                .Do(writer.Set(VariableKind.Object, DeepVariable, deep, Read(writer, SleevesVariable)));

            // the joints of a limb may come onto their wearer later than the trunk's
            var limbs = Limbs.Select(limb =>
            {
                var length = writer.Call(typeof(Mathf), "Clamp", new[] { typeof(float), typeof(float), typeof(float) }, null,
                    writer.Share(Apart(writer, PlaceOf(writer, limb.name), PlaceOf(writer, limb.next)), RestApart(limb.name, limb.next)), LeastSize, MostSize).result;
                // the wearer's own forearm joint lies in their hand, so it measures nothing
                return Stretch(limb.name, deep, ArmNames.Contains(limb.name) ? writer.Choose(isMine, deep, length) : length);
            }).ToArray();
            foreach (var end in new[] { take.End, isNew.ifFalse }) writer.Flow(end, limbs[0].assign);
            for (var index = 1; index < limbs.Length; index++) writer.Flow(limbs[index - 1].assigned, limbs[index].assign);
        }

        // Others see the sleeves on the avatar's own joints. The wearer's page has no joints for the arms its avatar shows, so it
        // works out the same pose for its mirror. An aim constraint turns over as an arm swings past its side, so this graph turns
        // each part the shortest way from how it rests in the frame it hangs from.
        static FlowGraph WriteSleeves(string seed, Design design)
        {
            var writer = new GraphWriter(seed);
            var path = new GraphPath(writer, writer.Add(new LateUpdate()).trigger);
            foreach (var side in Sides)
            {
                string upper = side + "UpperArm", lower = side + "LowerArm", hand = side + "Hand";
                float upperArmLong = Vector3.Distance(design.rest[upper], design.rest[lower]), forearmLong = Vector3.Distance(design.rest[lower], design.rest[hand]);
                var outwards = new Vector3(side == "Left" ? -1f : 1f, 1f, 1f);
                ValueOutput isMine = Read(writer, MineVariable), rests = Read(writer, RestsVariable + side), deep = Read(writer, DeepVariable);
                ValueOutput Turned(string by, Vector3 way) => writer.Call(typeof(Transform), "TransformDirection", new[] { typeof(Vector3) }, Read(writer, by), way).result;
                ValueOutput From(ValueOutput start, ValueOutput way, float far) => writer.Plus(start, Scaled(writer, way, writer.Times(deep, far)));
                // the upper arm's own bone runs along its Y
                ValueOutput AlongUpperArm() => Turned(SpotVariable + upper, Vector3.up);
                ValueOutput Hanging(Vector3 rightArm) => Turned(FrameVariable + "Chest", Vector3.Scale(rightArm, outwards));

                var shoulder = PlaceOf(writer, upper);
                var bent = writer.Choose(rests, Hanging(UpperArmHangs), AlongUpperArm());
                var elbowNow = writer.Set(VariableKind.Flow, "elbow", writer.Choose(isMine, From(shoulder, bent, upperArmLong), PlaceOf(writer, lower)));
                ValueOutput elbow = writer.Get(VariableKind.Flow, "elbow"), wrist = writer.Get(VariableKind.Flow, "wrist");
                var reach = Apart(writer, elbow, PlaceOf(writer, hand));
                var isHandShown = writer.Both(writer.IsOver(reach, writer.Times(deep, forearmLong * HandNearest)), writer.IsOver(writer.Times(deep, forearmLong * HandFurthest), reach));
                var reaching = writer.Choose(isHandShown, PlaceOf(writer, hand), From(elbow, AlongUpperArm(), forearmLong));
                var own = writer.Choose(rests, From(elbow, Hanging(ForearmHangs), forearmLong), reaching);
                path.Do(elbowNow).Do(writer.Set(VariableKind.Flow, "wrist", writer.Choose(isMine, own, PlaceOf(writer, hand))));

                foreach (var (name, parent, next) in ArmParts.Where(part => part.name.StartsWith(side)))
                {
                    var (start, end) = name == upper ? (shoulder, elbow) : (elbow, wrist);
                    ValueOutput frame = Read(writer, FrameVariable + name);
                    ValueOutput InParent(ValueOutput place) => writer.Call(typeof(Transform), "InverseTransformPoint", new[] { typeof(Vector3) }, Read(writer, FrameVariable + parent), place).result;
                    path.Do(Put(writer, "localPosition", frame, InParent(start)));
                    var way = writer.Minus(InParent(end), writer.Member(typeof(Transform), "localPosition", frame));
                    path.Do(Put(writer, "localRotation", frame, writer.Call(typeof(Quaternion), "FromToRotation", new[] { typeof(Vector3), typeof(Vector3) }, null, design.rest[next] - design.rest[name], way).result));
                }
            }
            return writer.graph;
        }
    }
}
