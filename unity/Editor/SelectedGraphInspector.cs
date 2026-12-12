using System;
using System.Collections.Generic;
using System.Text;
using Newtonsoft.Json;
using Unity.VisualScripting;
using UnityEditor;
using UnityEngine;

namespace AltspaceVRKit
{
    public static class SelectedGraphInspector
    {
        const string Menu = "Tools/AltspaceVR-Kit/";
        const string Next = "Script Graph Pages/Next Page";
        const string Previous = "Script Graph Pages/Previous Page";
        const int BodyLimit = 6800;
        static GameObject inspected;
        static int currentPage;

        [MenuItem(Menu + "Inspect Selected Script Graphs")]
        static void InspectSelection() => Show(0);

        [MenuItem(Menu + Next)]
        static void NextPage() => Show(1);

        [MenuItem(Menu + Previous)]
        static void PreviousPage() => Show(-1);

        static void Show(int direction)
        {
            var target = Selection.objects.Length == 1 ? Selection.activeGameObject : null;
            int requested = target != inspected || direction == 0 ? 1 : Math.Max(1, currentPage + direction);
            int index = 0;
            string page = null;
            // Re-read the current selection. Never retain a live graph iterator between menu clicks.
            foreach (var text in ReadPages(target))
            {
                page = text;
                if (++index == requested) break;
            }
            inspected = target;
            currentPage = index;
            Debug.Log(page);
        }

        public static string Describe(GameObject target)
        {
            using (var pages = ReadPages(target).GetEnumerator()) { pages.MoveNext(); return pages.Current; }
        }

        // A single traversal for Editor integrations. Each string is one complete console message.
        public static IEnumerable<string> ReadPages(GameObject target)
        {
            if (EditorApplication.isPlayingOrWillChangePlaymode)
            { yield return "Stop Play Mode before inspecting a script graph."; yield break; }
            if (!target || !target.scene.IsValid() || EditorUtility.IsPersistent(target))
            { yield return "Select one GameObject in the Hierarchy, then inspect again."; yield break; }
            var machines = target.GetComponents<ScriptMachine>();
            if (machines.Length == 0) { yield return "No Script Machine on the selected GameObject."; yield break; }
            bool saved = !string.IsNullOrEmpty(target.scene.path);
            string context = $"Object {Quote(target.name)}, scene {(saved ? Quote(target.scene.path) : "(unsaved)")}; {machines.Length} Script Machine(s). Loaded root graphs only.";
            int page = 1;
            using (var rows = Rows(machines, saved).GetEnumerator())
            {
                bool more = rows.MoveNext();
                while (more)
                {
                    var section = rows.Current.section;
                    var body = new StringBuilder();
                    do
                    {
                        body.AppendLine(rows.Current.line);
                        more = rows.MoveNext();
                    }
                    while (more && section == rows.Current.section && body.Length + rows.Current.line.Length + 2 <= BodyLimit);
                    yield return $"Script graphs | Page {page++} | {section}\n{context}\n{body}" +
                        (more ? "More: " + Next : "End of report.");
                }
            }
        }

        static IEnumerable<(string section, string line)> Rows(ScriptMachine[] machines, bool saved)
        {
            for (int i = 0; i < machines.Length; i++)
            {
                var machine = machines[i];
                var id = saved ? GlobalObjectId.GetGlobalObjectIdSlow(machine).ToString() : "(unsaved)";
                var graph = Loaded(machine, out string source);
                var counts = graph == null ? "Connections: unavailable." :
                    $"Units: {graph.units.Count}; connections: {graph.controlConnections.Count + graph.valueConnections.Count + graph.invalidConnections.Count} " +
                    $"({graph.controlConnections.Count} control, {graph.valueConnections.Count} value, {graph.invalidConnections.Count} invalid).";
                yield return ("Overview", $"Machine {i + 1} ({id}) | {source} | {counts}");
            }
            for (int i = 0; i < machines.Length; i++)
            {
                var graph = Loaded(machines[i], out _);
                if (graph == null) continue;
                string section = $"Machine {i + 1} details";
                foreach (var e in graph.controlConnections) yield return (section, Edge("Control", e));
                foreach (var e in graph.valueConnections) yield return (section, Edge("Value", e));
                foreach (var e in graph.invalidConnections) yield return (section, Edge("Invalid", e));
                foreach (var unit in graph.units)
                {
                    yield return (section, $"Unit {unit.guid} {Short(unit.GetType().FullName)}" + (unit.isDefined ? "" : " (undefined; ports may be incomplete)"));
                    foreach (var port in unit.ports)
                    {
                        var type = port is IUnitValuePort value ? " " + Short(value.type?.FullName) : "";
                        // Repeat the owner so a port is identifiable even at the start of a page.
                        yield return (section, $"  {unit.guid} {Short(port.GetType().Name)} {Quote(port.key)}{type}");
                    }
                }
            }
        }

        static FlowGraph Loaded(ScriptMachine machine, out string source)
        {
            var nest = machine.nest;
            if (nest == null) { source = "No graph assigned."; return null; }
            if (nest.source == GraphSource.Embed) source = "Embedded graph";
            else if (nest.source == GraphSource.Macro)
            {
                if (!nest.macro) { source = "Graph asset not assigned or missing."; return null; }
                source = "Graph asset " + Quote(AssetDatabase.GetAssetPath(nest.macro));
            }
            else { source = "Unrecognized graph source."; return null; }
            return nest.graph;
        }

        static string Edge(string kind, IUnitConnection edge)
        {
            try
            {
                var from = edge.source;
                var to = edge.destination;
                return $"{kind} {from.unit.guid}:{Quote(from.key)} -> {to.unit.guid}:{Quote(to.key)}";
            }
            catch (Exception ex) when (ex is KeyNotFoundException || ex is InvalidOperationException || ex is NullReferenceException)
            {
                return $"{kind} {edge.guid}: endpoint unavailable; connection not resolved.";
            }
        }

        static string Short(string text) => text != null && text.Length > 160 ? text.Substring(0, 160) + " (shortened)" : text;

        static string Quote(string text)
        {
            const int limit = 160;
            return text != null && text.Length > limit
                ? JsonConvert.ToString(text.Substring(0, limit)) + " (shortened)"
                : JsonConvert.ToString(text);
        }
    }
}
