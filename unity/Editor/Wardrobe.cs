using System;
using System.Collections.Generic;
using System.Linq;
using BS;
using Unity.VisualScripting;
using UnityEditor;
using UnityEngine;
using UnityEngine.SceneManagement;

namespace AltspaceVRKit.Dressing
{
    // Builds the sets of joints a wardrobe's clothes hang on, from garments the creator made: one set for each player who
    // can be dressed at once. The page hangs a set on its player; the graphs show, size and bend what it carries.
    public static partial class Wardrobe
    {
        // where the creator puts garments, each named as the page names it
        public const string HatsName = "Hats", ClothesName = "Clothes";
        // the joints of the avatar the garments were made on; move them for garments made on another
        public const string RestPoseName = "Rest pose";
        public const string SetsName = "Sets";
        public const string SetsVariable = "Sets", HatSizesVariable = "Hat sizes", HatBandVariable = "Hat band";
        // a list so named holds how far each size turns up the garments' shape key of that name, in percent
        public const string RoomEnding = " room";
        const string LeftOutOfBuilds = "EditorOnly";
        const int DefaultSets = 12;

        // from slim in light clothes to full over a hoodie
        static readonly (string key, float[] percents)[] DefaultRooms =
        {
            ("Chest", new[] { 10f, 25f, 50f, 100f }),
            ("Belly", new[] { 0f, 30f, 60f, 80f }),
            ("Hips", new[] { 0f, 12f, 30f, 75f }),
            ("Arms", new[] { 0f, 0f, 5f, 50f }),
            ("Legs", new[] { 30f, 30f, 45f, 50f }),
        };
        static readonly float[] DefaultHatSizes = { 1f, 1.12f, 1.25f };
        static readonly Vector3 DefaultHatBand = new Vector3(0f, 1.65f, -0.03f);

        // named as src/features/wardrobe/joints.ts names them, where they are on the SDK's Play mode avatar with its arms out
        static readonly (string name, Vector3 at)[] DefaultRestPose =
        {
            ("Head", new Vector3(0f, 1.499f, -0.026f)),
            ("Hips", new Vector3(0f, 0.905f, -0.012f)),
            ("Chest", new Vector3(0f, 1.143f, -0.025f)),
            ("LeftUpperArm", new Vector3(-0.167f, 1.372f, -0.076f)),
            ("LeftLowerArm", new Vector3(-0.457f, 1.341f, -0.084f)),
            ("LeftHand", new Vector3(-0.707f, 1.342f, -0.045f)),
            ("LeftUpperLeg", new Vector3(-0.086f, 0.905f, -0.012f)),
            ("LeftLowerLeg", new Vector3(-0.111f, 0.500f, -0.030f)),
            ("LeftFoot", new Vector3(-0.139f, 0.082f, -0.078f)),
            ("RightUpperArm", new Vector3(0.167f, 1.372f, -0.076f)),
            ("RightLowerArm", new Vector3(0.457f, 1.341f, -0.084f)),
            ("RightHand", new Vector3(0.707f, 1.342f, -0.045f)),
            ("RightUpperLeg", new Vector3(0.086f, 0.905f, -0.012f)),
            ("RightLowerLeg", new Vector3(0.111f, 0.500f, -0.030f)),
            ("RightFoot", new Vector3(0.139f, 0.082f, -0.078f)),
        };

        // what every set of one wardrobe is built from
        sealed class Design
        {
            public string name, graphFolder;
            public List<Transform> hats, clothes;
            public Dictionary<string, Vector3> rest;
            public List<(string key, float[] percents)> rooms;
            public float[] hatSizes;
            public Vector3 hatBand;
            public Vector3 Middle => (rest["LeftUpperArm"] + rest["RightUpperArm"]) / 2f;
            public IEnumerable<Transform> Garments => hats.Concat(clothes);
            public int ClothesSizes => rooms.Count == 0 ? 1 : rooms[0].percents.Length;
        }

        [MenuItem("Tools/AltspaceVR-Kit/Build a wardrobe")]
        static void BuildSelected()
        {
            var wardrobe = Selection.activeGameObject;
            if (wardrobe == null)
            {
                wardrobe = new GameObject("Wardrobe");
                // the page and the joints go by the name, so a second wardrobe needs one of its own
                GameObjectUtility.EnsureUniqueNameForSibling(wardrobe);
                Undo.RegisterCreatedObjectUndo(wardrobe, "Build a wardrobe");
                Selection.activeGameObject = wardrobe;
            }
            Debug.Log(Build(wardrobe), wardrobe);
        }

        // what was built, or what to do next
        public static string Build(GameObject wardrobe)
        {
            RequireAtOrigin(wardrobe.transform);
            Undo.RegisterFullObjectHierarchyUndo(wardrobe, "Build a wardrobe");
            NeedParts(wardrobe);
            var design = Read(wardrobe);
            if (!design.Garments.Any())
                return $"Wardrobe: {wardrobe.name} is ready for garments. Put what hangs from the head under {HatsName} and what bends with the body under {ClothesName}, each lined up with {RestPoseName}, then select {wardrobe.name} and run this again.";
            RequireNames(design);
            design.graphFolder = GraphFolderOf(wardrobe.scene);
            var count = (int)Variables.Object(wardrobe).Get(SetsVariable);
            if (count < 1) throw new InvalidOperationException($"{wardrobe.name} asks for {count} sets. Set its {SetsVariable} variable to the players who may be dressed at once, 1 or more.");
            var sets = Child(wardrobe.transform, SetsName);
            foreach (var spare in Children(sets).Skip(count).ToList()) Undo.DestroyObjectImmediate(spare.gameObject);
            for (var number = 1; number <= count; number++) BuildSet(Child(sets, $"Set {number}"), number, design);
            foreach (var source in new[] { HatsName, ClothesName, RestPoseName }) wardrobe.transform.Find(source).gameObject.SetActive(false);
            return $"Wardrobe: built {count} sets for {design.Garments.Count()} garments. {PageOptions(design, count)}";
        }

        // beside the scene, as the graphs hold its own garments and sizes
        static string GraphFolderOf(Scene scene)
        {
            if (string.IsNullOrEmpty(scene.path)) throw new InvalidOperationException("The scene has no file yet, and the wardrobe's graphs are kept beside it. Save the scene, then run this again.");
            return scene.path.Substring(0, scene.path.Length - ".unity".Length) + "/";
        }

        static void RequireAtOrigin(Transform wardrobe)
        {
            if (wardrobe.position == Vector3.zero && wardrobe.rotation == Quaternion.identity && wardrobe.lossyScale == Vector3.one) return;
            throw new InvalidOperationException($"{wardrobe.name} stands at {wardrobe.position}, or is turned or scaled. Garments are lined up with an avatar at the world's origin, so select an empty object at 0, 0, 0 with no turn and a scale of 1, and keep the furniture players see in an object of its own.");
        }

        static void NeedParts(GameObject wardrobe)
        {
            foreach (var name in new[] { HatsName, ClothesName, RestPoseName }) Child(wardrobe.transform, name).gameObject.tag = LeftOutOfBuilds;
            var pose = wardrobe.transform.Find(RestPoseName);
            foreach (var (name, at) in DefaultRestPose)
                if (pose.Find(name) == null) Child(pose, name).position = at;
            var variables = GraphHolder.Need<Variables>(wardrobe);
            var isNew = !variables.declarations.IsDefined(SetsVariable);
            GraphHolder.SetIfNew(variables, SetsVariable, DefaultSets);
            GraphHolder.SetIfNew(variables, HatSizesVariable, new AotList(DefaultHatSizes));
            GraphHolder.SetIfNew(variables, HatBandVariable, DefaultHatBand);
            // a list the creator took out stays out
            if (isNew) foreach (var (key, percents) in DefaultRooms) variables.declarations.Set(key + RoomEnding, new AotList(percents));
            GraphHolder.Changed(variables);
        }

        static Design Read(GameObject wardrobe)
        {
            var variables = wardrobe.GetComponent<Variables>().declarations;
            float[] Numbers(string name) => ((AotList)variables.Get(name)).Cast<object>().Select(Convert.ToSingle).ToArray();
            var design = new Design
            {
                name = wardrobe.name,
                hats = Children(wardrobe.transform.Find(HatsName)).ToList(),
                clothes = Children(wardrobe.transform.Find(ClothesName)).ToList(),
                rest = DefaultRestPose.ToDictionary(joint => joint.name, joint => wardrobe.transform.Find(RestPoseName).Find(joint.name).position),
                rooms = variables.Where(variable => variable.name.EndsWith(RoomEnding))
                    .Select(variable => (variable.name.Substring(0, variable.name.Length - RoomEnding.Length), Numbers(variable.name))).ToList(),
                hatSizes = Numbers(HatSizesVariable),
                hatBand = (Vector3)variables.Get(HatBandVariable),
            };
            var uneven = design.rooms.FirstOrDefault(room => room.percents.Length != design.ClothesSizes);
            if (uneven.key != null)
                throw new InvalidOperationException($"{uneven.key}{RoomEnding} holds {uneven.percents.Length} sizes and {design.rooms[0].key}{RoomEnding} {design.ClothesSizes}. Give every {RoomEnding.Trim()} list in {wardrobe.name}'s variables one percentage for each size.");
            return design;
        }

        static void RequireNames(Design design)
        {
            var twice = design.Garments.GroupBy(garment => garment.name).FirstOrDefault(group => group.Count() > 1);
            if (twice != null) throw new InvalidOperationException($"{design.name} has {twice.Count()} garments named {twice.Key}. The page tells them apart by name, so give each its own.");
            var marked = design.Garments.FirstOrDefault(garment => garment.name.Contains(Mark));
            if (marked != null) throw new InvalidOperationException($"The garment {marked.name} has {Mark} in its name, which the page uses to part one name from the next. Rename it.");
        }

        static void BuildSet(Transform set, int number, Design design)
        {
            var joints = design.rest.Keys.ToDictionary(joint => joint, joint => NeedJoint(set, $"{design.name} {number} {joint}"));
            // those of an earlier name
            foreach (var old in Children(set).Except(joints.Values).ToList()) Undo.DestroyObjectImmediate(old.gameObject);
            foreach (var (name, joint) in joints) joint.SetPositionAndRotation(design.rest[name], Quaternion.identity);
            Follow(set.gameObject, number, design, new Rig(design, joints));
        }

        // the joint itself stays through a rebuild, as the page knows it by its id
        static Transform NeedJoint(Transform set, string name)
        {
            var joint = Child(set, name);
            GraphHolder.NeedStableId(joint.gameObject);
            foreach (var old in Children(joint).ToList()) Undo.DestroyObjectImmediate(old.gameObject);
            return joint;
        }

        static IEnumerable<Transform> Children(Transform parent) => parent.Cast<Transform>();

        static Transform Child(Transform parent, string name)
        {
            var found = parent.Find(name);
            if (found != null) return found;
            var made = new GameObject(name);
            Undo.RegisterCreatedObjectUndo(made, "Build a wardrobe");
            made.transform.SetParent(parent, false);
            return made.transform;
        }

        // the options src/features/wardrobe/wardrobe.ts takes for this scene, to paste into the page
        static string PageOptions(Design design, int count)
        {
            string Entry(string garment, string place) => $"\"{garment}\": \"{place}\"";
            string PlaceOf(Transform garment)
            {
                var bones = SkinnedTo(garment);
                return bones.Overlaps(LegNames) && !bones.Overlaps(ArmNames) && !bones.Contains("Chest") ? "legs" : "top";
            }
            var places = design.hats.Select(hat => Entry(hat.name, "head")).Concat(design.clothes.Select(garment => Entry(garment.name, PlaceOf(garment))));
            return $"In the page: wireWardrobe(scene, store, game, {{ name: \"{design.name}\", sets: {count}, garments: {{ {string.Join(", ", places)} }}, " +
                   $"sizes: {{ clothes: {design.ClothesSizes}, hat: {design.hatSizes.Length} }}, storage }}). Garments of one place replace each other, so change a place where two may be worn together.";
        }
    }
}
