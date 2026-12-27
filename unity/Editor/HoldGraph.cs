using System;
using System.IO;
using BS.VisualScripting;
using Unity.VisualScripting;
using UnityEditor;
using UnityEditor.Animations;
using UnityEngine;

namespace AltspaceVRKit.Holding
{
    // Builds the one graph that times every "hold to do it" in a world, and the Animator that fills its bar. The page offers
    // an action by its length in seconds; the graph starts on the hand's grab, stops when it opens and tells the page when
    // the time is full. It runs nothing between those events.
    public static class HoldGraph
    {
        // the words src/features/holdActions.ts shares; a test holds both sides to them
        public const string OfferMessage = "offer";
        public const string TapMessage = "tap";
        public const string PressMessage = "press";
        public const string LetGoMessage = "letgo";
        public const string BegunMessage = "begun";
        public const string EndedMessage = "ended";
        public const string HeldMessage = "held";

        // the child the Animator stretches along its own X from 0 to 1, so one Animator Controller fits every bar
        public const string FillName = "Fill";
        const string SecondsVariable = "Seconds", WorkingVariable = "Working", AttemptVariable = "Attempt", HandVariable = "Hand", TapVariable = "Tap", BarVariable = "Bar";
        const string EmptyState = "Empty", FillState = "Filling";
        // ButtonType.GRAB_ACTION, the hand's grab from any device
        const int GrabAction = 5;
        // a keyboard's grab comes through the page, which names no hand
        const int NoHand = -1;

        public sealed class Settings
        {
            // the start of every Return ID the page sends, the same as the page's graph option
            public string graphName = "hold";
            public string folder = "Assets/Hold";
        }

        [MenuItem("Tools/AltspaceVR-Kit/Build hold graph on selection")]
        static void BuildOnSelection()
        {
            var holder = Selection.activeGameObject;
            if (holder == null)
            {
                Debug.LogWarning($"Hold graph: nothing is selected. Select the bar's top object, which stays active and has a child named {FillName}, and run it again.");
                return;
            }
            Build(new Settings(), holder);
            Debug.Log($"Hold graph: built on {holder.name}. Pass this object to the page as wireHoldActions' holder.");
        }

        public static ScriptMachine Build(Settings settings, GameObject holder)
        {
            if (string.IsNullOrEmpty(settings.graphName) || settings.graphName.Contains(":"))
                throw new ArgumentException($"Graph name \"{settings.graphName}\" can't start a Return ID. Give a plain name without a colon, the same as the page's graph option.");
            var fill = holder.transform.Find(FillName);
            if (fill == null)
                throw new ArgumentException($"{holder.name} has no child named {FillName}, so there is nothing to show the time with. Add an empty one at the end the bar grows from, with the bar's shape as its child.");
            if (fill.localScale != Vector3.one)
                throw new ArgumentException($"{holder.name}'s {FillName} has a scale of its own, which the bar's animation would overwrite. Set it to 1, 1, 1 and size the shape under it instead.");
            Directory.CreateDirectory(settings.folder);
            var graphPath = $"{settings.folder}/HoldGraph.asset";
            var asset = AssetDatabase.LoadAssetAtPath<ScriptGraphAsset>(graphPath);
            if (asset == null)
            {
                asset = ScriptableObject.CreateInstance<ScriptGraphAsset>();
                AssetDatabase.CreateAsset(asset, graphPath);
            }
            asset.graph = Write(settings.graphName, graphPath);
            EditorUtility.SetDirty(asset);
            var bar = holder.GetComponent<Animator>();
            if (bar == null) bar = holder.AddComponent<Animator>();
            bar.runtimeAnimatorController = Controller($"{settings.folder}/HoldBar.controller");
            foreach (var existing in holder.GetComponents<ScriptMachine>())
                if (existing.nest.macro == asset) UnityEngine.Object.DestroyImmediate(existing);
            var machine = holder.AddComponent<ScriptMachine>();
            machine.nest.source = GraphSource.Macro;
            machine.nest.macro = asset;
            var variables = holder.GetComponent<Variables>();
            if (variables == null) variables = holder.AddComponent<Variables>();
            variables.declarations.Set(SecondsVariable, 0f);
            variables.declarations.Set(WorkingVariable, false);
            variables.declarations.Set(AttemptVariable, 0);
            variables.declarations.Set(HandVariable, NoHand);
            variables.declarations.Set(TapVariable, false);
            variables.declarations.Set(BarVariable, bar);
            EditorUtility.SetDirty(holder);
            return machine;
        }

        // the clip lasts one second, so playing it at 1 / seconds fills the bar in exactly the action's time
        static AnimatorController Controller(string path)
        {
            // other bars and scenes point at the one that is there
            var controller = AssetDatabase.LoadAssetAtPath<AnimatorController>(path);
            if (controller != null) return controller;
            controller = AnimatorController.CreateAnimatorControllerAtPath(path);
            var states = controller.layers[0].stateMachine;
            AnimatorState State(string name, float to)
            {
                var clip = new AnimationClip { name = name, frameRate = 60 };
                clip.SetCurve(FillName, typeof(Transform), "localScale.x", AnimationCurve.Linear(0f, 0f, 1f, to));
                clip.SetCurve(FillName, typeof(Transform), "localScale.y", AnimationCurve.Constant(0f, 1f, 1f));
                clip.SetCurve(FillName, typeof(Transform), "localScale.z", AnimationCurve.Constant(0f, 1f, 1f));
                AssetDatabase.AddObjectToAsset(clip, controller);
                var state = states.AddState(name);
                state.motion = clip;
                return state;
            }
            states.defaultState = State(EmptyState, 0f);
            State(FillState, 1f);
            EditorUtility.SetDirty(controller);
            return controller;
        }

        public static FlowGraph Write(string graphName, string seed)
        {
            var writer = new GraphWriter(seed);

            var offered = Heard(writer, graphName, OfferMessage);
            var seconds = writer.Set(VariableKind.Object, SecondsVariable, writer.Parse(Plain(writer, offered)));
            // an offer that changes under a hold ends that hold, so no time carries over to another action
            Stop(writer, offered.trigger, then: seconds.assign);

            var tap = Heard(writer, graphName, TapMessage);
            var isTap = writer.Same(writer.Call(typeof(string), "Compare", new[] { typeof(string), typeof(string), typeof(bool) }, null, Plain(writer, tap), "true", true).result, 0f);
            writer.Flow(tap.trigger, writer.Set(VariableKind.Object, TapVariable, isTap).assign);

            var pressed = writer.Add(new OnControllerButtonPressed { coroutine = true });
            WritePress(writer, writer.When(pressed.trigger, writer.Same(pressed.buttonType, (float)GrabAction)).ifTrue, pressed.handSide);
            var keyed = Heard(writer, graphName, PressMessage, waits: true);
            WritePress(writer, keyed.trigger, writer.Constant(NoHand));

            var released = writer.Add(new OnControllerButtonReleased());
            var isGrab = writer.When(released.trigger, writer.Same(released.buttonType, (float)GrabAction));
            var isTapped = writer.When(isGrab.ifTrue, writer.Get(VariableKind.Object, TapVariable));
            var isSameHand = writer.When(isTapped.ifFalse, writer.Same(released.handSide, writer.Get(VariableKind.Object, HandVariable)));
            Stop(writer, isSameHand.ifTrue);
            Stop(writer, Heard(writer, graphName, LetGoMessage).trigger);
            return writer.graph;
        }

        static OnJsReturnValue Heard(GraphWriter writer, string graphName, string message, bool waits = false)
        {
            var heard = writer.Add(new OnJsReturnValue { coroutine = waits });
            heard.id.SetDefaultValue($"{graphName}:{message}");
            return heard;
        }

        static ValueOutput Plain(GraphWriter writer, OnJsReturnValue heard) =>
            writer.Call(typeof(string), "Replace", new[] { typeof(string), typeof(string) }, heard.result, "\"", "").result;

        static void WritePress(GraphWriter writer, ControlOutput start, ValueOutput hand)
        {
            var isWorking = writer.When(start, writer.Get(VariableKind.Object, WorkingVariable));
            // the grab and the key of one press both arrive, so only the hand's own second press stops a tapped hold
            var isTapped = writer.When(isWorking.ifTrue, writer.Get(VariableKind.Object, TapVariable));
            Stop(writer, writer.When(isTapped.ifTrue, writer.Same(hand, writer.Get(VariableKind.Object, HandVariable))).ifTrue);

            var length = writer.Get(VariableKind.Object, SecondsVariable);
            var some = writer.Add(new Greater());
            writer.Feed(length, some.a);
            some.b.SetDefaultValue(0f);
            var isOffered = writer.When(isWorking.ifFalse, some.comparison);
            var attempt = writer.Set(VariableKind.Object, AttemptVariable, writer.Plus(writer.Get(VariableKind.Object, AttemptVariable), 1));
            var mine = writer.Set(VariableKind.Flow, "mine", attempt.output);
            writer.Chain(isOffered.ifTrue, new[]
            {
                writer.Set(VariableKind.Object, WorkingVariable, writer.Constant(true)),
                writer.Set(VariableKind.Object, HandVariable, hand),
                attempt,
                mine,
            });
            var pace = writer.Add(new ScalarDivide());
            pace.dividend.SetDefaultValue(1f);
            writer.Feed(length, pace.divisor);
            var bar = writer.Get(VariableKind.Object, BarVariable);
            var speed = writer.SetMember(typeof(Animator), "speed", bar, pace.quotient);
            var fill = Play(writer, FillState);
            writer.Flow(mine.assigned, speed.assign);
            writer.Flow(speed.assigned, fill.enter);
            var begun = Tell(writer, BegunMessage);
            writer.Flow(fill.exit, begun.inputTrigger);
            var wait = writer.Add(new WaitForSecondsUnit());
            writer.Feed(length, wait.seconds);
            writer.Flow(begun.outputTrigger, wait.enter);

            var isStillMine = writer.When(wait.exit, writer.Same(writer.Get(VariableKind.Object, AttemptVariable), writer.Get(VariableKind.Flow, "mine")));
            var spent = writer.Set(VariableKind.Object, SecondsVariable, writer.Constant(0f));
            var done = writer.Set(VariableKind.Object, WorkingVariable, writer.Constant(false));
            writer.Chain(isStillMine.ifTrue, new[] { done, spent });
            var empty = Play(writer, EmptyState);
            writer.Flow(spent.assigned, empty.enter);
            writer.Flow(empty.exit, Tell(writer, HeldMessage).inputTrigger);
        }

        // ends a hold under way, then goes on to `then` whether or not there was one
        static void Stop(GraphWriter writer, ControlOutput start, ControlInput then = null)
        {
            var isWorking = writer.When(start, writer.Get(VariableKind.Object, WorkingVariable));
            var idle = writer.Set(VariableKind.Object, WorkingVariable, writer.Constant(false));
            var next = writer.Set(VariableKind.Object, AttemptVariable, writer.Plus(writer.Get(VariableKind.Object, AttemptVariable), 1));
            writer.Chain(isWorking.ifTrue, new[] { idle, next });
            var empty = Play(writer, EmptyState);
            writer.Flow(next.assigned, empty.enter);
            var ended = Tell(writer, EndedMessage);
            writer.Flow(empty.exit, ended.inputTrigger);
            if (then == null) return;
            writer.Flow(isWorking.ifFalse, then);
            writer.Flow(ended.outputTrigger, then);
        }

        static InvokeMember Play(GraphWriter writer, string state) =>
            writer.Call(typeof(Animator), "Play", new[] { typeof(string), typeof(int), typeof(float) }, writer.Get(VariableKind.Object, BarVariable), state, 0, 0f);

        static SendPageMessage Tell(GraphWriter writer, string message)
        {
            var tell = writer.Add(new SendPageMessage());
            tell.message.SetDefaultValue(message);
            return tell;
        }
    }
}
