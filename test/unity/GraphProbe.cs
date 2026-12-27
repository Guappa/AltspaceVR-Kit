// Copy into Assets in a disposable Creator SDK project, beside the probe that uses it; see README.md.
#if UNITY_EDITOR
using System;
using System.Collections;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Reflection;
using BS;
using BS.Utilities.Async;
using Newtonsoft.Json.Linq;
using Unity.VisualScripting;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;

// What the graph probes share: a fixture scene, a run in Play mode and a stand-in for the room's space state.
public abstract class GraphProbe : MonoBehaviour
{
    protected readonly Dictionary<string, string> state = new Dictionary<string, string>();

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
        var events = BSScene.Instance().events;
        events.GetSpaceStateValue = path => new JObject
        {
            ["exists"] = state.ContainsKey(path),
            ["value"] = state.TryGetValue(path, out var value) ? value : "",
        }.ToString();
        // the app runs its queued work from a component this scene leaves out
        StartCoroutine(UnityMainThreadTaskScheduler.Default.Coroutine());
        events.OnStateRequest.AddListener(request =>
        {
            var body = JObject.Parse(request.Json);
            Share((string)body["path"], (string)body["value"]);
        });
    }

    void FailOnException(string message, string trace, LogType type)
    {
        if (type == LogType.Exception) Leave(GetType(), $"{message}\n{trace}");
    }

    protected void Share(string path, string value)
    {
        // a write over a value reaches a graph as a delete, then the new value
        if (state.ContainsKey(path)) Remove(path);
        state[path] = value;
        Tell(path, value, false);
    }

    protected void Remove(string path)
    {
        state.Remove(path);
        Tell(path, "", true);
    }

    static void Tell(string path, string value, bool deleted) =>
        EventBus.Trigger("OnSpaceStateValueChanged", new CustomEventArgs(path, new object[] { value, $"\"{value}\"", true, deleted }));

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
