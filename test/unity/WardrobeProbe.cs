// Copy into Assets in a disposable Creator SDK project; see README.md.
#if UNITY_EDITOR
using System;
using System.Collections;
using System.Linq;
using BS;
using BS.VisualScripting;
using Unity.VisualScripting;
using UnityEditor;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.SceneManagement;
using UnityEditor.SceneManagement;

public sealed class WardrobeProbe : GraphProbe
{
    const string Message = "Wardrobe:shown";
    const float Taller = 1.2f;
    static readonly string[] CoatBones = { "Hips", "Spine", "Chest", "LeftUpperArm", "LeftLowerArm", "RightUpperArm", "RightLowerArm" };
    static readonly string[] JeansBones = { "Hips", "LeftUpperLeg", "LeftLowerLeg", "RightUpperLeg", "RightLowerLeg" };
    // where the other player stands, and which way
    static readonly Vector3 Away = new Vector3(40f, 2f, -15f);
    static readonly Quaternion Facing = Quaternion.Euler(0f, 130f, 0f);

    public static void Run() => Enter<WardrobeProbe>(Prepare);

    static void Prepare()
    {
        var builder = Kit("Dressing.Wardrobe");
        var wardrobe = new GameObject("Closet");
        Require(((string)Call(builder, "Build", wardrobe)).Contains("ready for garments"), "an empty wardrobe says what goes in it");
        var hat = GameObject.CreatePrimitive(PrimitiveType.Cube);
        hat.name = "Bowler";
        hat.transform.SetParent(wardrobe.transform.Find("Hats"));
        hat.transform.position = new Vector3(0f, 1.7f, 0f);
        hat.transform.localScale = Vector3.one * 0.2f;
        hat.AddComponent<Rigidbody>();
        hat.AddComponent<FixedJoint>();
        var clothes = wardrobe.transform.Find("Clothes");
        Garment(wardrobe, "Coat", CoatBones).SetParent(clothes);
        Garment(wardrobe, "Jeans", JeansBones).SetParent(clothes);
        Garment(wardrobe, "Vest", new[] { "Hips", "Spine", "Chest" }).SetParent(clothes);
        Garment(wardrobe, "Sleeves", new[] { "LeftLowerArm", "RightLowerArm" }).SetParent(clothes);
        Variables.Object(wardrobe).Set("Sets", 3);
        RequireRefused(() => Call(builder, "Build", wardrobe), "Save the scene", "a scene with no file has nowhere to keep the graphs");
        Require(EditorSceneManager.SaveScene(SceneManager.GetActiveScene(), $"Assets/{nameof(WardrobeProbe)}.unity"), "the scene saves before the build");
        Call(builder, "Build", wardrobe);
        wardrobe.name = "Wardrobe";
        Call(builder, "Build", wardrobe);
        Require(wardrobe.transform.Find("Sets/Set 1").childCount == 15, "a wardrobe with a new name keeps none of the old joints");
        var id = Joint(wardrobe.transform, 1, "Hips").GetComponent<BSObjectId>().Id;
        Variables.Object(wardrobe).Set("Sets", 2);
        var said = (string)Call(builder, "Build", wardrobe);
        Require(said.Contains("\"Bowler\": \"head\", \"Coat\": \"top\", \"Jeans\": \"legs\", \"Vest\": \"top\", \"Sleeves\": \"top\"") && said.Contains("sets: 2"), $"the build gives the page its options, not {said}");
        Require(Joint(wardrobe.transform, 1, "Hips").GetComponent<BSObjectId>().Id == id, "a rebuild keeps the joints' ids");
        Require(wardrobe.transform.Find("Sets").childCount == 2, "a rebuild takes spare sets out");
        var machines = wardrobe.GetComponentsInChildren<ScriptMachine>(true);
        Require(machines.Length == 4, $"each set has its two graphs once, not {machines.Length} in all");
        foreach (var machine in machines.Take(2)) RequireWhole(machine.nest.macro.graph);
        Require(wardrobe.transform.Find("Sets").GetComponentsInChildren<Collider>(true).Length == 0, "nothing worn has a collider");
        Require(wardrobe.transform.Find("Sets").GetComponentsInChildren<Rigidbody>(true).Length == 0, "or falls off its wearer");
        Require(AssetDatabase.GetAssetPath(machines[0].nest.macro).StartsWith($"Assets/{nameof(WardrobeProbe)}/"), "the graphs are kept beside their scene");
        Garment(wardrobe, "Cape", new[] { "Shoulder" }).SetParent(clothes);
        RequireRefused(() => Call(builder, "Build", wardrobe), "Cape is skinned to the bone Shoulder", "a bone no joint carries is turned down");
        DestroyImmediate(clothes.Find("Cape").gameObject);
        Call(builder, "Build", wardrobe);
    }

    static void RequireRefused(Action build, string reason, string step)
    {
        try
        {
            build();
        }
        catch (System.Reflection.TargetInvocationException refused)
        {
            Require(refused.InnerException.Message.Contains(reason), $"{step}, not for: {refused.InnerException.Message}");
            return;
        }
        Require(false, step);
    }

    static Transform Joint(Transform wardrobe, int set, string name) => wardrobe.Find($"Sets/Set {set}/Wardrobe {set} {name}");

    // one triangle at each bone, so a baked vertex tells where that bone carries the cloth
    static Transform Garment(GameObject wardrobe, string name, string[] bones)
    {
        var garment = new GameObject(name).transform;
        var pose = wardrobe.transform.Find("Rest pose");
        var hung = bones.Select(bone =>
        {
            var made = new GameObject(bone).transform;
            made.SetParent(garment);
            var joint = pose.Find(bone);
            made.position = joint != null ? joint.position : new Vector3(0f, 1.023f, -0.011f);
            made.rotation = Quaternion.Euler(20f, 70f, 10f);
            return made;
        }).ToArray();
        var around = new[] { Vector3.zero, Vector3.right * 0.05f, Vector3.forward * 0.05f };
        var mesh = new Mesh { name = name };
        mesh.vertices = hung.SelectMany(bone => around.Select(off => bone.position + off)).ToArray();
        mesh.triangles = Enumerable.Range(0, hung.Length * 3).ToArray();
        mesh.boneWeights = Enumerable.Range(0, hung.Length * 3).Select(index => new BoneWeight { boneIndex0 = index / 3, weight0 = 1f }).ToArray();
        mesh.bindposes = hung.Select(bone => bone.worldToLocalMatrix).ToArray();
        mesh.AddBlendShapeFrame("Chest", 100f, Enumerable.Repeat(Vector3.back * 0.1f, hung.Length * 3).ToArray(), null, null);
        mesh.RecalculateNormals();
        AssetDatabase.CreateAsset(mesh, $"Assets/{name}.asset");
        var cloth = new GameObject("Mesh").AddComponent<SkinnedMeshRenderer>();
        cloth.transform.SetParent(garment);
        (cloth.sharedMesh, cloth.bones, cloth.rootBone) = (mesh, hung, hung[0]);
        return garment;
    }

    static void Hear(string words) =>
        EventBus.Trigger(new EventHook(OnJsReturnValue.HookName, null, Message), new CustomEventArgs(Message, words));

    static Transform Find(string name) => Resources.FindObjectsOfTypeAll<Transform>().Single(found => found.name == name && found.gameObject.scene.isLoaded);

    Transform _wardrobe;

    Vector3 Rest(string joint) => _wardrobe.Find($"Rest pose/{joint}").position;

    static Vector3 OnPlayer(Vector3 rest) => Away + Facing * (rest * Taller);

    // as the app hangs them: on the joints of a larger avatar whose bones are turned in ways of their own
    void Wear(int set, Func<string, Vector3> place)
    {
        var index = 0;
        foreach (Transform joint in _wardrobe.Find("Rest pose"))
            Joint(_wardrobe, set, joint.name).SetPositionAndRotation(place(joint.name), Quaternion.Euler(37f * index, 71f * index++, 113f * index));
    }

    GameObject Worn(int set, string joint, string garment) => Joint(_wardrobe, set, joint).Find(joint == "Head" ? $"Spot/{garment}" : $"Spot/Garments/{garment}").gameObject;

    // the first vertex at a bone, in the world
    Vector3 ClothAt(int set, string garment, string[] bones, string bone)
    {
        var cloth = Worn(set, "Hips", garment).GetComponentInChildren<SkinnedMeshRenderer>();
        var mesh = cloth.sharedMesh;
        var index = Array.IndexOf(bones, bone);
        return cloth.bones[index].TransformPoint(mesh.bindposes[index].MultiplyPoint3x4(mesh.vertices[index * 3]));
    }

    static void RequireNear(Vector3 at, Vector3 wanted, string step) =>
        Require(Vector3.Distance(at, wanted) < 0.012f, $"{step}: it is at {at:F3}, {Vector3.Distance(at, wanted):F3} m from {wanted:F3}");

    protected override IEnumerator Steps()
    {
        _wardrobe = Find("Wardrobe");
        yield return null;
        Require(!Worn(1, "Hips", "Coat").activeInHierarchy && !Worn(1, "Head", "Bowler").activeInHierarchy, "nothing shows before anyone dresses");

        const string dressed = "|1:Coat||1:Jeans||1:Bowler||1=2||1^2||1bends|";
        // said before the joints have reached their wearer
        Hear(dressed);
        yield return null;
        Wear(1, joint => OnPlayer(Rest(joint)));
        Hear(dressed);
        yield return null;
        yield return null;
        Require(Worn(1, "Hips", "Coat").activeInHierarchy && Worn(1, "Hips", "Jeans").activeInHierarchy && Worn(1, "Head", "Bowler").activeInHierarchy, "what is worn shows");
        Require(!Worn(1, "Hips", "Sleeves").activeInHierarchy, "a garment named as a part of the rig stays away while nobody wears it");
        Require(!Worn(2, "Hips", "Coat").activeInHierarchy, "and on nobody else");
        foreach (var bone in CoatBones.Where(bone => bone != "Spine" && bone != "Chest")) RequireNear(ClothAt(1, "Coat", CoatBones, bone), OnPlayer(Rest(bone)), $"a larger player's coat fits at {bone}");
        RequireNear(ClothAt(1, "Coat", CoatBones, "Chest"), OnPlayer(Rest("Chest")), "the chest grows with the shoulders");
        foreach (var bone in JeansBones) RequireNear(ClothAt(1, "Jeans", JeansBones, bone), OnPlayer(Rest(bone)), $"and their trousers at {bone}");
        var coat = Worn(1, "Hips", "Coat").GetComponentInChildren<SkinnedMeshRenderer>();
        Require(Mathf.Approximately(coat.GetBlendShapeWeight(0), 50f), $"the third size gives the chest its room, not {coat.GetBlendShapeWeight(0)}");
        Require(coat.shadowCastingMode == ShadowCastingMode.Off, "the coat casts no shadow");
        var hat = Worn(1, "Head", "Bowler").transform;
        Require(Mathf.Approximately(hat.localScale.x, 1.25f), $"the third size of hat is a quarter larger, not {hat.localScale.x}");
        Require(hat.GetComponentInChildren<MeshRenderer>().gameObject.layer == 0, "others see it");

        // an arm swung every way, past straight up
        for (var degrees = 0; degrees < 360; degrees += 45)
        {
            var turn = Quaternion.Euler(0f, 30f, degrees);
            Vector3 Swung(string joint)
            {
                var rest = Rest(joint);
                var shoulder = Rest("RightUpperArm");
                return OnPlayer(joint == "RightLowerArm" || joint == "RightHand" ? shoulder + turn * (rest - shoulder) : rest);
            }
            Wear(1, Swung);
            yield return null;
            yield return null;
            RequireNear(ClothAt(1, "Coat", CoatBones, "RightLowerArm"), Swung("RightLowerArm"), $"the sleeve follows an arm turned {degrees} degrees");
        }

        // raised shoulders are no new size until they have stayed, once the first readings are past
        Hear(dressed);
        Wear(1, joint => OnPlayer(Rest(joint) * 0.8f));
        var size = Find("Wardrobe 1 Chest").Find("Spot/Chest frame/Chest size");
        Hear(dressed);
        yield return null;
        Require(Mathf.Abs(size.localScale.y - Taller) < 0.01f, $"one reading leaves the size alone, not {size.localScale.y}");
        for (var message = 0; message < 3; message++) Hear(dressed);
        yield return null;
        Require(Mathf.Abs(size.localScale.y - Taller * 0.8f) < 0.01f, $"one that stays changes it, not {size.localScale.y}");

        // the wearer's own page: the hands hover ahead while the arms its avatar shows hang
        Wear(2, joint => joint.EndsWith("Hand") || joint.EndsWith("LowerArm") ? OnPlayer(Rest("Chest") + Vector3.forward * 0.4f) : OnPlayer(Rest(joint)));
        Hear("|2:Coat||2:Bowler||2=0||2^0||2bends||2me||2restsLeft||2restsRight|");
        yield return null;
        yield return null;
        foreach (var side in new[] { "Left", "Right" })
        {
            var shoulder = OnPlayer(Rest(side + "UpperArm"));
            var elbow = ClothAt(2, "Coat", CoatBones, side + "LowerArm");
            Require(shoulder.y - elbow.y > 0.3f && shoulder.y - elbow.y < 0.36f, $"the wearer's own {side} sleeve hangs, with its elbow {shoulder.y - elbow.y} m down");
        }
        var own = Worn(2, "Head", "Bowler");
        Require(own.GetComponentInChildren<MeshRenderer>().gameObject.layer == 21, "only a mirror shows a wearer their own hat");
        Require(!Worn(1, "Hips", "Coat").activeInHierarchy, "a set no message names is put away");
        // a hand that holds something, within reach of the elbow
        var right = Joint(_wardrobe, 2, "RightUpperArm");
        right.rotation = Facing * Quaternion.FromToRotation(Vector3.up, Vector3.forward);
        var held = OnPlayer(Rest("RightUpperArm") + Vector3.forward * 0.29f + Vector3.up * 0.25f);
        Joint(_wardrobe, 2, "RightHand").position = held;
        Hear("|2:Coat||2=0||2^0||2bends||2me||2restsLeft|");
        yield return null;
        yield return null;
        RequireNear(ClothAt(2, "Coat", CoatBones, "RightLowerArm"), OnPlayer(Rest("RightUpperArm") + Vector3.forward * 0.2917f), "a full hand's sleeve bends at the elbow");

        Hear("");
        yield return null;
        Require(!Worn(2, "Hips", "Coat").activeInHierarchy && !Joint(_wardrobe, 2, "Chest").Find("Spot").gameObject.activeSelf, "a set on nobody rests");
    }
}
#endif
