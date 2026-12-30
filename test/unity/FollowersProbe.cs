// Copy into Assets in a disposable Creator SDK project; see README.md.
#if UNITY_EDITOR
using System.Collections;
using System.Collections.Generic;
using BS;
using Unity.VisualScripting;
using UnityEngine;
using UnityEngine.AI;

public sealed class FollowersProbe : GraphProbe
{
    const string Key = "followers.Dog";
    // far from the spawn, where the SDK's own player stands
    static readonly Vector3 Yard = new Vector3(200f, 0f, 0f);

    public static void Run() => Enter<FollowersProbe>(Prepare);

    static void Prepare()
    {
        var dog = new GameObject("Dog");
        dog.transform.position = Yard;
        var builder = Kit("Following.Followers");
        Call(builder, "Build", dog, System.Type.Missing);
        var machine = (ScriptMachine)Call(builder, "Build", dog, System.Type.Missing);
        Require(dog.GetComponents<ScriptMachine>().Length == 1, "building twice leaves one machine");
        RequireWhole(machine.nest.macro.graph);
        var bench = new GameObject("Bench");
        bench.transform.position = Yard + new Vector3(-6f, 0f, 0f);
        Variables.Object(dog).Set("Places", new AotList(new[] { bench }));
        dog.SetActive(false);
    }

    static Transform Player(string uid, Vector3 place)
    {
        var player = new GameObject(uid);
        var user = player.AddComponent<UserData>();
        user.uid = user.id = user.name = uid;
        player.AddComponent<CapsuleCollider>().height = 1.8f;
        player.transform.position = Yard + place + Vector3.up * 0.9f;
        return player.transform;
    }

    static float Apart(Transform one, Transform other)
    {
        var way = one.position - other.position;
        way.y = 0f;
        return way.magnitude;
    }

    protected override IEnumerator Steps()
    {
        var floor = new List<NavMeshBuildSource>
        {
            new NavMeshBuildSource { shape = NavMeshBuildSourceShape.Box, size = new Vector3(40f, 0.2f, 40f), transform = Matrix4x4.Translate(Yard + Vector3.down * 0.1f) },
        };
        NavMesh.AddNavMeshData(NavMeshBuilder.BuildNavMeshData(NavMesh.GetSettingsByIndex(0), floor, new Bounds(Yard, Vector3.one * 50f), Vector3.zero, Quaternion.identity));
        var isMine = true;
        BSScene.Instance().data.NSODoIOwn = (_, _) => isMine;
        foreach (var root in gameObject.scene.GetRootGameObjects()) if (root.name == "Dog") root.SetActive(true);
        var dog = GameObject.Find("Dog").transform;
        var bench = GameObject.Find("Bench").transform;
        var agent = dog.GetComponent<NavMeshAgent>();
        string Reached() => Variables.Object(dog.gameObject).Get<string>("Reached");
        var (near, far) = (Player("near-uid", new Vector3(3f, 0f, 0f)), Player("far-uid", new Vector3(0f, 0f, 7f)));
        yield return new WaitForSeconds(1f);
        Require(!agent.enabled && Vector3.Distance(dog.position, Yard) < 0.1f, "it rests while it has no order");

        Share(Key, "except ");
        yield return new WaitForSeconds(2.5f);
        Require(Apart(dog, near) < 1.6f, $"it goes to the nearest player, not {Apart(dog, near)} m from them");
        Require(Reached() == "near-uid", $"and reaches them, not \"{Reached()}\"");

        Share(Key, "except near-uid");
        yield return new WaitForSeconds(4f);
        Require(Apart(dog, far) < 1.6f && Reached() == "far-uid", "it leaves out the players it is told to");
        Share(Key, "only near-uid");
        yield return new WaitForSeconds(4f);
        Require(Reached() == "near-uid", "it goes to the one it is told to");
        near.position += Vector3.right * 5f;
        yield return new WaitForSeconds(1f);
        Require(Reached() == "", "a target that gets away is no longer reached");
        yield return new WaitForSeconds(3f);
        Require(Reached() == "near-uid", "and is reached again");

        Share(Key, "place 0");
        yield return new WaitForSeconds(6f);
        Require(Apart(dog, bench) < 1.3f && Reached() == "place 0", "it goes to a place");
        Share(Key, "place 0");
        yield return null;
        Require(Reached() == "place 0", "the same order again isn't a new one");
        isMine = false;
        yield return new WaitForSeconds(1f);
        Require(!agent.enabled, "a copy that isn't this player's doesn't walk");
        Share(Key, "except ");
        yield return new WaitForSeconds(2f);
        Require(Apart(dog, bench) < 1.3f, "and stays where the owner has it");
        isMine = true;
        yield return new WaitForSeconds(5f);
        Require(Reached() != "", "it walks on once it is this player's");
        Share(Key, "");
        yield return new WaitForSeconds(0.5f);
        Require(!agent.enabled, "it rests again when its order is taken away");
        Share(Key, "stand 204 0 4");
        yield return null;
        yield return null;
        Require(Vector3.Distance(dog.position, new Vector3(204f, 0f, 4f)) < 0.3f, $"it stands at a point at once, not at {dog.position}");
        yield return new WaitForSeconds(0.5f);
        Require(Reached() == "stand 204 0 4", $"and tells of it, not of \"{Reached()}\"");
        Share(Key, "spot 196 0 4");
        yield return new WaitForSeconds(0.5f);
        Require(dog.position.x < 203.9f && dog.position.x > 197f, $"it walks to a point rather than jumping, now at {dog.position}");
        yield return new WaitForSeconds(3f);
        Require(Reached() == "spot 196 0 4", $"and gets there, not \"{Reached()}\"");
        Share(Key, "place 5");
        yield return new WaitForSeconds(1f);
        Require(!agent.enabled, "a place it doesn't have leaves it where it is");
    }
}
#endif
