using System;
using System.Collections.Generic;
using System.Linq;
using UnityEngine;

namespace AltspaceVRKit.SceneColliders
{
    public enum ColliderRole { Wall, Prop, Floor, Offlimits, Workspace, Bounds, Trigger }

    // the role alone picks a collider's layer (the SDK's Docs/building-in-unity/layers.md); each sits on its own child named after its role, so renderers keep their layers
    public static class ColliderRoles
    {
        // UserLayer10: bodies and hands bump into it and the teleport line stops at it with a red cross; nobody stands or lands on it
        const int SolidLayer = 14;
        // Default: walkable and a teleport target; hands pass through it
        const int WalkableLayer = 0;
        // Ignore Raycast: bodies still bump into it and stand on it, while hands and the teleport line pass through
        const int PassableLayer = 2;
        // UserLayer9: a trigger here catches a player who lands past the edge (the teleport line passes through triggers)
        public const int BoundsLayer = 13;
        // how far a primitive may reach past the mesh it stands for
        const float StickOutTolerance = 0.01f;
        const float SurfaceInset = 0.005f;

        // Grabbable: things players pick up, whose BSGrababble sets the layer rather than a role
        public const int GrabbableLayer = 20;
        // the layers a player stands on: Default to Water (0-4), UserLayer2 to UserLayer8 (6-12) and Grabbable
        const int StandableLayers = 0b11111 | (0b1111111 << 6) | (1 << GrabbableLayer);

        public static bool Standable(int layer) => (StandableLayers & (1 << layer)) != 0;

        public static int LayerOf(ColliderRole role)
        {
            switch (role)
            {
                case ColliderRole.Wall:
                case ColliderRole.Prop:
                case ColliderRole.Offlimits:
                    return SolidLayer;
                case ColliderRole.Floor:
                    return WalkableLayer;
                case ColliderRole.Bounds:
                    return BoundsLayer;
                default:
                    return PassableLayer;
            }
        }

        static bool IsTrigger(ColliderRole role) => role == ColliderRole.Bounds || role == ColliderRole.Trigger;

        public static bool TryRoleOf(Collider collider, out ColliderRole role) =>
            Enum.TryParse(collider.gameObject.name, out role) && Enum.IsDefined(typeof(ColliderRole), role) && role.ToString() == collider.gameObject.name;

        // a child of `holder` named after its role, on the role's layer; a hook-up rebuilds the holder whole
        static GameObject Part(Transform holder, ColliderRole role)
        {
            var part = new GameObject(role.ToString()) { layer = LayerOf(role) };
            part.transform.SetParent(holder, false);
            return part;
        }

        public static BoxCollider AddBox(Transform holder, ColliderRole role, Vector3 centre, Quaternion rotation, Vector3 size)
        {
            var part = Part(holder, role);
            part.transform.localPosition = centre;
            part.transform.localRotation = rotation;
            var box = part.AddComponent<BoxCollider>();
            box.size = size;
            box.isTrigger = IsTrigger(role);
            return box;
        }

        // `start` and `end` are the capsule's outermost points, its rounded ends included
        public static CapsuleCollider AddCapsule(Transform holder, ColliderRole role, Vector3 start, Vector3 end, float radius)
        {
            var part = Part(holder, role);
            part.transform.localPosition = (start + end) / 2f;
            part.transform.localRotation = Quaternion.FromToRotation(Vector3.up, end - start);
            var capsule = part.AddComponent<CapsuleCollider>();
            capsule.direction = 1;
            capsule.radius = radius;
            capsule.height = Mathf.Max((end - start).magnitude, 2f * radius);
            capsule.isTrigger = IsTrigger(role);
            return capsule;
        }

        [Serializable] class BoxShape { public float[] centre; public float[] side; public float[] depth; public float[] height; public string role; }
        [Serializable] class CapsuleShape { public float[] start; public float[] end; public float radius; public string role; }
        [Serializable] class Shapes { public BoxShape[] boxes; public CapsuleShape[] capsules; }

        static Vector3 ToVector(float[] values) => new Vector3(values[0], values[1], values[2]);

        static ColliderRole ParseRole(string role, string source)
        {
            if (Enum.TryParse(role, true, out ColliderRole parsed)) return parsed;
            throw new ArgumentException($"{source} gives a collider the role '{role}', which isn't one of " +
                                        $"{string.Join(", ", Enum.GetNames(typeof(ColliderRole)).Select(name => name.ToLowerInvariant()))}; fix the generator that wrote it and export again.");
        }

        // a model's generator writes its primitives as boxes (a centre and three half-axes) and capsules, each with its role
        public static void AddFromJson(Transform holder, string json, string source)
        {
            var shapes = JsonUtility.FromJson<Shapes>(json);
            var boxes = shapes.boxes ?? Array.Empty<BoxShape>();
            var capsules = shapes.capsules ?? Array.Empty<CapsuleShape>();
            foreach (var box in boxes)
            {
                var right = ToVector(box.side);
                var forward = ToVector(box.depth);
                var up = ToVector(box.height);
                AddBox(holder, ParseRole(box.role, source), ToVector(box.centre), Quaternion.LookRotation(forward.normalized, up.normalized),
                       new Vector3(right.magnitude, up.magnitude, forward.magnitude) * 2f);
            }
            foreach (var capsule in capsules)
                AddCapsule(holder, ParseRole(capsule.role, source), ToVector(capsule.start), ToVector(capsule.end), capsule.radius);
        }

        // a box round the mesh's parts between two heights, cut to them: a table's top, the frame just under it, a board on its posts
        public static BoxCollider FitBand(Transform holder, ColliderRole role, Mesh mesh, float low, float high)
        {
            var band = mesh.vertices.Where(vertex => vertex.y >= low - SurfaceInset && vertex.y <= high + SurfaceInset).ToArray();
            var min = new Vector3(band.Min(vertex => vertex.x), low, band.Min(vertex => vertex.z));
            var max = new Vector3(band.Max(vertex => vertex.x), high, band.Max(vertex => vertex.z));
            return AddBox(holder, role, (min + max) / 2f, Quaternion.identity, max - min);
        }

        // every mesh collider in `colliders` but the walkable ground itself: a hook-up that leaves one has to give it primitives instead
        public static IEnumerable<string> StrayMeshColliders(IEnumerable<Collider> colliders, MeshCollider ground) =>
            colliders.OfType<MeshCollider>().Where(collider => collider != ground)
                .Select(collider => $"{PathOf(collider.transform)} collides as its mesh {(collider.sharedMesh != null ? collider.sharedMesh.name : "(none)")}; give it primitives by role instead");

        public static string PathOf(Transform transform) => transform.parent == null ? transform.name : PathOf(transform.parent) + "/" + transform.name;

        // a primitive stands out when a corner lies past the bounds of every mesh it may stand for, each in its own frame; below one it is buried in the ground, which it may be
        public static string SticksOut(Collider collider, IReadOnlyCollection<(Bounds bounds, Matrix4x4 toWorld)> meshes)
        {
            if (meshes.Count == 0) return $"{PathOf(collider.transform)} has no mesh to stand for; hang it under the object it gives a body to";
            var worst = Corners(collider).Select(corner => collider.transform.TransformPoint(corner))
                .Max(corner => meshes.Min(mesh => Past(mesh.bounds, mesh.toWorld, corner)));
            return worst > StickOutTolerance ? $"{PathOf(collider.transform)} reaches {worst:F2} m past the bounds of its mesh" : null;
        }

        static float Past(Bounds bounds, Matrix4x4 toWorld, Vector3 corner)
        {
            var local = toWorld.inverse.MultiplyPoint3x4(corner);
            var kept = new Vector3(Mathf.Clamp(local.x, bounds.min.x, bounds.max.x), Mathf.Min(local.y, bounds.max.y), Mathf.Clamp(local.z, bounds.min.z, bounds.max.z));
            return (toWorld.MultiplyPoint3x4(kept) - corner).magnitude;
        }

        static IEnumerable<Vector3> Corners(Vector3 centre, Vector3 half)
        {
            for (var corner = 0; corner < 8; corner++)
                yield return centre + Vector3.Scale(half, new Vector3((corner & 1) == 0 ? -1 : 1, (corner & 2) == 0 ? -1 : 1, (corner & 4) == 0 ? -1 : 1));
        }

        // a box's corners; a capsule's are those of its straight part and the tips of its rounded ends
        static IEnumerable<Vector3> Corners(Collider collider)
        {
            switch (collider)
            {
                case BoxCollider box:
                    return Corners(box.center, box.size / 2f);
                case CapsuleCollider capsule:
                    var along = Vector3.zero;
                    along[capsule.direction] = capsule.height / 2f;
                    var straight = Vector3.one * capsule.radius;
                    straight[capsule.direction] = capsule.height / 2f - capsule.radius;
                    return Corners(capsule.center, straight).Append(capsule.center + along).Append(capsule.center - along);
                default:
                    return Enumerable.Empty<Vector3>();
            }
        }
    }
}
