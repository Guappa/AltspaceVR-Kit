// Copy into Assets in a disposable Creator SDK project; see README.md.
#if UNITY_EDITOR
using System.Collections;
using BS;
using Unity.VisualScripting;
using UnityEngine;

public sealed class MovingPartsProbe : GraphProbe
{
    const string Shared = "parts.pair";
    static readonly Vector3 Rest = new Vector3(1f, 0f, 0f), Out = new Vector3(1f, 0f, 0.5f);

    public static void Run() => Enter<MovingPartsProbe>(Prepare);

    static GameObject Part(string name, params (Vector3 place, float turn)[] poses)
    {
        var builder = Kit("Moving.MovingParts");
        var part = GameObject.CreatePrimitive(PrimitiveType.Cube);
        part.name = name;
        foreach (var (place, turn) in poses)
        {
            part.transform.SetLocalPositionAndRotation(place, Quaternion.Euler(0f, turn, 0f));
            Call(builder, "SavePosition", part);
        }
        Call(builder, "ShowNext", part);
        return part;
    }

    static void Prepare()
    {
        var tray = Part("Tray", (Rest, 0f), (Out, 0f));
        Require(tray.GetComponents<ScriptMachine>().Length == 1, "two saved positions leave one machine");
        Require(Vector3.Distance(tray.transform.localPosition, Rest) < 0.001f, "showing the next position after the last goes back to the first");
        Require(tray.transform.Find("Press").gameObject.layer == 5, "the click box is on the UI layer");
        RequireWhole(tray.GetComponent<ScriptMachine>().nest.macro.graph);
        var hidden = new GameObject("Held");
        Variables.Object(tray).Set("Contents", hidden);

        foreach (var (name, turn) in new[] { ("Left leaf", -100f), ("Right leaf", 100f) })
        {
            var leaf = Part(name, (Vector3.zero, 0f), (Vector3.zero, turn));
            Variables.Object(leaf).Set("Key", Shared);
        }
        Part("Lever", (Vector3.zero, 0f), (Vector3.zero, 60f), (Vector3.zero, 120f));
        var copy = Instantiate(tray);
        copy.name = "Copy";
        copy.GetComponent<BSObjectId>().ForceGenerateId();
    }

    static void Click(GameObject part) =>
        EventBus.Trigger("OnClick", new CustomEventArgs(BSScene.UnityId(part.transform.Find("Press").gameObject).ToString(), new object[] { Vector3.zero, Vector3.up }));

    static float Turn(GameObject part) => Mathf.DeltaAngle(0f, part.transform.localEulerAngles.y);

    protected override IEnumerator Steps()
    {
        GameObject Named(string name) => GameObject.Find(name);
        var (tray, copy, left, right, lever) = (Named("Tray"), Named("Copy"), Named("Left leaf"), Named("Right leaf"), Named("Lever"));
        var held = Variables.Object(tray).Get<GameObject>("Contents");
        yield return null;
        var trayKey = Variables.Object(tray).Get<string>("Key");
        Require(trayKey == $"parts.{tray.GetComponent<BSObjectId>().Id}", $"an empty key becomes the part's own, not {trayKey}");
        Require(Variables.Object(copy).Get<string>("Key") != trayKey, "a copy has a key of its own");
        Require(!held.activeSelf, "what it holds is hidden at rest");

        Share(Shared, "1");
        yield return null;
        yield return null;
        Require(Mathf.Abs(Turn(left) + 100f) < 1f && Mathf.Abs(Turn(right) - 100f) < 1f, "state that comes on arrival shows at once, on every part with the key");
        yield return new WaitForSeconds(5f);

        Click(tray);
        yield return new WaitForSeconds(0.4f);
        var halfway = tray.transform.localPosition.z;
        Require(halfway > 0.05f && halfway < 0.45f, $"it is on its way at half time, not at {halfway}");
        Require(held.activeSelf, "what it holds shows once it moves");
        yield return new WaitForSeconds(0.7f);
        Require(Vector3.Distance(tray.transform.localPosition, Out) < 0.001f, "it gets there");
        Require(Vector3.Distance(copy.transform.localPosition, Rest) < 0.001f, "and its copy stays");
        Click(tray);
        yield return new WaitForSeconds(0.3f);
        Click(tray);
        yield return new WaitForSeconds(1.2f);
        Require(Vector3.Distance(tray.transform.localPosition, Out) < 0.001f, "a click on the way turns it round");
        Click(tray);
        yield return new WaitForSeconds(1.2f);
        Require(Vector3.Distance(tray.transform.localPosition, Rest) < 0.001f && !held.activeSelf, "back at rest it hides what it holds");

        Click(lever);
        yield return new WaitForSeconds(1.2f);
        Require(Mathf.Abs(Turn(lever) - 60f) < 1f, "a click goes to the next position, not the last");
        Share(Variables.Object(lever).Get<string>("Key"), "2");
        yield return new WaitForSeconds(1.2f);
        Require(Mathf.Abs(Turn(lever) - 120f) < 1f, "a written state sends it anywhere");
        Share(Variables.Object(lever).Get<string>("Key"), "2");
        yield return new WaitForSeconds(0.1f);
        Require(Mathf.Abs(Turn(lever) - 120f) < 0.1f, "the same state written again moves nothing");
        Share(Variables.Object(lever).Get<string>("Key"), "9");
        yield return new WaitForSeconds(0.3f);
        Require(Mathf.Abs(Turn(lever) - 120f) < 1f, "a number past the last position is the last");
        Click(lever);
        yield return new WaitForSeconds(2f);
        Require(Mathf.Abs(Turn(lever)) < 1f, "after the last comes the first");

        Variables.Object(lever).Set("Moves on click", false);
        Click(lever);
        yield return new WaitForSeconds(1f);
        Require(Mathf.Abs(Turn(lever)) < 1f, "a click does nothing where the page decides");

        left.SetActive(false);
        Remove(Shared);
        yield return new WaitForSeconds(1.2f);
        left.SetActive(true);
        yield return null;
        yield return null;
        Require(Mathf.Abs(Turn(right)) < 1f, "a deleted state is the first position");
        Require(Mathf.Abs(Turn(left)) < 1f, "one switched back on stands as the room has it");
    }
}
#endif
