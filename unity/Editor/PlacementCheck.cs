using System.Collections.Generic;
using System.Linq;
using Unity.Collections;
using UnityEditor;
using UnityEngine;

namespace AltspaceVRKit.ScenePlacement
{
    // A piece hung from another instead of resting on what is under it, and the points where it holds on
    public sealed class Hanging
    {
        public Transform Piece;
        public Transform Support;
        public IReadOnlyList<Vector3> Points;
    }

    // Finds static scenery floating above what it stands on, sunk into it, or hung from nothing; moving, pooled and grabbable things are never static, the rest opt out by name
    public static class PlacementCheck
    {
        // a resting piece's lowest points stand at most this far above their surface; unless its caller allows more, its least sunk foot point sinks at most this far into it, its feet at its origin's height when it is built to stand buried (reaching below its origin, which sits on the ground)
        public const float MostGap = 0.01f;
        public const float MostSink = 0.05f;
        // a hung piece's points touch their support within this, or enter it at most this deep
        public const float MostTouch = 0.01f;
        public const float MostGrip = 0.08f;
        // a piece's lowest points are its vertices within this of its lowest
        const float FootBand = 0.02f;
        // the surface under a point is looked for from this far above it
        const float LookFrom = 1f;

        static readonly Vector3[] Axes = { Vector3.up, Vector3.down, Vector3.left, Vector3.right, Vector3.forward, Vector3.back };

        // the static pieces under `root` with a mesh of their own, less those under `skip` (meant to float, or checked elsewhere) and those hung
        public static List<Transform> RestingPieces(Transform root, IEnumerable<Transform> skip, IEnumerable<Hanging> hung)
        {
            var left = skip.Concat(hung.Select(hanging => hanging.Piece)).Where(item => item != null).ToList();
            return root.GetComponentsInChildren<MeshFilter>(true)
                .Where(filter => filter.sharedMesh != null && IsStatic(filter.gameObject) && !left.Any(item => filter.transform.IsChildOf(item)))
                .Select(filter => filter.transform).ToList();
        }

        public static bool IsStatic(GameObject item) => (GameObjectUtility.GetStaticEditorFlags(item) & StaticEditorFlags.ContributeGI) != 0;

        // one line per piece standing off its surface or sunk deeper than `mostSinkOf` allows it (null for MostSink): its path, the gap and where
        public static List<string> Resting(IEnumerable<Transform> pieces, MeshSurfaces surfaces, System.Func<Transform, float?> mostSinkOf)
        {
            var problems = new List<string>();
            foreach (var piece in pieces)
            {
                if (piece == null) { problems.Add("Skipped resting piece (destroyed or missing): object no longer exists."); continue; }
                var filter = piece.GetComponent<MeshFilter>();
                if (filter == null || filter.sharedMesh == null) { problems.Add($"Skipped {PathOf(piece)}: no MeshFilter/shared mesh."); continue; }
                var corners = MeshSurfaces.CornersOf(filter);
                if (corners.Length == 0) { problems.Add($"Skipped {PathOf(piece)}: mesh has no vertices."); continue; }
                var lowest = corners.Min(corner => corner.y);
                var buried = piece.position.y - lowest > FootBand;
                var mostSink = mostSinkOf(piece) ?? MostSink;
                var gaps = new List<(float lift, float sink, Vector3 spot)>();
                foreach (var spot in Footprint(LowestOf(corners)))
                {
                    var foot = buried ? piece.position.y : spot.y;
                    var surface = surfaces.Below(new Vector3(spot.x, foot + LookFrom, spot.z), piece);
                    if (surface != null) gaps.Add((spot.y - surface.Value, foot - surface.Value, spot));
                }
                if (gaps.Count == 0)
                {
                    problems.Add($"{PathOf(piece)} has nothing under it at {piece.position}");
                    continue;
                }
                var floating = gaps.OrderByDescending(entry => entry.lift).First();
                var leastSunk = gaps.OrderByDescending(entry => entry.sink).First();
                if (floating.lift > MostGap) problems.Add($"{PathOf(piece)} floats {floating.lift * 100f:F1} cm above the surface at {floating.spot}");
                else if (leastSunk.sink < -mostSink) problems.Add($"{PathOf(piece)} sinks {-leastSunk.sink * 100f:F1} cm into the surface even at {leastSunk.spot}, its least sunk foot");
            }
            problems.AddRange(surfaces.Skipped.Distinct());
            return problems;
        }

        // one line per hung piece whose point stands off its support or sinks too deep into it
        public static List<string> Hung(IEnumerable<Hanging> hung)
        {
            var problems = new List<string>();
            foreach (var hanging in hung)
            {
                if (hanging.Piece == null || hanging.Support == null)
                { problems.Add($"Skipped hanging piece {(hanging.Piece == null ? "(destroyed or missing)" : PathOf(hanging.Piece))}: piece or support no longer exists."); continue; }
                var support = new MeshSurfaces(hanging.Support.GetComponentsInChildren<MeshFilter>(true));
                foreach (var point in hanging.Points)
                {
                    var distances = Axes.Select(axis => support.Along(point, axis)).ToList();
                    var inside = distances.Count(hits => hits.Count % 2 == 1) > Axes.Length / 2;
                    var nearest = distances.SelectMany(hits => hits).DefaultIfEmpty(float.PositiveInfinity).Min();
                    if (inside ? nearest <= MostGrip : nearest <= MostTouch) continue;
                    problems.Add($"{PathOf(hanging.Piece)} holds on at {point} {(inside ? $"{nearest * 100f:F1} cm deep inside" : $"{nearest * 100f:F1} cm off")} {PathOf(hanging.Support)}");
                }
                problems.AddRange(support.Skipped.Distinct());
            }
            return problems;
        }

        // the lowest points' outermost four and the one nearest their middle
        static IEnumerable<Vector3> Footprint(List<Vector3> low)
        {
            var middle = Middle(low);
            return new[]
            {
                low.OrderBy(corner => corner.x).First(), low.OrderBy(corner => corner.x).Last(), low.OrderBy(corner => corner.z).First(),
                low.OrderBy(corner => corner.z).Last(), low.OrderBy(corner => (corner - middle).sqrMagnitude).First(),
            }.Distinct();
        }

        // the middle of a model's lowest points, the foot of a post or the centre of a flat base
        public static Vector3 FootOf(Vector3[] corners) => Middle(LowestOf(corners));

        static List<Vector3> LowestOf(Vector3[] corners)
        {
            var lowest = corners.Min(corner => corner.y);
            return corners.Where(corner => corner.y <= lowest + FootBand).ToList();
        }

        static Vector3 Middle(List<Vector3> points) => points.Aggregate(Vector3.zero, (sum, point) => sum + point) / points.Count;

        static string PathOf(Transform item) => item.parent == null ? item.name : PathOf(item.parent) + "/" + item.name;
    }

    // Meshes' faces in world space, turned once, for lines cast against the models themselves rather than their colliders
    public sealed class MeshSurfaces
    {
        readonly List<(MeshFilter filter, Bounds bounds, Vector3[] corners, int[] triangles)> meshes;
        public List<string> Skipped { get; } = new List<string>();

        public MeshSurfaces(IEnumerable<MeshFilter> filters)
        {
            meshes = new List<(MeshFilter, Bounds, Vector3[], int[])>();
            foreach (var filter in filters)
            {
                if (filter == null) { Skipped.Add("Skipped MeshFilter (destroyed or missing)."); continue; }
                if (filter.sharedMesh == null || !filter.TryGetComponent<MeshRenderer>(out var renderer))
                { Skipped.Add($"Skipped {filter.name}: no shared mesh or MeshRenderer."); continue; }
                using var snapshot = MeshUtility.AcquireReadOnlyMeshData(filter.sharedMesh);
                var data = snapshot[0];
                var triangles = new List<int>();
                for (var index = 0; index < data.subMeshCount; index++)
                {
                    var submesh = data.GetSubMesh(index);
                    if (submesh.topology != MeshTopology.Triangles)
                    { Skipped.Add($"Skipped {filter.name} submesh {index}: {submesh.topology} is not triangles."); continue; }
                    using var indices = new NativeArray<int>(submesh.indexCount, Allocator.Temp);
                    data.GetIndices(indices, index, true);
                    triangles.AddRange(indices.ToArray());
                }
                meshes.Add((filter, renderer.bounds, CornersOf(filter), triangles.ToArray()));
            }
        }

        public static Vector3[] CornersOf(MeshFilter filter)
        {
            using var snapshot = MeshUtility.AcquireReadOnlyMeshData(filter.sharedMesh);
            using var vertices = new NativeArray<Vector3>(snapshot[0].vertexCount, Allocator.Temp);
            snapshot[0].GetVertices(vertices);
            return vertices.ToArray().Select(filter.transform.TransformPoint).ToArray();
        }

        // the highest surface under `start`, not of `piece` itself when one is given
        public float? Below(Vector3 start, Transform piece = null)
        {
            float? best = null;
            foreach (var mesh in meshes)
            {
                if (mesh.filter == null) { Skipped.Add("Skipped cached surface (destroyed): its MeshFilter no longer exists."); continue; }
                if (piece != null && (mesh.filter.transform.IsChildOf(piece) || piece.IsChildOf(mesh.filter.transform))) continue;
                var column = mesh.bounds;
                if (start.x < column.min.x || start.x > column.max.x || start.z < column.min.z || start.z > column.max.z || column.min.y > start.y) continue;
                foreach (var distance in Hits(mesh.corners, mesh.triangles, start, Vector3.down))
                    if (best == null || start.y - distance > best) best = start.y - distance;
            }
            return best;
        }

        // how far along the line from `start` each face meets it, less those of `piece` when one is given
        public List<float> Along(Vector3 start, Vector3 direction, Transform piece = null) =>
            meshes.Where(mesh => (piece == null || !mesh.filter.transform.IsChildOf(piece)) && Meets(mesh.bounds, start, direction)).SelectMany(mesh => Hits(mesh.corners, mesh.triangles, start, direction)).ToList();

        // a flat wall's box has no depth, so it is grown a little before the line is tried on it
        static bool Meets(Bounds bounds, Vector3 start, Vector3 direction)
        {
            bounds.Expand(0.01f);
            return bounds.IntersectRay(new Ray(start, direction));
        }

        // how far along the line each triangle meets it, either face (Moller-Trumbore)
        static IEnumerable<float> Hits(Vector3[] corners, int[] triangles, Vector3 start, Vector3 direction)
        {
            for (var index = 0; index < triangles.Length; index += 3)
            {
                var first = corners[triangles[index]];
                var edge1 = corners[triangles[index + 1]] - first;
                var edge2 = corners[triangles[index + 2]] - first;
                var cross = Vector3.Cross(direction, edge2);
                var determinant = Vector3.Dot(edge1, cross);
                if (Mathf.Abs(determinant) < 1e-9f) continue;
                var toStart = start - first;
                var weightB = Vector3.Dot(toStart, cross) / determinant;
                if (weightB < 0f || weightB > 1f) continue;
                var across = Vector3.Cross(toStart, edge1);
                var weightC = Vector3.Dot(direction, across) / determinant;
                if (weightC < 0f || weightB + weightC > 1f) continue;
                var distance = Vector3.Dot(edge2, across) / determinant;
                if (distance >= 0f) yield return distance;
            }
        }
    }
}
