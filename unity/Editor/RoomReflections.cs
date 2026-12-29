using System;
using System.Collections.Generic;
using System.Linq;
using AltspaceVRKit.SceneChecks;
using BS.VisualScripting;
using Unity.VisualScripting;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.SceneManagement;

namespace AltspaceVRKit.Environments
{
    // A shader drawn with Forward+ mirrors the scene's one default picture instead of the nearest probe's, so on each
    // player's own device this graph keeps that picture on the room they stand in. It mirrors the viewer's room, not the item's.
    public static class RoomReflections
    {
        public const string GraphPath = "Assets/Environment/RoomReflections.asset";
        public const string ProbesVariable = "Probes", ElsewhereVariable = "Elsewhere";
        const string WantedVariable = "Wanted", PickedVariable = "PickedElsewhere", RoomVariable = "Room", HasRoomVariable = "HasRoom";
        const string FoundVariable = "Found", FoundImportanceVariable = "FoundImportance";
        const string HolderName = "RoomReflections";
        const float LookSeconds = 0.25f;
        // a doorway lies in no room's box, so the last room holds until the player is this far out of it
        const float LeavesAt = 0.5f;
        const int NoRoom = -1;

        [MenuItem("Tools/AltspaceVR-Kit/Lighting/Make reflections follow the player's room")]
        static void BuildFromMenu()
        {
            var machine = Build();
            Selection.activeGameObject = machine.gameObject;
            Debug.Log($"Room reflections: {machine.name} now follows {ListedProbes(machine).Count} probes. Run this again after adding, moving or removing a probe, and after every bake.");
        }

        public static ScriptMachine Build()
        {
            var scene = SceneManager.GetActiveScene();
            var probes = InOrder(DrawCallScene.Components<ReflectionProbe>().Where(probe => probe.gameObject.scene == scene && CanFollow(probe))).ToList();
            if (probes.Count == 0)
                throw new InvalidOperationException("Room reflections: the scene has no baked or custom reflection probe that is switched on. Add one box-projected probe per room, fitted to its walls, bake, and run this again.");
            var empty = probes.Where(probe => probe.gameObject.activeInHierarchy && probe.texture == null).Select(probe => probe.name).ToList();
            if (empty.Count > 0)
                throw new InvalidOperationException($"Room reflections: {string.Join(", ", empty)} hold no picture yet, most likely as the scene wasn't baked since they were added. Bake the scene, then run this again.");

            probes.RemoveAll(probe => probe.texture == null);
            if (probes.Count == 0)
                throw new InvalidOperationException("Room reflections: every reflection probe is on a switched-off object and holds no picture. Switch one on, bake, and run this again.");

            var holder = Existing(scene)?.gameObject;
            if (holder != null)
            {
                Undo.RecordObject(holder, "Switch on room reflections");
                holder.SetActive(true);
                if (!holder.activeInHierarchy)
                    throw new InvalidOperationException($"Room reflections: {holder.name} sits under a switched-off object, so its graph would never run. Move it to the top of the scene and run this again.");
            }
            var kept = OwnPicture(probes, holder);
            var elsewhere = kept != null ? kept : probes.OrderByDescending(probe => probe.gameObject.activeInHierarchy).ThenByDescending(Volume).First().texture;
            RenderSettings.defaultReflectionMode = DefaultReflectionMode.Custom;
            RenderSettings.customReflectionTexture = elsewhere;

            if (holder == null)
            {
                holder = new GameObject(HolderName);
                Undo.RegisterCreatedObjectUndo(holder, "Add room reflections");
            }
            var machine = GraphHolder.Attach(GraphPath, Write, holder);
            var variables = GraphHolder.Need<Variables>(holder);
            variables.declarations.Set(ProbesVariable, probes);
            variables.declarations.Set(ElsewhereVariable, elsewhere);
            variables.declarations.Set(PickedVariable, kept == null);
            variables.declarations.Set(WantedVariable, elsewhere);
            variables.declarations.Set(RoomVariable, probes[0]);
            variables.declarations.Set(HasRoomVariable, false);
            variables.declarations.Set(FoundVariable, probes[0]);
            variables.declarations.Set(FoundImportanceVariable, NoRoom);
            GraphHolder.Changed(variables);
            EditorSceneManager.MarkSceneDirty(holder.scene);
            return machine;
        }

        // the default the creator chose, or null where there is none: a probe's picture, or one an earlier run picked, is picked anew
        static Texture OwnPicture(IReadOnlyCollection<ReflectionProbe> probes, GameObject holder)
        {
            if (RenderSettings.defaultReflectionMode != DefaultReflectionMode.Custom) return null;
            var current = RenderSettings.customReflectionTexture;
            if (current == null || probes.Any(probe => probe.texture == current)) return null;
            if (holder == null || !holder.TryGetComponent<Variables>(out var variables) || !variables.declarations.IsDefined(PickedVariable)) return current;
            return variables.declarations.Get<bool>(PickedVariable) && variables.declarations.Get<Texture>(ElsewhereVariable) == current ? null : current;
        }

        // Quest never updates a realtime probe
        public static bool CanFollow(ReflectionProbe probe) => probe.enabled && probe.mode != ReflectionProbeMode.Realtime;

        public static ScriptMachine Existing(Scene scene) =>
            DrawCallScene.Components<ScriptMachine>().FirstOrDefault(machine => machine.gameObject.scene == scene && machine.nest.macro != null &&
                                                                               AssetDatabase.GetAssetPath(machine.nest.macro) == GraphPath);

        public static IReadOnlyList<ReflectionProbe> ListedProbes(ScriptMachine machine) =>
            machine.TryGetComponent<Variables>(out var variables) && variables.declarations.IsDefined(ProbesVariable)
                ? variables.declarations.Get<List<ReflectionProbe>>(ProbesVariable)
                : new List<ReflectionProbe>();

        // the room at a point is the last one listed whose box holds it: the most important, and of equals the smallest
        public static IEnumerable<ReflectionProbe> InOrder(IEnumerable<ReflectionProbe> probes) =>
            probes.OrderBy(probe => probe.importance).ThenByDescending(Volume);

        public static ReflectionProbe RoomAt(IEnumerable<ReflectionProbe> probes, Vector3 point) =>
            InOrder(probes).LastOrDefault(probe => probe.bounds.Contains(point));

        static float Volume(ReflectionProbe probe) => probe.size.x * probe.size.y * probe.size.z;

        public static FlowGraph Write(string seed)
        {
            var writer = new GraphWriter(seed);
            var forever = writer.Add(new While());
            writer.Feed(writer.Constant(true), forever.condition);
            writer.Flow(writer.Add(new OnEnable { coroutine = true }).trigger, forever.enter);
            var wait = writer.Add(new WaitForSecondsUnit());
            wait.seconds.SetDefaultValue(LookSeconds);
            writer.Flow(forever.body, wait.enter);

            var head = writer.Add(new GetLocalUserState()).userPosition;
            var none = writer.Set(VariableKind.Object, FoundImportanceVariable, writer.Constant(NoRoom));
            writer.Flow(wait.exit, none.assign);
            var looked = WriteFind(writer, none.assigned, head);
            var show = WriteShow(writer);
            WriteChoose(writer, WriteKeep(writer, looked, head), show);
            return writer.graph;
        }

        // the last listed probe whose box holds the player
        static ControlOutput WriteFind(GraphWriter writer, ControlOutput start, ValueOutput head)
        {
            var each = writer.Add(new ForEach());
            writer.Feed(writer.Get(VariableKind.Object, ProbesVariable), each.collection);
            writer.Flow(start, each.enter);
            // a Platform Filter can leave a probe out of one build
            var isThere = writer.WhenSet(each.body, each.currentItem);
            var isOn = writer.When(isThere.ifNotNull, writer.Member(typeof(ReflectionProbe), "isActiveAndEnabled", each.currentItem));
            var holdsPlayer = writer.Call(typeof(Bounds), "Contains", new[] { typeof(Vector3) }, writer.Member(typeof(ReflectionProbe), "bounds", each.currentItem), head).result;
            writer.Chain(writer.When(isOn.ifTrue, holdsPlayer).ifTrue, new[]
            {
                writer.Set(VariableKind.Object, FoundVariable, each.currentItem),
                writer.Set(VariableKind.Object, FoundImportanceVariable, writer.Member(typeof(ReflectionProbe), "importance", each.currentItem)),
            });
            return each.exit;
        }

        // the ways on when the last room no longer holds; in its doorway nothing more happens
        static ControlOutput[] WriteKeep(GraphWriter writer, ControlOutput start, ValueOutput head)
        {
            var room = writer.Get(VariableKind.Object, RoomVariable);
            var hasRoom = writer.When(start, writer.Get(VariableKind.Object, HasRoomVariable));
            var isThere = writer.WhenSet(hasRoom.ifTrue, room);
            var isOn = writer.When(isThere.ifNotNull, writer.Member(typeof(ReflectionProbe), "isActiveAndEnabled", room));
            var away = writer.Call(typeof(Bounds), "SqrDistance", new[] { typeof(Vector3) }, writer.Member(typeof(ReflectionProbe), "bounds", room), head).result;
            var isNear = writer.When(isOn.ifTrue, writer.IsOver(writer.Constant(LeavesAt * LeavesAt), away));
            var outranks = writer.When(isNear.ifTrue, writer.IsOver(writer.Member(typeof(ReflectionProbe), "importance", room), writer.Get(VariableKind.Object, FoundImportanceVariable)));
            return new[] { hasRoom.ifFalse, isThere.ifNull, isOn.ifFalse, isNear.ifFalse, outranks.ifFalse };
        }

        static void WriteChoose(GraphWriter writer, ControlOutput[] ways, ControlInput show)
        {
            var isInRoom = writer.Add(new If());
            writer.Feed(writer.IsOver(writer.Get(VariableKind.Object, FoundImportanceVariable), (float)NoRoom), isInRoom.condition);
            foreach (var way in ways) writer.Flow(way, isInRoom.enter);
            var found = writer.Get(VariableKind.Object, FoundVariable);
            var inside = writer.Set(VariableKind.Object, WantedVariable, writer.Member(typeof(ReflectionProbe), "texture", found));
            writer.Chain(isInRoom.ifTrue, new[]
            {
                writer.Set(VariableKind.Object, RoomVariable, found),
                writer.Set(VariableKind.Object, HasRoomVariable, writer.Constant(true)),
                inside,
            });
            writer.Flow(inside.assigned, show);
            var outside = writer.Set(VariableKind.Object, WantedVariable, writer.Get(VariableKind.Object, ElsewhereVariable));
            writer.Chain(isInRoom.ifFalse, new[] { writer.Set(VariableKind.Object, HasRoomVariable, writer.Constant(false)), outside });
            writer.Flow(outside.assigned, show);
        }

        static ControlInput WriteShow(GraphWriter writer)
        {
            var wanted = writer.Get(VariableKind.Object, WantedVariable);
            var isShown = writer.Add(new If());
            writer.Feed(writer.Same(wanted, writer.Member(typeof(RenderSettings), "customReflectionTexture")), isShown.condition);
            writer.Flow(isShown.ifFalse, writer.SetMember(typeof(RenderSettings), "customReflectionTexture", null, wanted).assign);
            return isShown.enter;
        }
    }
}
