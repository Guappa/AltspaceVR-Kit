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
        public const string ProbesVariable = "Probes", ElsewhereVariable = "Elsewhere", WantedVariable = "Wanted";
        const string HolderName = "RoomReflections";
        const float LookSeconds = 0.25f;

        [MenuItem("Tools/AltspaceVR-Kit/Lighting/Make reflections follow the player's room")]
        static void BuildFromMenu()
        {
            var machine = Build();
            Selection.activeGameObject = machine.gameObject;
            Debug.Log($"Room reflections: {machine.name} now follows {ListedProbes(machine).Count} probes. Run this again after adding, moving or removing a probe, and after every bake.");
        }

        public static ScriptMachine Build()
        {
            var probes = InOrder(DrawCallScene.Components<ReflectionProbe>().Where(probe => probe.gameObject.scene == SceneManager.GetActiveScene())).ToList();
            if (probes.Count == 0)
                throw new InvalidOperationException("Room reflections: the scene has no reflection probe to follow. Add one box-projected probe per room, fitted to its walls, bake, and run this again.");
            var empty = probes.Where(probe => probe.texture == null).Select(probe => probe.name).ToList();
            if (empty.Count > 0)
                throw new InvalidOperationException($"Room reflections: {string.Join(", ", empty)} hold no picture yet, most likely as the scene wasn't baked since they were added. Bake the scene, then run this again.");

            var elsewhere = PictureElsewhere(probes);
            RenderSettings.defaultReflectionMode = DefaultReflectionMode.Custom;
            RenderSettings.customReflectionTexture = elsewhere;

            var holder = Existing()?.gameObject;
            if (holder == null)
            {
                holder = new GameObject(HolderName);
                Undo.RegisterCreatedObjectUndo(holder, "Add room reflections");
            }
            var machine = GraphHolder.Attach(GraphPath, Write, holder);
            var variables = GraphHolder.Need<Variables>(holder);
            variables.declarations.Set(ProbesVariable, probes);
            variables.declarations.Set(ElsewhereVariable, elsewhere);
            variables.declarations.Set(WantedVariable, elsewhere);
            GraphHolder.Changed(variables);
            EditorSceneManager.MarkSceneDirty(holder.scene);
            return machine;
        }

        // a picture of the creator's own stays; a probe's is chosen anew, as a bake can number its pictures differently
        static Texture PictureElsewhere(IReadOnlyCollection<ReflectionProbe> probes)
        {
            var current = RenderSettings.defaultReflectionMode == DefaultReflectionMode.Custom ? RenderSettings.customReflectionTexture : null;
            return current != null && probes.All(probe => probe.texture != current) ? current : probes.OrderByDescending(Volume).First().texture;
        }

        public static ScriptMachine Existing() =>
            DrawCallScene.Components<ScriptMachine>().FirstOrDefault(machine => machine.nest.macro != null && AssetDatabase.GetAssetPath(machine.nest.macro) == GraphPath);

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

            var outside = writer.Set(VariableKind.Object, WantedVariable, writer.Get(VariableKind.Object, ElsewhereVariable));
            writer.Flow(wait.exit, outside.assign);
            var each = writer.Add(new ForEach());
            writer.Feed(writer.Get(VariableKind.Object, ProbesVariable), each.collection);
            writer.Flow(outside.assigned, each.enter);

            // a Platform Filter can leave a probe out of one build
            var isThere = writer.WhenSet(each.body, each.currentItem);
            var isOn = writer.When(isThere.ifNotNull, writer.Member(typeof(ReflectionProbe), "isActiveAndEnabled", each.currentItem));
            var head = writer.Add(new GetLocalUserState()).userPosition;
            var holdsPlayer = writer.Call(typeof(Bounds), "Contains", new[] { typeof(Vector3) }, writer.Member(typeof(ReflectionProbe), "bounds", each.currentItem), head).result;
            var isInside = writer.When(isOn.ifTrue, holdsPlayer);
            var room = writer.Set(VariableKind.Object, WantedVariable, writer.Member(typeof(ReflectionProbe), "texture", each.currentItem));
            writer.Flow(isInside.ifTrue, room.assign);

            var wanted = writer.Get(VariableKind.Object, WantedVariable);
            var isShown = writer.When(each.exit, writer.Same(wanted, writer.Member(typeof(RenderSettings), "customReflectionTexture")));
            writer.Flow(isShown.ifFalse, writer.SetMember(typeof(RenderSettings), "customReflectionTexture", null, wanted).assign);
            return writer.graph;
        }
    }
}
