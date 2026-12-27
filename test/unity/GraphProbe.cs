// Copy into Assets in a disposable Creator SDK project, beside the probe that uses it; see README.md.
#if UNITY_EDITOR
using System;
using System.Collections;
using System.IO;
using System.Linq;
using System.Reflection;
using BS;
using Newtonsoft.Json.Linq;
using Unity.VisualScripting;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;

// What the graph probes share: a fixture scene, a run in Play mode and writes to the shared state.
public abstract class GraphProbe : MonoBehaviour
{
    protected static void Enter<Probe>(Action build) where Probe : GraphProbe
    {
        try
        {
            Require(Application.isBatchMode && File.Exists(Path.Combine(Application.dataPath, "../.kit-graph-test")),
                "run in an explicitly marked disposable batch project only");
            var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
            build();
            new GameObject("Probe").AddComponent<Probe>();
            Require(EditorSceneManager.SaveScene(scene, $"Assets/{typeof(Probe).Name}.unity"), "the fixture scene saves");
            EditorApplication.EnterPlaymode();
        }
        catch (Exception error)
        {
            Leave(typeof(Probe), error.ToString());
        }
    }

    // the builders live in an editor-only assembly, which a scene script can't name
    protected static Type Kit(string name) =>
        AppDomain.CurrentDomain.GetAssemblies().Select(one => one.GetType($"AltspaceVRKit.{name}")).First(type => type != null);

    protected static object Call(Type type, string method, params object[] arguments) =>
        type.GetMethod(method, BindingFlags.Public | BindingFlags.Static).Invoke(null, arguments);

    protected static void Require(bool ok, string step)
    {
        if (!ok) throw new InvalidOperationException(step);
    }

    protected static void RequireWhole(FlowGraph graph)
    {
        Require(graph.invalidConnections.Count == 0, "no connection is invalid");
        foreach (var unit in graph.units.OfType<Unit>())
            foreach (var input in unit.valueInputs)
                Require(input.hasValidConnection || input.hasDefaultValue || input.nullMeansSelf, $"{unit} has something in {input.key}");
    }

    static void Leave(Type probe, string failure)
    {
        Debug.Log(failure == null ? $"GRAPH_CHECK_PASSED {probe.Name}" : $"GRAPH_CHECK_FAILED {probe.Name} {failure}");
        EditorApplication.Exit(failure == null ? 0 : 1);
    }

    protected abstract IEnumerator Steps();

    void Awake()
    {
        Application.logMessageReceived += FailOnException;
    }

    void FailOnException(string message, string trace, LogType type)
    {
        // Unity's own search indexing throws in an empty project
        if (type == LogType.Exception && !trace.Contains("UnityEditor.Search")) Leave(GetType(), $"{message}\n{trace}");
    }

    // through the SDK's own Play mode space state, which a click's write goes through too
    protected static void Share(string path, string value)
    {
        // in the app a write over a value reaches a graph as a delete first
        if ((bool)JObject.Parse(BSScene.Instance().events.GetSpaceStateValue(path))["exists"])
            EventBus.Trigger("OnSpaceStateValueChanged", new CustomEventArgs(path, new object[] { "", "", true, true }));
        Ask("set", new JObject { ["path"] = path, ["value"] = value });
    }

    protected static void Remove(string path) => Ask("delete", new JObject { ["path"] = path });

    static void Ask(string op, JObject body) =>
        BSScene.Instance().events.OnStateRequest.Invoke(new BSStateRequest(_ => { }) { Target = BSStateTarget.Space, Op = op, Path = (string)body["path"], Json = body.ToString() });

    IEnumerator Start()
    {
        var steps = Steps();
        while (true)
        {
            object wait;
            try
            {
                if (!steps.MoveNext()) break;
                wait = steps.Current;
            }
            catch (Exception error)
            {
                Leave(GetType(), error.ToString());
                yield break;
            }
            yield return wait;
        }
        Leave(GetType(), null);
    }
}
#endif
