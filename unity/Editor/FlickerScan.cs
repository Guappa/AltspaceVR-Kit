using System.Collections.Generic;
using System.IO;
using System.Linq;
using UnityEngine;

namespace AltspaceVRKit.SceneChecks
{
    // Z-fighting faces, shadow acne and fighting decals all change when the view moves by a hair, while solid geometry and
    // textures barely do. Each eye point renders twice, nudged, and patches that change (not thin edges) are flagged.
    // A world names its eye points (where players stand and sit) and calls Scan from a menu and a test.
    public static class FlickerScan
    {
        const int Width = 480, Height = 270;
        const float PitchDown = 8f;
        const float NudgeDegrees = 0.08f;
        const float NudgeMetres = 0.002f;
        const float LuminanceThreshold = 0.1f;
        const int MinimumCluster = 12;
        const string ReportFile = "report.txt";

        static bool IsScanOutput(string path)
        {
            var name = Path.GetFileName(path);
            return name == ReportFile || System.Text.RegularExpressions.Regex.IsMatch(name, @"^\d{4}\.png$");
        }

        public struct Finding
        {
            public string View;
            public Vector3 Point;
            public string Near;
            public int Pixels;
        }

        // hairline geometry (fibre strands, wires) shimmers by aliasing rather than fighting, so a world names it and it is
        // hidden while the scan runs
        public static List<Finding> Scan(IEnumerable<Vector3> eyes, string folder, IEnumerable<Renderer> hairlines = null)
        {
            Directory.CreateDirectory(folder);
            // the world names the folder, so only what an earlier scan wrote there is cleared, never anything else in it
            foreach (var old in Directory.GetFiles(folder).Where(IsScanOutput)) File.Delete(old);
            Physics.SyncTransforms();
            var supplied = (hairlines ?? Enumerable.Empty<Renderer>()).ToArray();
            var skipped = supplied.Where(renderer => renderer == null).Select(renderer => "Skipped hairline Renderer (destroyed or missing).").ToList();
            var hidden = supplied.Where(renderer => renderer != null && renderer.enabled).ToList();
            foreach (var hairline in hidden) hairline.enabled = false;
            // a Baked light renders live until its bake, and the per-object light limit then picks a different few as the view
            // moves; once baked it is lightmap only, so the scan checks the room as players get it
            var unbaked = Object.FindObjectsByType<Light>(FindObjectsSortMode.None)
                .Where(light => light.enabled && light.lightmapBakeType == LightmapBakeType.Baked && !light.bakingOutput.isBaked).ToList();
            foreach (var light in unbaked) light.enabled = false;
            var renderers = Object.FindObjectsByType<Renderer>(FindObjectsSortMode.None).Where(r => r.enabled && r.gameObject.activeInHierarchy).ToArray();
            var findings = new List<Finding>();
            var cameraObject = new GameObject("FlickerScanCamera") { hideFlags = HideFlags.HideAndDontSave };
            var camera = cameraObject.AddComponent<Camera>();
            // the app's own near plane, so depth precision (and so z-fighting) matches what players see
            camera.nearClipPlane = 0.02f;
            camera.fieldOfView = 75f;
            var target = new RenderTexture(Width, Height, 24);
            camera.targetTexture = target;
            var first = new Texture2D(Width, Height, TextureFormat.RGB24, false);
            var second = new Texture2D(Width, Height, TextureFormat.RGB24, false);
            try
            {
                int viewIndex = 0;
                foreach (var eye in eyes)
                    for (int heading = 0; heading < 360; heading += 90)
                    {
                        var rotation = Quaternion.Euler(PitchDown, heading, 0f);
                        Render(camera, eye, rotation, first);
                        Render(camera, eye + rotation * Vector3.right * NudgeMetres, rotation * Quaternion.Euler(0f, NudgeDegrees, 0f), second);
                        var clusters = FlickerClusters(first.GetPixels32(), second.GetPixels32());
                        if (clusters.Count == 0) continue;
                        var view = $"{viewIndex:D4}";
                        viewIndex++;
                        SaveMarked(first, clusters, Path.Combine(folder, view + ".png"));
                        camera.transform.SetPositionAndRotation(eye, rotation);
                        foreach (var cluster in clusters)
                        {
                            var centre = cluster.Aggregate(Vector2.zero, (sum, pixel) => sum + new Vector2(pixel % Width, pixel / Width)) / cluster.Count;
                            var ray = camera.ScreenPointToRay(new Vector3(centre.x, centre.y, 0f));
                            var point = Physics.Raycast(ray, out var hit, 60f, ~0, QueryTriggerInteraction.Ignore) ? hit.point : ray.GetPoint(3f);
                            findings.Add(new Finding { View = view, Point = point, Near = NearestRenderer(renderers, point), Pixels = cluster.Count });
                        }
                    }
            }
            finally
            {
                foreach (var hairline in hidden)
                    if (hairline != null) hairline.enabled = true;
                    else skipped.Add("Skipped hairline Renderer restore: object was destroyed during the scan.");
                foreach (var light in unbaked)
                    if (light != null) light.enabled = true;
                    else skipped.Add("Skipped unbaked Light restore: object was destroyed during the scan.");
                camera.targetTexture = null;
                Object.DestroyImmediate(target);
                Object.DestroyImmediate(cameraObject);
                Object.DestroyImmediate(first);
                Object.DestroyImmediate(second);
            }
            File.WriteAllText(Path.Combine(folder, ReportFile), Report(findings) + "\n" + string.Join("\n", skipped));
            return findings;
        }

        // standing eyes on a grid over an area, kept to spots with floor under them, a ceiling over them and room to stand
        public static IEnumerable<Vector3> StandingEyes(Rect area, float spacing, float eyeHeight)
        {
            for (float x = area.xMin + spacing / 2; x < area.xMax; x += spacing)
                for (float z = area.yMin + spacing / 2; z < area.yMax; z += spacing)
                {
                    var column = new Vector3(x, 0f, z);
                    if (!Physics.Raycast(column + Vector3.up * 0.3f, Vector3.down, out var floor, 1f, ~0, QueryTriggerInteraction.Ignore)) continue;
                    if (!Physics.Raycast(floor.point + Vector3.up * 0.1f, Vector3.up, 4f, ~0, QueryTriggerInteraction.Ignore)) continue;
                    var eye = floor.point + Vector3.up * eyeHeight;
                    if (!Physics.CheckCapsule(floor.point + Vector3.up * 0.4f, eye, 0.25f, ~0, QueryTriggerInteraction.Ignore)) yield return eye;
                }
        }

        public static string Report(List<Finding> findings)
        {
            return findings.Count == 0
                ? "No flicker found."
                : string.Join("\n", findings.Select(f => $"{f.Near} at {f.Point:F2} ({f.Pixels} px, view {f.View})"));
        }

        static void Render(Camera camera, Vector3 position, Quaternion rotation, Texture2D into)
        {
            camera.transform.SetPositionAndRotation(position, rotation);
            camera.Render();
            RenderTexture.active = camera.targetTexture;
            into.ReadPixels(new Rect(0, 0, Width, Height), 0, 0);
            into.Apply();
            RenderTexture.active = null;
        }

        // Changed pixels whose whole 3x3 neighbourhood also changed: edges shifting under the nudge are a pixel or two wide
        // and drop out, while flickering surfaces change in patches.
        static List<List<int>> FlickerClusters(Color32[] a, Color32[] b)
        {
            var changed = new bool[a.Length];
            for (int i = 0; i < a.Length; i++) changed[i] = Mathf.Abs(Luminance(a[i]) - Luminance(b[i])) > LuminanceThreshold;
            var core = new bool[a.Length];
            for (int y = 1; y < Height - 1; y++)
                for (int x = 1; x < Width - 1; x++)
                {
                    bool all = true;
                    for (int dy = -1; dy <= 1 && all; dy++)
                        for (int dx = -1; dx <= 1 && all; dx++) all = changed[(y + dy) * Width + x + dx];
                    core[y * Width + x] = all;
                }
            var clusters = new List<List<int>>();
            var seen = new bool[a.Length];
            for (int start = 0; start < core.Length; start++)
            {
                if (!core[start] || seen[start]) continue;
                var cluster = new List<int>();
                var stack = new Stack<int>();
                stack.Push(start);
                seen[start] = true;
                while (stack.Count > 0)
                {
                    int pixel = stack.Pop();
                    cluster.Add(pixel);
                    int px = pixel % Width, py = pixel / Width;
                    foreach (var (nx, ny) in new[] { (px + 1, py), (px - 1, py), (px, py + 1), (px, py - 1) })
                    {
                        if (nx < 0 || ny < 0 || nx >= Width || ny >= Height) continue;
                        int next = ny * Width + nx;
                        if (core[next] && !seen[next]) { seen[next] = true; stack.Push(next); }
                    }
                }
                if (cluster.Count >= MinimumCluster) clusters.Add(cluster);
            }
            return clusters;
        }

        static float Luminance(Color32 colour) => (0.2126f * colour.r + 0.7152f * colour.g + 0.0722f * colour.b) / 255f;

        static void SaveMarked(Texture2D view, List<List<int>> clusters, string path)
        {
            var pixels = view.GetPixels32();
            foreach (var pixel in clusters.SelectMany(cluster => cluster)) pixels[pixel] = new Color32(255, 0, 0, 255);
            var marked = new Texture2D(Width, Height, TextureFormat.RGB24, false);
            marked.SetPixels32(pixels);
            marked.Apply();
            File.WriteAllBytes(path, marked.EncodeToPNG());
            Object.DestroyImmediate(marked);
        }

        static string NearestRenderer(Renderer[] renderers, Vector3 point)
        {
            var best = renderers.Where(renderer => renderer != null).OrderBy(renderer => renderer.bounds.SqrDistance(point)).ThenBy(renderer => renderer.bounds.size.sqrMagnitude).FirstOrDefault();
            return best == null ? "nothing" : best.name;
        }
    }
}
