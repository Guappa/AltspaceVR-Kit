using System;
using System.Collections.Generic;
using System.Linq;
using UnityEditor;
using UnityEngine;
using UnityEngine.Animations;
using UnityEngine.Rendering;

namespace AltspaceVRKit.Dressing
{
    public static partial class Wardrobe
    {
        static readonly string[] Sides = { "Left", "Right" };

        // each part of an arm, what its frame hangs from and the joint it ends at
        static readonly (string name, string parent, string next)[] ArmParts = Sides.SelectMany(side => new[]
        {
            (side + "UpperArm", "Chest", side + "LowerArm"), (side + "LowerArm", side + "UpperArm", side + "Hand"),
        }).ToArray();
        static readonly (string name, string parent, string next)[] LegParts = Sides.SelectMany(side => new[]
        {
            (side + "UpperLeg", "Hips", side + "LowerLeg"), (side + "LowerLeg", side + "UpperLeg", side + "Foot"),
        }).ToArray();
        static readonly string[] ArmNames = ArmParts.Select(part => part.name).ToArray();
        static readonly string[] LegNames = LegParts.Select(part => part.name).ToArray();
        static IEnumerable<(string name, string parent, string next)> Limbs => ArmParts.Concat(LegParts);

        // the bones that move any of a garment's cloth
        static HashSet<string> SkinnedTo(Transform garment) =>
            new HashSet<string>(garment.GetComponentsInChildren<SkinnedMeshRenderer>(true).SelectMany(cloth => UsedBones(cloth).Select(index => cloth.bones[index].name)));

        static HashSet<int> UsedBones(SkinnedMeshRenderer cloth) =>
            new HashSet<int>(cloth.sharedMesh.GetAllBoneWeights().Where(weight => weight.weight > 0f).Select(weight => weight.boneIndex));

        // Avatars turn their bones in their own ways, so only where the joints are counts. Between them hang frames that aim
        // from joint to joint, and under each frame a size of its own stretches the cloth and nothing else.
        sealed class Rig
        {
            // the skinned mesh is culled by this box round the hips, so it holds the raised arms and the feet of the largest player
            const float Reach = 1.3f * MostSize;
            // halfway up from the hips to the chest joint
            const float WaistShare = 0.5f;

            public readonly Dictionary<string, Transform> spots, frames = new Dictionary<string, Transform>(), sizes = new Dictionary<string, Transform>();
            public readonly Dictionary<string, GameObject> worn = new Dictionary<string, GameObject>();
            public readonly Transform sleeves;
            readonly Transform garments;
            readonly Dictionary<string, Vector3> rest;

            public Rig(Design design, Dictionary<string, Transform> joints)
            {
                rest = design.rest;
                spots = joints.ToDictionary(joint => joint.Key, joint => Child(joint.Value, "Spot"));
                HangTrunk(design.Middle);
                foreach (var (name, parent, next) in LegParts) HangLeg(name, parent, next);
                foreach (var (name, parent, _) in ArmParts) Hang(name, frames[parent], rest[name]);
                foreach (var (name, _, next) in Limbs) Size(name, rest[next] - rest[name]);
                sleeves = Child(spots["Hips"], "Sleeves");
                garments = Child(spots["Hips"], "Garments");
                foreach (var hat in design.hats) worn[hat.name] = HangHat(hat);
                foreach (var garment in design.clothes) worn[garment.name] = Sew(garment);
                foreach (var off in worn.Values.Concat(new[] { sleeves.gameObject, spots["Hips"].gameObject, spots["Chest"].gameObject })) off.SetActive(false);
            }

            void HangTrunk(Vector3 middle)
            {
                var (hips, chest) = (rest["Hips"], rest["Chest"]);
                var shoulders = new[] { spots["LeftUpperArm"], spots["RightUpperArm"] };
                Hang("Hips", spots["Hips"], hips);
                Aim("Hips", middle - hips, rest["RightUpperLeg"] - hips, spots["RightUpperLeg"], shoulders);
                Size("Hips", Vector3.up);
                // the middle between the shoulders lies in the same place on every avatar, where the chest joint doesn't
                Hang("Chest", spots["Chest"], middle);
                Stay("Chest", shoulders);
                Aim("Chest", hips - middle, rest["RightUpperArm"] - middle, spots["RightUpperArm"], spots["Hips"]);
                Size("Chest", Vector3.up);
                // the waist follows the sizes above and below it, so the cloth between never parts from either
                var waist = Vector3.Lerp(hips, chest, WaistShare);
                Hang("Spine", frames["Hips"], waist);
                Stay("Spine", Marked(sizes["Hips"], "Waist", waist));
                Aim("Spine", chest - waist, rest["RightUpperLeg"] - waist, spots["RightUpperLeg"], Marked(sizes["Chest"], "Chest end", chest));
                Size("Spine", Vector3.up);
            }

            // no leg ever points sideways, so the body's own side keeps it from twisting
            void HangLeg(string name, string parent, string next)
            {
                Hang(name, frames[parent], rest[name]);
                Stay(name, spots[name]);
                var aims = Aim(name, rest[next] - rest[name], Vector3.right, frames[parent], spots[next]);
                aims.worldUpType = AimConstraint.WorldUpType.ObjectRotationUp;
                aims.worldUpVector = Vector3.right;
            }

            void Hang(string name, Transform parent, Vector3 at)
            {
                frames[name] = Child(parent, name + " frame");
                frames[name].SetPositionAndRotation(at, Quaternion.identity);
            }

            // its own Y lies along the bone
            void Size(string name, Vector3 along)
            {
                sizes[name] = Child(frames[name], name + " size");
                sizes[name].rotation = Quaternion.FromToRotation(Vector3.up, along);
            }

            static Transform Marked(Transform parent, string name, Vector3 at)
            {
                var mark = Child(parent, name);
                mark.position = at;
                return mark;
            }

            static List<ConstraintSource> Sources(Transform[] targets) =>
                targets.Select(target => new ConstraintSource { sourceTransform = target, weight = 1f }).ToList();

            void Stay(string name, params Transform[] at)
            {
                var follows = frames[name].gameObject.AddComponent<PositionConstraint>();
                follows.SetSources(Sources(at));
                follows.translationAtRest = frames[name].localPosition;
                (follows.locked, follows.constraintActive) = (true, true);
            }

            AimConstraint Aim(string name, Vector3 along, Vector3 aside, Transform towards, params Transform[] targets)
            {
                var aims = frames[name].gameObject.AddComponent<AimConstraint>();
                aims.SetSources(Sources(targets));
                aims.aimVector = along.normalized;
                aims.worldUpType = AimConstraint.WorldUpType.ObjectUp;
                (aims.upVector, aims.worldUpObject) = (aside.normalized, towards);
                (aims.rotationAtRest, aims.rotationOffset) = (Vector3.zero, Vector3.zero);
                (aims.locked, aims.constraintActive) = (true, true);
                return aims;
            }

            GameObject HangHat(Transform hat)
            {
                var holder = Child(spots["Head"], hat.name);
                var copy = UnityEngine.Object.Instantiate(hat.gameObject, holder, true);
                copy.name = hat.name;
                copy.SetActive(true);
                foreach (var moving in copy.GetComponentsInChildren<Component>(true).Where(IsPhysicsOrScript).Reverse().ToList()) UnityEngine.Object.DestroyImmediate(moving);
                foreach (var piece in copy.GetComponentsInChildren<Transform>(true)) GameObjectUtility.SetStaticEditorFlags(piece.gameObject, 0);
                foreach (var surface in copy.GetComponentsInChildren<Renderer>(true)) surface.shadowCastingMode = ShadowCastingMode.Off;
                return holder.gameObject;
            }

            // worn on a player, a collider would push them and a rigidbody would fall off; last first, as one may need those before it
            static bool IsPhysicsOrScript(Component part) => part is Collider || part is Rigidbody || part is Joint || part is ConstantForce || part is MonoBehaviour;

            GameObject Sew(Transform garment)
            {
                var holder = Child(garments, garment.name);
                var cloths = garment.GetComponentsInChildren<SkinnedMeshRenderer>(true);
                if (cloths.Length == 0)
                    throw new InvalidOperationException($"{garment.name} has no skinned mesh, so it can't bend with a body. Skin it to bones named after the joints in {RestPoseName}, or put it under {HatsName} if it hangs from the head.");
                for (var index = 0; index < cloths.Length; index++) SewCloth(garment.name, cloths[index], Child(holder, $"Cloth {index + 1}"));
                return holder.gameObject;
            }

            void SewCloth(string garment, SkinnedMeshRenderer source, Transform holder)
            {
                var used = UsedBones(source);
                var cloth = holder.gameObject.AddComponent<SkinnedMeshRenderer>();
                cloth.sharedMesh = source.sharedMesh;
                cloth.sharedMaterials = source.sharedMaterials;
                // a bone that moves no cloth may have any name
                cloth.bones = source.bones.Select((bone, index) => used.Contains(index) ? HungBone(garment, bone) : frames["Hips"]).ToArray();
                cloth.rootBone = frames["Hips"];
                cloth.localBounds = new Bounds(Vector3.zero, Vector3.one * 2f * Reach);
                cloth.updateWhenOffscreen = false;
                cloth.shadowCastingMode = ShadowCastingMode.Off;
            }

            Transform HungBone(string garment, Transform bone)
            {
                if (!sizes.TryGetValue(bone.name, out var size))
                    throw new InvalidOperationException($"{garment} is skinned to the bone {bone.name}, which no joint carries. Rename the bone, or move its weights, to one of: {string.Join(", ", sizes.Keys)}.");
                // garments made on one rig share their bones
                var shared = Children(size).FirstOrDefault(hung => IsSamePose(hung, bone));
                if (shared != null) return shared;
                var own = Child(size, $"{garment} {bone.name}");
                own.SetPositionAndRotation(bone.position, bone.rotation);
                own.localScale = bone.lossyScale;
                return own;
            }

            static bool IsSamePose(Transform one, Transform other) =>
                Vector3.Distance(one.position, other.position) < 0.0001f && Quaternion.Angle(one.rotation, other.rotation) < 0.01f &&
                Vector3.Distance(one.lossyScale, other.lossyScale) < 0.0001f;
        }
    }
}
