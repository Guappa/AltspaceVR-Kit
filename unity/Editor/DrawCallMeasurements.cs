using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;
using UnityEditor;
using UnityEditorInternal;
using UnityEngine;
using UnityEngine.Rendering;

namespace AltspaceVRKit.SceneChecks
{
    public static class DrawCallMeasurements
    {
        [Serializable]
        public sealed class Viewpoint
        {
            public string name;
            public Vector3 position;
            public Quaternion rotation = Quaternion.identity;
        }

        [Serializable]
        public sealed class Sample
        {
            public Viewpoint view;
            public int batches;
            public int setPassCalls;
            public int drawCalls;
            public int triangles;
            public int frame;
            public string projection;
        }

        [Serializable]
        public sealed class MeasurementReport
        {
            public int version = 1;
            public string configuration;
            public string capturedUtc;
            public Sample[] samples;
        }

        [MenuItem(DrawCallScene.MenuRoot + "Capture current Game view")]
        static void CaptureFromMenu()
        {
            var camera = Camera.main;
            if (camera == null)
            {
                Debug.LogWarning("No MainCamera is active. Enter Play mode with the player's camera, or pass that camera to DrawCallMeasurements.CaptureViews.");
                return;
            }
            CaptureViews(camera, new[] { new Viewpoint { name = "current", position = camera.transform.position, rotation = camera.transform.rotation } },
                "manual Game view", Debug.Log);
            Debug.Log("Waiting for the Game view to render at this pose. Keep a Game view open and hold still; the capture does not move the camera.");
        }

        [MenuItem(DrawCallScene.MenuRoot + "Capture current Game view", true)]
        static bool CanCapture() => EditorApplication.isPlaying && !EditorApplication.isPaused;

        public static CaptureSession CaptureViews(Camera camera, IEnumerable<Viewpoint> viewpoints, string scenario, Action<string> completed,
            double timeoutSeconds = 120, int settlingFrames = 3)
        {
            if (!EditorApplication.isPlaying || EditorApplication.isPaused || camera == null || !camera.isActiveAndEnabled)
                throw new InvalidOperationException("Draw-call capture needs an active camera in unpaused Play mode with a Game view open. Enter Play mode, then start the capture again.");
            if (double.IsNaN(timeoutSeconds) || double.IsInfinity(timeoutSeconds) || timeoutSeconds <= 0 || settlingFrames < 1)
                throw new ArgumentException("Capture timeout and settling frames must be positive. Allow enough time to visit each named viewpoint.");
            if (string.IsNullOrWhiteSpace(scenario) || completed == null)
                throw new ArgumentException("Provide a scenario name and a completion callback, so the report records what was staged and where its result goes.");
            var views = viewpoints?.ToArray();
            if (views == null || views.Length == 0 || views.Any(view => view == null || string.IsNullOrWhiteSpace(view.name)) ||
                views.Select(view => view.name).Distinct().Count() != views.Length)
                throw new ArgumentException("Provide at least one viewpoint with a unique, nonempty name. Before and after reports match viewpoints by that name.");
            foreach (var view in views)
                if (!ValidPose(view))
                    throw new ArgumentException($"Viewpoint '{view.name}' has an invalid pose. Use finite positions and a normalized camera rotation.");
            return new CaptureSession(camera, views, scenario, completed, timeoutSeconds, settlingFrames);
        }

        public static string Report(MeasurementReport report) => JsonUtility.ToJson(report, true) + "\n";

        public static string WriteReport(string report, string fileName)
        {
            Parse(report);
            if (string.IsNullOrWhiteSpace(fileName) || fileName != Path.GetFileName(fileName) || fileName.IndexOfAny(Path.GetInvalidFileNameChars()) >= 0 ||
                !fileName.EndsWith(".json", StringComparison.OrdinalIgnoreCase))
                throw new ArgumentException("Use a plain .json filename, such as before.json. Reports are saved under Captures/DrawCalls in the project, outside scene and asset folders.");
            var folder = Path.GetFullPath(Path.Combine(Application.dataPath, "..", "Captures", "DrawCalls"));
            Directory.CreateDirectory(folder);
            var path = Path.Combine(folder, fileName);
            File.WriteAllText(path, report);
            return path;
        }

        public static string Diff(string beforeJson, string afterJson)
        {
            var before = Parse(beforeJson);
            var after = Parse(afterJson);
            var report = new StringBuilder("Draw-call difference (after minus before); negative counts mean fewer.\n");
            if (before.configuration != after.configuration)
                return report.AppendLine("Not comparable: configuration or staged scenario changed. Match them and recapture both reports.").ToString();
            foreach (var previous in before.samples)
            {
                var current = after.samples.FirstOrDefault(sample => sample.view.name == previous.view.name);
                if (current == null)
                {
                    report.AppendLine($"{previous.view.name}: missing after; visit this viewpoint again.");
                    continue;
                }
                if (!SamePose(previous.view, current.view.position, current.view.rotation) || previous.projection != current.projection)
                {
                    report.AppendLine($"{previous.view.name}: not comparable; pose or camera projection changed. Recapture from the same view.");
                    continue;
                }
                report.AppendLine($"{previous.view.name}: Batches {current.batches - previous.batches:+0;-0;0}, SetPass {current.setPassCalls - previous.setPassCalls:+0;-0;0}, " +
                    $"draw calls {current.drawCalls - previous.drawCalls:+0;-0;0}, triangles {current.triangles - previous.triangles:+0;-0;0}");
            }
            foreach (var added in after.samples.Where(sample => before.samples.All(previous => previous.view.name != sample.view.name)))
                report.AppendLine($"{added.view.name}: added after; no baseline.");
            return report.ToString();
        }

        static MeasurementReport Parse(string json)
        {
            MeasurementReport report;
            try { report = JsonUtility.FromJson<MeasurementReport>(json); }
            catch (ArgumentException error)
            {
                throw new ArgumentException("Cannot read the measurement JSON. Use the complete output of DrawCallMeasurements.Report or capture again.", error);
            }
            if (report == null || report.version != 1 || string.IsNullOrWhiteSpace(report.configuration) || report.samples == null || report.samples.Length == 0 ||
                report.samples.Any(sample => sample == null || sample.view == null || !ValidPose(sample.view) || string.IsNullOrWhiteSpace(sample.view.name) ||
                    string.IsNullOrEmpty(sample.projection) || sample.batches < 0 || sample.setPassCalls < 0 || sample.drawCalls < 0 || sample.triangles < 0) ||
                report.samples.Select(sample => sample.view.name).Distinct().Count() != report.samples.Length)
                throw new ArgumentException("This is not a version 1 draw-call report with uniquely named samples. Capture a new report and compare its complete JSON.");
            return report;
        }

        static bool SamePose(Viewpoint view, Vector3 position, Quaternion rotation) =>
            Vector3.Distance(view.position, position) <= 0.01f && Quaternion.Angle(view.rotation, rotation) <= 0.5f;

        static bool ValidPose(Viewpoint view)
        {
            var coordinates = new[] { view.position.x, view.position.y, view.position.z, view.rotation.x, view.rotation.y, view.rotation.z, view.rotation.w };
            return coordinates.All(value => !float.IsNaN(value) && !float.IsInfinity(value)) &&
                Math.Abs(Quaternion.Dot(view.rotation, view.rotation) - 1f) <= 0.001f;
        }

        static string Projection(Camera camera) => FormattableString.Invariant(
            $"{camera.pixelWidth}x{camera.pixelHeight}; projection={camera.projectionMatrix}; mask={camera.cullingMask}; target={(camera.targetTexture == null ? "screen" : camera.targetTexture.name)}");

        public sealed class CaptureSession : IDisposable
        {
            readonly Camera camera;
            readonly Viewpoint[] views;
            readonly Action<string> completed;
            readonly int settlingFrames;
            readonly double timeoutSeconds;
            readonly string configuration;
            readonly List<Sample> samples = new List<Sample>();
            double deadline;
            int stableFrames;
            int renderedFrame = -1;
            Sample pending;
            bool disposed;

            internal CaptureSession(Camera camera, Viewpoint[] views, string scenario, Action<string> completed, double timeoutSeconds, int settlingFrames)
            {
                this.camera = camera;
                this.views = views.Select(view => new Viewpoint { name = view.name, position = view.position, rotation = view.rotation }).ToArray();
                this.completed = completed;
                this.timeoutSeconds = timeoutSeconds;
                this.settlingFrames = settlingFrames;
                configuration = $"Unity {Application.unityVersion}; {SystemInfo.graphicsDeviceType}; quality {QualitySettings.GetQualityLevel()}; " +
                    $"pipeline {GraphicsSettings.currentRenderPipeline?.name}; scenario {scenario}; whole-editor frame counters";
                deadline = EditorApplication.timeSinceStartup + timeoutSeconds;
                RenderPipelineManager.endCameraRendering += RenderedInPipeline;
                Camera.onPostRender += Rendered;
                EditorApplication.update += Update;
                AssemblyReloadEvents.beforeAssemblyReload += Dispose;
            }

            void RenderedInPipeline(ScriptableRenderContext context, Camera drawn) => Rendered(drawn);

            void Rendered(Camera drawn)
            {
                if (drawn != camera || disposed || pending != null || renderedFrame == Time.frameCount) return;
                renderedFrame = Time.frameCount;
                var view = views[samples.Count];
                if (!SamePose(view, camera.transform.position, camera.transform.rotation))
                {
                    stableFrames = 0;
                    return;
                }
                if (++stableFrames < settlingFrames) return;
                pending = new Sample
                {
                    view = new Viewpoint { name = view.name, position = camera.transform.position, rotation = camera.transform.rotation },
                    projection = Projection(camera), frame = Time.frameCount,
                };
            }

            void Update()
            {
                if (!EditorApplication.isPlaying || camera == null || EditorApplication.timeSinceStartup > deadline)
                {
                    var missing = views[samples.Count].name;
                    Dispose();
                    Debug.LogWarning($"Draw-call capture stopped before '{missing}' rendered at its pose. Keep Play mode running with a Game view open and visit the named poses in order, or allow a longer timeout. No partial report was written.");
                    return;
                }
                if (pending == null)
                {
                    // An unfocused editor stops drawing the Game view, so each tick asks for a frame and a repaint.
                    EditorApplication.QueuePlayerLoopUpdate();
                    InternalEditorUtility.RepaintAllViews();
                    return;
                }
                pending.batches = UnityStats.batches;
                pending.setPassCalls = UnityStats.setPassCalls;
                pending.drawCalls = UnityStats.drawCalls;
                pending.triangles = UnityStats.triangles;
                samples.Add(pending);
                pending = null;
                stableFrames = 0;
                deadline = EditorApplication.timeSinceStartup + timeoutSeconds;
                if (samples.Count != views.Length) return;
                Dispose();
                completed(Report(new MeasurementReport { configuration = configuration, capturedUtc = DateTime.UtcNow.ToString("O"), samples = samples.ToArray() }));
            }

            public void Dispose()
            {
                if (disposed) return;
                disposed = true;
                RenderPipelineManager.endCameraRendering -= RenderedInPipeline;
                Camera.onPostRender -= Rendered;
                EditorApplication.update -= Update;
                AssemblyReloadEvents.beforeAssemblyReload -= Dispose;
            }
        }
    }
}
