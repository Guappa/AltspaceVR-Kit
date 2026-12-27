using System;
using System.Collections.Generic;
using System.Linq;
using BS;
using BS.VisualScripting;
using Unity.VisualScripting;
using UnityEditor;
using UnityEngine;

namespace AltspaceVRKit.Moving
{
    // Gives a scene object positions it moves between, the same for everyone: a click asks for the next one through space
    // state, and one graph shared by every part eases it there. It runs only while a part is on its way, and needs no page.
    public static class MovingParts
    {
        // what space state holds under a part's key: the number of the position, 0 for the first
        public const string KeyVariable = "Key", KeyStart = "parts.";
        public const string SecondsVariable = "Seconds", ClickableVariable = "Moves on click";
        public const string PositionsVariable = "Positions", RotationsVariable = "Rotations";
        public const string PressName = "Press", ContentsName = "Contents", SoundVariable = "Sound";
        const string AtVariable = "At", GoalVariable = "Goal", RunVariable = "Run", BeganVariable = "Began";
        const string MenuRoot = "Tools/AltspaceVR-Kit/Moving parts/";
        const string GraphPath = "Assets/MovingParts/MovingPartGraph.asset";
        const float SecondsPerPosition = 0.8f;
        // the room's state comes within this, and shows as it stands instead of moving there
        const float ArrivalSeconds = 5f;
        // a half turn can go either way round, so it needs a position on the way
        const float WidestTurn = 170f;
        const int ClickLayer = 5;

        [MenuItem(MenuRoot + "Save this pose as the next position")]
        static void SaveSelected()
        {
            foreach (var part in Selected())
            {
                var count = SavePosition(part);
                Debug.Log(count == 1
                    ? $"Moving parts: {part.name} rests as it stands now. Move or turn it to its next position and run this again."
                    : $"Moving parts: saved position {count} of {part.name}. Run Show the next position until it rests again before you save or bake the scene.", part);
            }
        }

        [MenuItem(MenuRoot + "Show the next position")]
        static void ShowSelected()
        {
            foreach (var part in Selected()) ShowNext(part);
        }

        static GameObject[] Selected()
        {
            if (Selection.gameObjects.Length == 0) Debug.LogWarning("Moving parts: nothing is selected. Select the part that moves, such as a door's leaf, not its frame, and run it again.");
            return Selection.gameObjects;
        }

        // the part's local pose becomes one more position; the first call sets the part up
        public static int SavePosition(GameObject part)
        {
            Undo.RegisterFullObjectHierarchyUndo(part, "Save position");
            var variables = GraphHolder.Need<Variables>(part);
            var positions = Saved(variables, PositionsVariable);
            var rotations = Saved(variables, RotationsVariable);
            var turn = part.transform.localRotation;
            if (positions.Count > 0)
            {
                var angle = Quaternion.Angle((Quaternion)rotations[rotations.Count - 1], turn);
                if (angle < 0.1f && Vector3.Distance((Vector3)positions[positions.Count - 1], part.transform.localPosition) < 0.001f)
                    throw new InvalidOperationException($"{part.name} stands where its last position was saved, so there is nothing new to save. Move or turn it first.");
                if (angle > WidestTurn)
                    throw new InvalidOperationException($"{part.name} is turned {angle:0}° from its last position, which could go either way round. Save a position on the way there first.");
            }
            else SetUp(part, variables);
            positions.Add(part.transform.localPosition);
            rotations.Add(turn);
            variables.declarations.Set(PositionsVariable, positions);
            variables.declarations.Set(RotationsVariable, rotations);
            GraphHolder.Changed(variables);
            return positions.Count;
        }

        public static void ShowNext(GameObject part)
        {
            var variables = part.GetComponent<Variables>();
            var positions = variables == null ? new AotList() : Saved(variables, PositionsVariable);
            if (positions.Count == 0) throw new InvalidOperationException($"{part.name} has no saved positions. Run Save this pose as the next position on it first.");
            var rotations = Saved(variables, RotationsVariable);
            float Off(int index) => Vector3.Distance((Vector3)positions[index], part.transform.localPosition) + Quaternion.Angle((Quaternion)rotations[index], part.transform.localRotation);
            var next = (Enumerable.Range(0, positions.Count).OrderBy(Off).First() + 1) % positions.Count;
            Undo.RecordObject(part.transform, "Show position");
            part.transform.SetLocalPositionAndRotation((Vector3)positions[next], (Quaternion)rotations[next]);
        }

        static AotList Saved(Variables variables, string name) =>
            variables.declarations.IsDefined(name) ? (AotList)variables.declarations.Get(name) : new AotList();

        static void SetUp(GameObject part, Variables variables)
        {
            GraphHolder.NeedStableId(part);
            foreach (var piece in part.GetComponentsInChildren<Transform>(true))
            {
                var flags = GameObjectUtility.GetStaticEditorFlags(piece.gameObject);
                // batched or occluding geometry stays drawn where it was built
                GameObjectUtility.SetStaticEditorFlags(piece.gameObject, flags & ~(StaticEditorFlags.BatchingStatic | StaticEditorFlags.OccluderStatic));
            }
            var contents = part.transform.Find(ContentsName);
            if (contents == null && part.transform.parent != null) contents = part.transform.parent.Find(ContentsName);
            // left empty, the part's own id is its key, so a copy of it moves by itself; parts given one key move together
            GraphHolder.SetIfNew(variables, KeyVariable, "");
            GraphHolder.SetIfNew(variables, SecondsVariable, SecondsPerPosition);
            GraphHolder.SetIfNew(variables, ClickableVariable, true);
            GraphHolder.SetIfNew(variables, PressName, Press(part, contents));
            GraphHolder.SetIfNew(variables, ContentsName, contents == null ? null : contents.gameObject);
            GraphHolder.SetIfNew(variables, SoundVariable, part.GetComponent<AudioSource>());
            foreach (var running in new[] { AtVariable, GoalVariable, BeganVariable }) variables.declarations.Set(running, 0f);
            variables.declarations.Set(RunVariable, 0);
            GraphHolder.Attach(GraphPath, Write, part);
        }

        // a click needs a collider on the UI layer, which players walk through, so it is apart from what blocks the way
        static GameObject Press(GameObject part, Transform contents)
        {
            var existing = part.transform.Find(PressName);
            if (existing != null) return existing.gameObject;
            var corners = part.GetComponentsInChildren<MeshFilter>(true)
                .Where(shape => shape.sharedMesh != null && (contents == null || !shape.transform.IsChildOf(contents)))
                .SelectMany(shape => Corners(shape.sharedMesh.bounds).Select(corner => part.transform.InverseTransformPoint(shape.transform.TransformPoint(corner))))
                .ToArray();
            if (corners.Length == 0)
                throw new InvalidOperationException($"{part.name} has no mesh to click on. Select the object that holds the moving shape, or give it a child named {PressName} with a trigger collider on the UI layer.");
            var bounds = new Bounds(corners[0], Vector3.zero);
            foreach (var corner in corners) bounds.Encapsulate(corner);
            var press = new GameObject(PressName) { layer = ClickLayer };
            Undo.RegisterCreatedObjectUndo(press, "Save position");
            press.transform.SetParent(part.transform, false);
            GraphHolder.NeedStableId(press);
            var box = press.AddComponent<BoxCollider>();
            box.isTrigger = true;
            box.center = bounds.center;
            box.size = bounds.size;
            return press;
        }

        static IEnumerable<Vector3> Corners(Bounds bounds)
        {
            for (var index = 0; index < 8; index++)
                yield return bounds.center + Vector3.Scale(bounds.extents, new Vector3((index & 1) * 2 - 1, (index & 2) - 1, (index & 4) / 2 - 1));
        }

        public static FlowGraph Write(string seed)
        {
            var writer = new GraphWriter(seed);
            var key = writer.Get(VariableKind.Object, KeyVariable);
            WriteClick(writer, key);

            var enabled = writer.Add(new OnEnable());
            var began = writer.Set(VariableKind.Object, BeganVariable, writer.Member(typeof(Time), "time"));
            writer.Flow(enabled.trigger, began.assign);
            var state = writer.Add(new GetSpaceStateValue());
            writer.Feed(key, state.path);
            var stands = Goal(writer, state.value);
            GraphKey.Settle(writer, began.assigned, KeyVariable, writer.Join(KeyStart, writer.Member(typeof(BSObjectId), "Id")), stands.assign);
            Stand(writer, stands.assigned);

            var before = writer.Set(VariableKind.Flow, "before", writer.Get(VariableKind.Object, GoalVariable));
            var isKnown = writer.Add(new If());
            writer.Feed(writer.Same(writer.Get(VariableKind.Object, GoalVariable), writer.Get(VariableKind.Flow, "before")), isKnown.condition);
            GraphKey.Hear(writer, key, heard =>
            {
                var goal = Goal(writer, heard);
                writer.Flow(before.assigned, goal.assign);
                writer.Flow(goal.assigned, isKnown.enter);
                return before.assign;
            });
            var since = writer.Add(new ScalarSubtract());
            writer.Feed(writer.Member(typeof(Time), "time"), since.minuend);
            writer.Feed(writer.Get(VariableKind.Object, BeganVariable), since.subtrahend);
            var isSettled = writer.When(isKnown.ifFalse, writer.IsOver(since.difference, ArrivalSeconds));
            Stand(writer, isSettled.ifFalse);
            WriteMove(writer, isSettled.ifTrue);
            return writer.graph;
        }

        static void WriteClick(GraphWriter writer, ValueOutput key)
        {
            var clicked = writer.Add(new OnClick());
            writer.Feed(writer.Get(VariableKind.Object, PressName), clicked.banterPlayerEvents);
            var isClickable = writer.When(clicked.trigger, writer.Get(VariableKind.Object, ClickableVariable));
            var turn = writer.Call(typeof(Mathf), "Repeat", new[] { typeof(float), typeof(float) }, null, writer.Plus(writer.Get(VariableKind.Object, GoalVariable), 1), PositionCount(writer)).result;
            var text = writer.Add(new ToStringInvariant());
            writer.Feed(turn, text.floatInput);
            var ask = writer.Add(new SetSpaceStateValue());
            writer.Feed(key, ask.path);
            writer.Feed(text.stringOutput, ask.value);
            writer.Flow(isClickable.ifTrue, ask.inputTrigger);
        }

        static ValueOutput PositionCount(GraphWriter writer) => writer.Count(writer.Get(VariableKind.Object, PositionsVariable));

        static ValueOutput LastPosition(GraphWriter writer) => writer.Plus(PositionCount(writer), -1);

        // a key nobody has written, or one deleted, reads as no text, which with the zero before it is the first position
        static SetVariable Goal(GraphWriter writer, ValueOutput text) =>
            writer.Set(VariableKind.Object, GoalVariable, writer.Call(typeof(Mathf), "Clamp", new[] { typeof(float), typeof(float), typeof(float) }, null, writer.Parse(writer.Join("0", text)), 0f, LastPosition(writer)).result);

        // at its goal at once, for a player who arrives; a move under way ends
        static void Stand(GraphWriter writer, ControlOutput source)
        {
            var at = writer.Set(VariableKind.Object, AtVariable, writer.Get(VariableKind.Object, GoalVariable));
            writer.Flow(writer.Number(source, RunVariable).assigned, at.assign);
            Pose(writer, at.assigned);
        }

        static void WriteMove(GraphWriter writer, ControlOutput source)
        {
            var at = writer.Get(VariableKind.Object, AtVariable);
            var goal = writer.Get(VariableKind.Object, GoalVariable);
            var mine = writer.Number(source, RunVariable);
            var moving = writer.Add(new While());
            var sound = writer.WhenSet(mine.assigned, writer.Get(VariableKind.Object, SoundVariable));
            var play = writer.Call(typeof(AudioSource), "Play", new Type[0], writer.Get(VariableKind.Object, SoundVariable));
            writer.Flow(sound.ifNotNull, play.enter);
            writer.Flow(play.exit, moving.enter);
            writer.Flow(sound.ifNull, moving.enter);
            writer.Feed(writer.Both(writer.IsLatest(RunVariable), writer.Not(writer.Same(at, goal))), moving.condition);

            var step = writer.Add(new ScalarDivide());
            writer.Feed(writer.Member(typeof(Time), "deltaTime"), step.dividend);
            writer.Feed(writer.Get(VariableKind.Object, SecondsVariable), step.divisor);
            var next = writer.Set(VariableKind.Object, AtVariable, writer.Call(typeof(Mathf), "MoveTowards", new[] { typeof(float), typeof(float), typeof(float) }, null, at, goal, step.quotient).result);
            writer.Flow(moving.body, next.assign);
            var frame = writer.Add(new WaitForNextFrameUnit());
            foreach (var done in Pose(writer, next.assigned)) writer.Flow(done, frame.enter);
        }

        // the pose between the two positions it is at, eased at both; what it holds shows only while it isn't at rest
        static ControlOutput[] Pose(GraphWriter writer, ControlOutput source)
        {
            var at = writer.Get(VariableKind.Object, AtVariable);
            var floats = new[] { typeof(float), typeof(float) };
            var floor = writer.Call(typeof(Mathf), "Floor", new[] { typeof(float) }, null, at).result;
            var below = writer.Set(VariableKind.Flow, "below", writer.Call(typeof(Mathf), "Max", floats, null, 0f,
                writer.Call(typeof(Mathf), "Min", floats, null, floor, writer.Plus(PositionCount(writer), -2)).result).result);
            var above = writer.Set(VariableKind.Flow, "above", writer.Call(typeof(Mathf), "Min", floats, null, writer.Plus(writer.Get(VariableKind.Flow, "below"), 1), LastPosition(writer)).result);
            var past = writer.Add(new ScalarSubtract());
            writer.Feed(at, past.minuend);
            writer.Feed(writer.Get(VariableKind.Flow, "below"), past.subtrahend);
            var share = writer.Set(VariableKind.Flow, "share", writer.Call(typeof(Mathf), "SmoothStep", new[] { typeof(float), typeof(float), typeof(float) }, null, 0f, 1f, past.difference).result);
            writer.Chain(source, new[] { below, above, share });
            ValueOutput Between(Type type, string blend, string list)
            {
                ValueOutput End(string index) => writer.Item(writer.Get(VariableKind.Object, list), writer.Get(VariableKind.Flow, index));
                return writer.Call(type, blend, new[] { type, type, typeof(float) }, null, End("below"), End("above"), writer.Get(VariableKind.Flow, "share")).result;
            }
            var move = writer.Call(typeof(Transform), "SetLocalPositionAndRotation", new[] { typeof(Vector3), typeof(Quaternion) }, null,
                Between(typeof(Vector3), "Lerp", PositionsVariable), Between(typeof(Quaternion), "Slerp", RotationsVariable));
            writer.Flow(share.assigned, move.enter);

            var contents = writer.WhenSet(move.exit, writer.Get(VariableKind.Object, ContentsName));
            var show = writer.Call(typeof(GameObject), "SetActive", new[] { typeof(bool) }, writer.Get(VariableKind.Object, ContentsName), writer.IsOver(at, 0f));
            writer.Flow(contents.ifNotNull, show.enter);
            return new[] { contents.ifNull, show.exit };
        }
    }
}
