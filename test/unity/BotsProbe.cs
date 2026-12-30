// Copy into Assets in a disposable Creator SDK project; see README.md.
#if UNITY_EDITOR
using System.Collections;
using System.Globalization;
using System.Linq;
using BS;
using BS.VisualScripting;
using Unity.VisualScripting;
using UnityEngine;
using UnityEngine.AI;

public sealed class BotsProbe : GraphProbe
{
    // far from the spawn, where the SDK's own player stands
    static readonly Vector3 Yard = new Vector3(200f, 0f, 0f);

    public static void Run() => Enter<BotsProbe>(Prepare);

    static void Prepare()
    {
        // text the graph sends must read the same on a device that writes a comma in its numbers
        CultureInfo.DefaultThreadCurrentCulture = CultureInfo.GetCultureInfo("sv-SE");
        GameObject Character(string name, Vector3 place)
        {
            var character = new GameObject(name);
            character.transform.position = Yard + place;
            return character;
        }
        var (ash, birch) = (Character("Ash", Vector3.zero), Character("Birch", new Vector3(-1.25f, 0f, 3f)));
        var builder = Kit("Following.Bots");
        Call(builder, "Build", (object)new[] { ash });
        var machine = (ScriptMachine)Call(builder, "Build", (object)new[] { ash, birch });
        Require(GameObject.Find("Bots") == machine.gameObject && machine.GetComponents<ScriptMachine>().Length == 1, "building twice leaves one graph on one object");
        Require(birch.GetComponent<NavMeshAgent>() != null, "each bot is a follower");
        Require(birch.GetComponent<Variables>().declarations.Get<float>("Sight") == 25f, "and finds a player as far off as it sees one");
        RequireWhole(machine.nest.macro.graph);
        var wall = GameObject.CreatePrimitive(PrimitiveType.Cube);
        wall.name = "Wall";
        wall.layer = 14;
        wall.transform.position = Yard + new Vector3(3f, 1f, 0f);
        wall.transform.localScale = new Vector3(0.2f, 2f, 2f);
        var zone = GameObject.CreatePrimitive(PrimitiveType.Cube);
        zone.transform.position = Yard + new Vector3(0f, 1f, 5f);
        zone.GetComponent<Collider>().isTrigger = true;
        ash.SetActive(false);
        birch.SetActive(false);
    }

    static string Ask(string question)
    {
        EventBus.Trigger(new EventHook(OnJsReturnValue.HookName, null, "bots:look"), new CustomEventArgs("bots:look", $"\"{question}\""));
        return Variables.Object(GameObject.Find("Bots")).Get<string>("Answer");
    }

    protected override IEnumerator Steps()
    {
        CultureInfo.CurrentCulture = CultureInfo.GetCultureInfo("sv-SE");
        yield return new WaitForSeconds(0.5f);
        var head = new GameObject("Head").transform;
        head.position = Yard + new Vector3(6f, 1.6f, 0f);
        var player = new GameObject("Player").AddComponent<UserData>();
        player.uid = player.id = player.name = "near-uid";
        player.Head = head;
        BSScene.Instance().users.Add(player);
        var arriving = new GameObject("Arriving").AddComponent<UserData>();
        arriving.uid = arriving.id = arriving.name = "new-uid";
        BSScene.Instance().users.Add(arriving);

        var parts = Ask("7").Split('|');
        Require(parts.Length == 4 && parts[0] == "7" && parts[1] == "", $"a question with no lines is answered with places alone, not {string.Join("|", parts)}");
        Require(parts[2].Split(';').Contains("(206.00, 1.60, 0.00) near-uid"), $"it tells where a player's head is, not {parts[2]}");
        Require(parts[2].Split(';').Contains("(0.00, 0.00, 0.00) new-uid"), $"and that one has no body yet, not {parts[2]}");
        Require(parts[3] == "(200.00, 0.00, 0.00) Ash;(198.75, 0.00, 3.00) Birch;", $"it tells where every bot is, not {parts[3]}");

        parts = Ask("8;200.00 1.50 0.00 206.00 1.60 0.00;200.00 1.50 0.00 200.00 1.50 9.00;200.00 3.50 0.00 206.00 3.50 0.00").Split('|');
        Require(parts[0] == "8" && parts[1] == "011", $"a wall blocks a line, and neither a trigger zone nor open air does: 011, not {parts[1]}");
        Destroy(GameObject.Find("Wall"));
        yield return null;
        Require(Ask("9;200.00 1.50 0.00 206.00 1.60 0.00").Split('|')[1] == "1", "a wall that is gone no longer blocks");
    }
}
#endif
