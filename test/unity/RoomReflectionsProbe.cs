// Copy into Assets in a disposable Creator SDK project; see README.md.
#if UNITY_EDITOR
using System.Collections;
using BS;
using Unity.VisualScripting;
using UnityEditor;
using UnityEngine;
using UnityEngine.Rendering;

public sealed class RoomReflectionsProbe : GraphProbe
{
    static readonly Vector3 Hall = new Vector3(0, 1.5f, 0), Study = new Vector3(20, 1.5f, 0), Nowhere = new Vector3(0, 1.5f, 200);

    public static void Run() => Enter<RoomReflectionsProbe>(Prepare);

    static void Prepare()
    {
        AddProbe("Yard", Vector3.zero, 100f, 1);
        AddProbe("Hall", Hall, 8f, 2);
        AddProbe("Study", Study, 8f, 2);
        var builder = Kit("Environments.RoomReflections");
        Call(builder, "Build");
        var machine = (ScriptMachine)Call(builder, "Build");
        Require(machine.GetComponents<ScriptMachine>().Length == 1, "building twice leaves one machine");
        RequireWhole(machine.nest.macro.graph);
    }

    static void AddProbe(string name, Vector3 position, float size, int importance)
    {
        var picture = new Cubemap(16, TextureFormat.RGBA32, false);
        AssetDatabase.CreateAsset(picture, $"Assets/{name}.cubemap");
        var probe = new GameObject(name).AddComponent<ReflectionProbe>();
        probe.transform.position = position;
        probe.mode = ReflectionProbeMode.Custom;
        probe.size = Vector3.one * size;
        probe.importance = importance;
        probe.customBakedTexture = picture;
    }

    static string Shown => RenderSettings.customReflectionTexture == null ? "nothing" : RenderSettings.customReflectionTexture.name;

    protected override IEnumerator Steps()
    {
        var settle = new WaitForSeconds(0.6f);
        var head = new GameObject("Head").transform;
        var player = new GameObject("Player").AddComponent<UserData>();
        player.isLocal = true;
        player.Head = head;
        // the SDK's own player comes first otherwise, and falls out of the rooms as there is no floor
        BSScene.Instance().users.Insert(0, player);

        foreach (var (spot, room) in new[] { (Hall, "Hall"), (Study, "Study"), (new Vector3(10, 1.5f, 0), "Yard"), (new Vector3(4.3f, 1.5f, 0), "Yard"), (Nowhere, "Yard"), (Hall, "Hall"),
                     (new Vector3(4.3f, 1.5f, 0), "Hall"), (new Vector3(4.8f, 1.5f, 0), "Yard"), (Hall, "Hall") })
        {
            head.position = spot;
            yield return settle;
            Require(Shown == room, $"at {spot} the default picture is {room}, not {Shown}");
        }
        GameObject.Find("Hall").SetActive(false);
        yield return settle;
        Require(Shown == "Yard", $"a room switched off gives way to the place round it, not {Shown}");
        Destroy(GameObject.Find("Study"));
        head.position = Study;
        yield return settle;
        Require(Shown == "Yard", $"a probe that is gone is passed over, not {Shown}");
    }
}
#endif
