using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using Unity.Collections;
using UnityEditor;
using UnityEngine;

namespace AltspaceVRKit.SceneChecks
{
    public static class TinyDetailCheck
    {
        const string Rule = "draw-calls-tiny-detail";

        [MenuItem(DrawCallScene.MenuRoot + "Report tiny detail at 10 m (1080 px, 60 degrees, 1 px)")]
        static void ReportFromMenu() => Debug.Log(Report(10f, 1f, 1080, 60f));

        public static string Report(float distanceMetres, float thresholdPixels, int viewHeightPixels, float verticalFieldOfView) =>
            Report(DrawCallScene.Renderers(), distanceMetres, thresholdPixels, viewHeightPixels, verticalFieldOfView);

        public static string Report(IEnumerable<Renderer> renderers, float distanceMetres, float thresholdPixels, int viewHeightPixels, float verticalFieldOfView)
        {
            DrawCallScene.Positive(distanceMetres, nameof(distanceMetres));
            DrawCallScene.Positive(thresholdPixels, nameof(thresholdPixels));
            DrawCallScene.Positive(viewHeightPixels, nameof(viewHeightPixels));
            DrawCallScene.Positive(verticalFieldOfView, nameof(verticalFieldOfView));
            if (verticalFieldOfView >= 180)
                throw new ArgumentOutOfRangeException(nameof(verticalFieldOfView), "Perspective field of view must be below 180 degrees. Pass the measured camera's vertical field of view.");
            var pixelsPerMetre = viewHeightPixels / (2d * distanceMetres * Math.Tan(verticalFieldOfView * Mathf.Deg2Rad / 2d));
            var thresholdArea = thresholdPixels * (double)thresholdPixels;
            var report = new StringBuilder(FormattableString.Invariant($"Tiny detail: distance {distanceMetres} m, threshold {thresholdPixels} px equivalent square side, height {viewHeightPixels} px, vertical FOV {verticalFieldOfView} degrees.\n"));
            report.AppendLine("Estimate: transformed triangle area times pixels/metre squared, face-on at one distance. No visibility, perspective depth variation, occlusion or current skinned pose is measured. Bounds density uses the largest world AABB face per triangle; this is a review list, not a deletion rule.");
            var findings = new List<(Renderer renderer, Mesh mesh, int total, int small, double density)>();
            var groups = renderers.Where(renderer => renderer != null).Distinct()
                .Select(renderer => (renderer, mesh: DrawCallScene.MeshOf(renderer))).Where(entry => entry.mesh != null).GroupBy(entry => entry.mesh);
            foreach (var group in groups)
            {
                using var snapshot = MeshUtility.AcquireReadOnlyMeshData(group.Key);
                var data = snapshot[0];
                if (data.vertexCount == 0) continue;
                using var vertices = new NativeArray<Vector3>(data.vertexCount, Allocator.Temp);
                data.GetVertices(vertices);
                var triangles = TriangleIndices(data);
                if (triangles.Count == 0) continue;
                foreach (var entry in group)
                {
                    var matrix = entry.renderer.localToWorldMatrix;
                    var small = 0;
                    for (var index = 0; index < triangles.Count; index += 3)
                    {
                        var first = matrix.MultiplyPoint3x4(vertices[triangles[index]]);
                        var second = matrix.MultiplyPoint3x4(vertices[triangles[index + 1]]);
                        var third = matrix.MultiplyPoint3x4(vertices[triangles[index + 2]]);
                        var area = Vector3.Cross(second - first, third - first).magnitude * 0.5d;
                        if (area * pixelsPerMetre * pixelsPerMetre < thresholdArea) small++;
                    }
                    var size = entry.renderer.bounds.size;
                    var largestFace = Math.Max(size.x * (double)size.y, Math.Max(size.x * (double)size.z, size.y * (double)size.z));
                    var total = triangles.Count / 3;
                    var density = largestFace * pixelsPerMetre * pixelsPerMetre / total;
                    if (small > 0 || density < thresholdArea) findings.Add((entry.renderer, group.Key, total, small, density));
                }
            }
            var findingWriter = new DrawCallScene.Findings(report, Rule);
            foreach (var finding in findings.OrderByDescending(entry => entry.small).ThenBy(entry => entry.density))
                findingWriter.Append(finding.renderer,
                    FormattableString.Invariant($"{DrawCallScene.AssetLabel(finding.mesh)}; tiny triangles: {finding.small}/{finding.total}; bounds pixels squared/triangle: {finding.density:F3}{(finding.density < thresholdArea ? " (dense tiny bounds)" : "")}. Review at the player's distance before decimating."));
            report.AppendLine($"Offending renderers: {findings.Count}; worst first by tiny triangle count, then bounds density.");
            findingWriter.Complete();
            return report.ToString();
        }

        public static void Accept(Renderer renderer, string reason) => DrawCallScene.Accept(Rule, renderer, reason);

        static List<int> TriangleIndices(Mesh.MeshData data)
        {
            var result = new List<int>();
            for (var index = 0; index < data.subMeshCount; index++)
            {
                var submesh = data.GetSubMesh(index);
                if (submesh.topology != MeshTopology.Triangles) continue;
                using var indices = new NativeArray<int>(submesh.indexCount, Allocator.Temp);
                data.GetIndices(indices, index, true);
                result.AddRange(indices.ToArray());
            }
            return result;
        }
    }
}
