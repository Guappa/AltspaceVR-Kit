using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;
using Unity.Profiling;
using Unity.Profiling.LowLevel.Unsafe;
using Unity.VisualScripting;
using UnityEditor;
using UnityEngine;

namespace AltspaceVRKit.SceneChecks
{
    // What script graphs cost each frame where the player stands in Play mode: each kind is switched off and on in turn.
    public static class GraphCostMeasurements
    {
        const string Menu = "Tools/AltspaceVR-Kit/Measure graph cost";
        const string EveryGraph = "(all graphs)", EventsOnly = "(graphs with no per-frame event)";
        const string WholeLoop = "PlayerLoop";
        static readonly string[] ScriptTimers = { "BehaviourUpdate", "LateBehaviourUpdate", "FixedBehaviourUpdate" };

        public sealed class Cost
        {
            public string kind;
            public double scriptMs;
            public double wholeLoopMs;
        }

        [MenuItem(Menu)]
        static void MeasureFromMenu()
        {
            Measure(report => Debug.Log($"{report}\nSaved as {WriteReport(report)}"));
            Debug.Log("Measuring what the script graphs cost. It takes several minutes: keep the player still and leave the editor alone.");
        }

        [MenuItem(Menu, true)]
        static bool CanMeasure() => EditorApplication.isPlaying && !EditorApplication.isPaused;

        // A graph switched on again hears the whole space state once more, so it settles before frames are counted.
        public static MeasuringSession Measure(Action<string> completed, int settlingFrames = 60, int countedFrames = 40, int turns = 3)
        {
            if (!CanMeasure())
                throw new InvalidOperationException("Graph cost is measured in unpaused Play mode. Press Play, wait until the world has loaded, stand where it matters and start again.");
            if (completed == null || settlingFrames < 1 || countedFrames < 1 || turns < 1)
                throw new ArgumentException("Provide a completion callback and positive numbers of settling frames, counted frames and turns.");
            var machines = UnityEngine.Object.FindObjectsByType<ScriptMachine>(FindObjectsSortMode.None)
                .Where(machine => machine.isActiveAndEnabled && machine.nest.graph != null).ToArray();
            if (machines.Length == 0)
                throw new InvalidOperationException("No running script graph was found. Wait until the world has loaded, and check that its Script Machines are enabled and have a graph.");
            return new MeasuringSession(machines, completed, settlingFrames, countedFrames, turns);
        }

        public static bool RunsEveryFrame(FlowGraph graph) => RunsEveryFrame(graph, new HashSet<FlowGraph>());

        static bool RunsEveryFrame(FlowGraph graph, HashSet<FlowGraph> seen) => graph != null && seen.Add(graph) && graph.units.Any(unit =>
            unit is Update || unit is LateUpdate || unit is FixedUpdate || (unit is SubgraphUnit nested && RunsEveryFrame(nested.nest.graph, seen)));

        public static string Report(double wholeLoopMs, IEnumerable<Cost> costs)
        {
            var report = new StringBuilder(FormattableString.Invariant($"The player loop takes {wholeLoopMs:0.00} ms with every graph on. Switched off, each kind of graph saves:\n"));
            foreach (var cost in costs.OrderByDescending(cost => cost.scriptMs))
                report.AppendLine(FormattableString.Invariant($"{cost.scriptMs:0.00} ms  {cost.kind}  (whole loop {cost.wholeLoopMs:0.00})"));
            return report.ToString();
        }

        public static string WriteReport(string report)
        {
            var folder = Path.GetFullPath(Path.Combine(Application.dataPath, "..", "Captures", "GraphCost"));
            Directory.CreateDirectory(folder);
            var path = Path.Combine(folder, $"{DateTime.UtcNow:yyyyMMdd-HHmmss}.txt");
            File.WriteAllText(path, report);
            return path;
        }

        static string KindOf(ScriptMachine machine)
        {
            if (!RunsEveryFrame(machine.nest.graph)) return EventsOnly;
            return machine.nest.source == GraphSource.Macro ? machine.nest.macro.name : $"embedded on {machine.name}";
        }

        public sealed class MeasuringSession : IDisposable
        {
            sealed class Kind
            {
                public string name;
                public ScriptMachine[] graphs;
                public double scriptMs, wholeLoopMs;
            }

            readonly Action<string> completed;
            readonly int settlingFrames, countedFrames, turns;
            readonly Kind[] kinds;
            readonly ProfilerRecorder wholeLoop;
            readonly ProfilerRecorder[] scripts;
            double scriptSum, wholeLoopSum, wholeLoopWithAll;
            int kindNow, turn, frames, lastFrame;
            bool isOff, disposed;

            internal MeasuringSession(ScriptMachine[] machines, Action<string> completed, int settlingFrames, int countedFrames, int turns)
            {
                this.completed = completed;
                this.settlingFrames = settlingFrames;
                this.countedFrames = countedFrames;
                this.turns = turns;
                kinds = machines.GroupBy(KindOf).Select(kind => new Kind { name = $"{kind.Key} x{kind.Count()}", graphs = kind.ToArray() })
                    .Prepend(new Kind { name = $"{EveryGraph} x{machines.Length}", graphs = machines }).ToArray();
                var handles = new List<ProfilerRecorderHandle>();
                ProfilerRecorderHandle.GetAvailable(handles);
                var timers = handles.GroupBy(handle => ProfilerRecorderHandle.GetDescription(handle).Name).ToDictionary(timer => timer.Key, timer => timer.First());
                var missing = ScriptTimers.Append(WholeLoop).Where(name => !timers.ContainsKey(name)).ToArray();
                if (missing.Length > 0)
                    throw new InvalidOperationException($"This Unity version has no profiler timer named {string.Join(", ", missing)}, so graph cost can't be read. Use the Profiler window's CPU module instead, and report the Unity version to the kit.");
                wholeLoop = Record(timers[WholeLoop]);
                scripts = ScriptTimers.Select(name => Record(timers[name])).ToArray();
                lastFrame = Time.frameCount;
                EditorApplication.update += Step;
                AssemblyReloadEvents.beforeAssemblyReload += Dispose;
            }

            static ProfilerRecorder Record(ProfilerRecorderHandle timer) =>
                new ProfilerRecorder(timer, 1, ProfilerRecorderOptions.Default | ProfilerRecorderOptions.StartImmediately);

            void Step()
            {
                if (!EditorApplication.isPlaying)
                {
                    Dispose();
                    Debug.LogWarning("The graph cost measurement stopped because Play mode ended, and nothing was reported. Start it again and stay in Play mode until the report appears in the Console.");
                    return;
                }
                // An unfocused editor stops running frames, so each tick asks for one.
                EditorApplication.QueuePlayerLoopUpdate();
                if (Time.frameCount == lastFrame) return;
                lastFrame = Time.frameCount;
                if (++frames <= settlingFrames) return;
                scriptSum += scripts.Sum(Milliseconds);
                wholeLoopSum += Milliseconds(wholeLoop);
                if (frames == settlingFrames + countedFrames) FinishHalf();
            }

            static double Milliseconds(ProfilerRecorder timer) => timer.LastValue / 1e6;

            void FinishHalf()
            {
                var kind = kinds[kindNow];
                var share = (isOff ? -1d : 1d) / (countedFrames * turns);
                kind.scriptMs += scriptSum * share;
                kind.wholeLoopMs += wholeLoopSum * share;
                if (!isOff) wholeLoopWithAll += wholeLoopSum / (countedFrames * turns * kinds.Length);
                scriptSum = wholeLoopSum = 0;
                frames = 0;
                isOff = !isOff;
                Switch(kind, !isOff);
                if (isOff || ++kindNow < kinds.Length) return;
                kindNow = 0;
                if (++turn < turns) return;
                Dispose();
                completed(Report(wholeLoopWithAll, kinds.Select(one => new Cost { kind = one.name, scriptMs = one.scriptMs, wholeLoopMs = one.wholeLoopMs })));
            }

            static void Switch(Kind kind, bool isOn)
            {
                foreach (var graph in kind.graphs.Where(graph => graph != null))
                {
                    // A graph's waits outlive its switching off, and one begun in On Enable would then run twice.
                    if (!isOn) graph.StopAllCoroutines();
                    graph.enabled = isOn;
                }
            }

            public void Dispose()
            {
                if (disposed) return;
                disposed = true;
                EditorApplication.update -= Step;
                AssemblyReloadEvents.beforeAssemblyReload -= Dispose;
                if (isOff) Switch(kinds[kindNow], true);
                wholeLoop.Dispose();
                foreach (var timer in scripts) timer.Dispose();
            }
        }
    }
}
