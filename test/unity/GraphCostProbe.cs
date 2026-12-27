// Copy into Assets/Editor in a disposable Creator SDK project with the kit's editor package and an empty .kit-graph-test
// file at its root. Run Unity with -batchmode -nographics -projectPath <fixture> -executeMethod GraphCostProbe.Run,
// without -quit. Expect exit code zero and GRAPH_COST_CHECK_PASSED in the log.
using System;
using System.IO;
using System.Linq;
using AltspaceVRKit.SceneChecks;
using Unity.VisualScripting;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;

[InitializeOnLoad]
public static class GraphCostProbe
{
    const string Running = "GraphCostProbe.running", Folder = "Assets/GraphCostProbe";
    const int BusyGraphs = 40, BusyUnits = 60, QuietGraphs = 5, WaitingGraphs = 20;
    // the frames a scene takes to settle after entering Play mode
    const int FirstFrame = 30;

    static GraphCostProbe()
    {
        if (SessionState.GetBool(Running, false)) EditorApplication.update += Begin;
    }

    public static void Run()
    {
        if (!Application.isBatchMode || !File.Exists(Path.Combine(Application.dataPath, "../.kit-graph-test")))
            throw new InvalidOperationException("Run this in an explicitly marked disposable batch project only.");
        Directory.CreateDirectory(Folder);
        AssetDatabase.Refresh();
        var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
        Fill("busy", BusyGraphs, new Update());
        Fill("quiet", QuietGraphs, new Start());
        Fill("waiting", WaitingGraphs, new OnEnable { coroutine = true }, true);
        Fill("started", 1, new Start { coroutine = true });
        EditorSceneManager.SaveScene(scene, $"{Folder}/GraphCostProbe.unity");
        SessionState.SetBool(Running, true);
        EditorApplication.EnterPlaymode();
    }

    static void Fill(string name, int copies, Unit first, bool loops = false)
    {
        var asset = ScriptableObject.CreateInstance<ScriptGraphAsset>();
        asset.graph = new FlowGraph();
        asset.graph.units.Add(first);
        var from = first.controlOutputs.First();
        if (loops)
        {
            var loop = new While();
            var isOn = new Literal(typeof(bool), true);
            var wait = new WaitForNextFrameUnit();
            foreach (var unit in new Unit[] { loop, isOn, wait }) asset.graph.units.Add(unit);
            asset.graph.valueConnections.Add(new ValueConnection(isOn.output, loop.condition));
            asset.graph.controlConnections.Add(new ControlConnection(from, loop.enter));
            asset.graph.controlConnections.Add(new ControlConnection(loop.body, wait.enter));
            from = wait.exit;
        }
        for (var index = 0; index < BusyUnits; index++)
        {
            var set = new SetVariable { kind = VariableKind.Object };
            asset.graph.units.Add(set);
            set.name.SetDefaultValue("count");
            var value = new Literal(typeof(int), index);
            asset.graph.units.Add(value);
            asset.graph.valueConnections.Add(new ValueConnection(value.output, set.input));
            asset.graph.controlConnections.Add(new ControlConnection(from, set.assign));
            from = set.assigned;
        }
        AssetDatabase.CreateAsset(asset, $"{Folder}/{name}.asset");
        for (var copy = 0; copy < copies; copy++)
        {
            var holder = new GameObject($"{name} {copy}");
            Variables.Object(holder).Set("count", 0);
            var machine = holder.AddComponent<ScriptMachine>();
            machine.nest.source = GraphSource.Macro;
            machine.nest.macro = asset;
        }
    }

    static void Begin()
    {
        if (!EditorApplication.isPlaying) return;
        EditorApplication.QueuePlayerLoopUpdate();
        if (Time.frameCount < FirstFrame) return;
        EditorApplication.update -= Begin;
        SessionState.EraseBool(Running);
        try { GraphCostMeasurements.Measure(Check, 10, 20, 2); }
        catch (Exception error) { Leave(error.ToString()); }
    }

    static void Check(string report)
    {
        Debug.Log(report);
        var lines = report.Split('\n');
        var busy = Array.FindIndex(lines, line => line.Contains($"busy.asset x{BusyGraphs}"));
        var quiet = Array.FindIndex(lines, line => line.Contains($"x{QuietGraphs} "));
        var waiting = Array.FindIndex(lines, line => line.Contains($"waiting.asset x{WaitingGraphs}"));
        var machines = UnityEngine.Object.FindObjectsByType<ScriptMachine>(FindObjectsSortMode.None);
        if (busy < 0 || quiet < busy) Leave("the graphs that run every frame are not listed above the ones that only hear events");
        else if (waiting < 0 || new[] { lines[busy], lines[waiting] }.Any(line => line.StartsWith("0.00") || line.StartsWith("-"))) Leave("the busy or the waiting graphs cost nothing");
        else if (!report.Contains("Not measured") || !report.Contains("started.asset x1")) Leave("the graph whose waits begin at On Start is not named as left out");
        else if (machines.Length != BusyGraphs + QuietGraphs + WaitingGraphs + 1 || machines.Any(machine => !machine.enabled)) Leave("a graph was left switched off");
        else Leave(null);
    }

    static void Leave(string failure)
    {
        Debug.Log(failure == null ? "GRAPH_COST_CHECK_PASSED" : $"GRAPH_COST_CHECK_FAILED {failure}");
        EditorApplication.Exit(failure == null ? 0 : 1);
    }
}
