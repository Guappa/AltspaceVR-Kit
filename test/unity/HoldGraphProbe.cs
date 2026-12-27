// Copy into Assets in a disposable Creator SDK project; see README.md.
#if UNITY_EDITOR
using System;
using System.Collections;
using System.IO;
using System.Linq;
using System.Reflection;
using BS;
using BS.VisualScripting;
using Unity.VisualScripting;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;

public sealed class HoldGraphProbe : MonoBehaviour
{
    const string ScenePath = "Assets/HoldProbe.unity";
    const float Seconds = 1f;
    const int Grab = 5, Left = 0, Right = 1;

    public static void Run()
    {
        try
        {
            Prepare();
            EditorApplication.EnterPlaymode();
        }
        catch (Exception error)
        {
            Leave(error.ToString());
        }
    }

    static void Prepare()
    {
        Require(Application.isBatchMode && File.Exists(Path.Combine(Application.dataPath, "../.kit-hold-test")),
            "run in an explicitly marked disposable batch project only");
        var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
        var bar = new GameObject("Bar");
        var fill = new GameObject("Fill");
        fill.transform.SetParent(bar.transform, false);
        // an editor-only assembly, which a scene script can't name
        var builder = AppDomain.CurrentDomain.GetAssemblies().Select(one => one.GetType("AltspaceVRKit.Holding.HoldGraph")).First(type => type != null);
        var settings = Activator.CreateInstance(builder.GetNestedType("Settings"));
        var build = builder.GetMethod("Build", BindingFlags.Public | BindingFlags.Static);
        build.Invoke(null, new[] { settings, bar });
        var machine = (ScriptMachine)build.Invoke(null, new[] { settings, bar });
        Require(bar.GetComponents<ScriptMachine>().Length == 1, "building twice leaves one machine");
        var second = new GameObject("Second bar");
        new GameObject("Fill").transform.SetParent(second.transform, false);
        var controller = bar.GetComponent<Animator>().runtimeAnimatorController;
        build.Invoke(null, new[] { settings, second });
        Require(controller != null && second.GetComponent<Animator>().runtimeAnimatorController == controller, "a second bar shares the first one's Animator Controller");
        DestroyImmediate(second);
        var graph = machine.nest.macro.graph;
        Require(graph.invalidConnections.Count == 0, "no connection is invalid");
        foreach (var unit in graph.units.OfType<Unit>())
            foreach (var input in unit.valueInputs)
                Require(input.hasValidConnection || input.hasDefaultValue || input.nullMeansSelf, $"{unit} has something in {input.key}");
        new GameObject("Probe").AddComponent<HoldGraphProbe>();
        Require(EditorSceneManager.SaveScene(scene, ScenePath), "the fixture scene saves");
    }

    static void Require(bool ok, string step)
    {
        if (!ok) throw new InvalidOperationException(step);
    }

    static void Leave(string failure)
    {
        Debug.Log(failure == null ? "HOLD_GRAPH_CHECK_PASSED" : $"HOLD_GRAPH_CHECK_FAILED {failure}");
        EditorApplication.Exit(failure == null ? 0 : 1);
    }

    static void Hear(string message, string data) =>
        EventBus.Trigger(new EventHook(OnJsReturnValue.HookName, null, $"hold:{message}"), new CustomEventArgs($"hold:{message}", data));
    static void Press(int hand, int button = Grab) =>
        EventBus.Trigger("OnControllerButtonPressed", new CustomEventArgs("", button, hand));
    static void Release(int hand) =>
        EventBus.Trigger("OnControllerButtonReleased", new CustomEventArgs("", Grab, hand));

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
                Leave(error.ToString());
                yield break;
            }
            yield return wait;
        }
        Leave(null);
    }

    IEnumerator Steps()
    {
        var bar = GameObject.Find("Bar");
        var fill = bar.transform.Find("Fill");
        var held = Variables.Object(bar);
        bool IsWorking() => held.Get<bool>("Working");
        bool IsOffered() => held.Get<float>("Seconds") > 0f;
        var half = new WaitForSeconds(Seconds / 2f);
        var full = new WaitForSeconds(Seconds * 0.7f);
        yield return half;
        Require(fill.localScale.x < 0.01f, "the bar starts empty");

        Press(Right);
        yield return null;
        Require(!IsWorking(), "a grab with nothing offered starts nothing");

        Hear("offer", "1");
        Press(Right, button: 0);
        yield return null;
        Require(IsOffered() && !IsWorking(), "only the grab starts a hold");
        Press(Right);
        yield return half;
        Require(IsWorking(), "a grab starts the hold");
        Require(fill.localScale.x > 0.3f && fill.localScale.x < 0.75f, $"the bar is near half at half time, not {fill.localScale.x}");
        Require(Mathf.Approximately(fill.localScale.y, 1f), "the bar keeps its height");
        Release(Left);
        yield return null;
        Require(IsWorking(), "the other hand's release changes nothing");
        Release(Right);
        yield return null;
        yield return null;
        Require(!IsWorking() && fill.localScale.x < 0.01f, "letting go empties the bar");
        yield return full;
        Require(IsOffered(), "a hold let go is never done");

        Press(Left);
        yield return half;
        Release(Left);
        Press(Left);
        yield return full;
        Require(IsWorking() && IsOffered(), "a second hold starts from nothing");
        yield return half;
        Require(!IsWorking() && !IsOffered(), "a full hold is done and spends its offer");

        Hear("offer", "1");
        Press(Right);
        yield return half;
        Hear("offer", "2");
        yield return null;
        Require(!IsWorking() && Mathf.Approximately(held.Get<float>("Seconds"), 2f), "another offer ends the hold and takes its place");

        Hear("offer", "1");
        Hear("press", "true");
        yield return null;
        Require(IsWorking(), "a key starts it");
        Hear("letgo", "true");
        yield return null;
        Require(!IsWorking(), "and letting the key go stops it");

        Hear("tap", "true");
        Press(Right);
        Release(Right);
        yield return null;
        Require(IsWorking(), "a tapped hold goes on without the hand");
        Press(Right);
        yield return null;
        Require(!IsWorking(), "and a second press stops it");
        Hear("tap", "false");
        Press(Right);
        Release(Right);
        yield return null;
        Require(!IsWorking(), "holding works again once tapping is off");
    }
}
#endif
