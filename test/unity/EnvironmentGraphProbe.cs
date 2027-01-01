// Copy into Assets in a disposable Creator SDK project; see README.md.
#if UNITY_EDITOR
using System;
using System.Collections;
using BS.VisualScripting;
using Unity.VisualScripting;
using UnityEditor;
using UnityEngine;

public sealed class EnvironmentGraphProbe : GraphProbe
{
    const float FadeSeconds = 0.5f;
    const int FogDensity = 1;

    public static void Run() => Enter<EnvironmentGraphProbe>(Prepare);

    static void Prepare()
    {
        var holder = new GameObject("Environment");
        var builder = Kit("Environments.EnvironmentGraph");
        RenderSettings.fogDensity = 0f;
        Call(builder, "Build", Activator.CreateInstance(builder.GetNestedType("Settings")), holder);
        AssetDatabase.SaveAssets();
    }

    static void Look(int format, float fromDensity, float toDensity)
    {
        var look = FormattableString.Invariant($"\"{format},{FadeSeconds},0.5,{FogDensity},,{fromDensity},0,0,0,{toDensity},0,0,0\"");
        EventBus.Trigger(new EventHook(OnJsReturnValue.HookName, null, "environment:look"), new CustomEventArgs("environment:look", look));
    }

    protected override IEnumerator Steps()
    {
        var faded = new WaitForSeconds(FadeSeconds * 1.6f);
        yield return null;
        // entering Play mode read the graph back from its saved asset, as opening the project again does
        RequireWhole(GameObject.Find("Environment").GetComponent<ScriptMachine>().nest.macro.graph);

        Look(1, 0f, 0.25f);
        yield return new WaitForSeconds(FadeSeconds / 2f);
        Require(RenderSettings.fogDensity > 0.02f && RenderSettings.fogDensity < 0.23f, $"the fog is on its way at half time, not {RenderSettings.fogDensity}");
        yield return faded;
        Require(Mathf.Approximately(RenderSettings.fogDensity, 0.25f), $"the fog arrives, not {RenderSettings.fogDensity}");

        Look(9, 0.25f, 0.5f);
        yield return faded;
        Require(Mathf.Approximately(RenderSettings.fogDensity, 0.25f), "a look in an unknown format is not shown");

        Look(1, 0.25f, 0.5f);
        yield return null;
        Look(1, 0.25f, 0.1f);
        yield return faded;
        Require(Mathf.Approximately(RenderSettings.fogDensity, 0.1f), $"a newer look takes the place of the last, not {RenderSettings.fogDensity}");
    }
}
#endif
