// Copy into Assets/Editor in a disposable Creator SDK project; see README.md.
using System;
using System.IO;
using System.Linq;
using AltspaceVRKit;
using BS.VisualScripting;
using Unity.VisualScripting;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;

public static class GraphInspectionProbe
{
    const string ScenePath = "Assets/InspectorProbe.unity";
    const string GraphPath = "Assets/InspectorProbe.asset";
    public const string LargeScenePath = "Assets/PagedInspectorProbe.unity";
    static void Require(bool ok, string detail)
    {
        if (!ok) throw new InvalidOperationException(detail);
    }

    static void Guard()
    {
        Require(Application.isBatchMode && File.Exists(Path.Combine(Application.dataPath, "../.kit-inspector-test")),
            "Run in an explicitly marked disposable batch project only.");
    }

    public static void Seed()
    {
        Guard();
        foreach (var path in new[] { ScenePath, GraphPath })
            Require(!File.Exists(path) && !File.Exists(path + ".meta"), "Refusing to overwrite " + path);
        var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
        var root = new GameObject("Inspection target");
        var other = new GameObject("Other asset user");
        var graph = new FlowGraph();
        var start = new Unity.VisualScripting.Start();
        var toast = new AddToastMessage();
        var text = new Literal(typeof(string), "fixture value not for display");
        graph.units.Add(start);
        graph.units.Add(toast);
        graph.units.Add(text);
        graph.controlConnections.Add(new ControlConnection(start.trigger, toast.inputTrigger));
        graph.valueConnections.Add(new ValueConnection(text.output, toast.message));
        graph.variables.Set("object reference", other);
        root.AddComponent<ScriptMachine>().nest.SwitchToEmbed(graph);
        var macro = ScriptableObject.CreateInstance<ScriptGraphAsset>();
        macro.graph = new FlowGraph();
        macro.graph.units.Add(new Unity.VisualScripting.Start());
        AssetDatabase.CreateAsset(macro, GraphPath);
        root.AddComponent<ScriptMachine>().nest.SwitchToMacro(macro);
        other.AddComponent<ScriptMachine>().nest.SwitchToMacro(macro);
        new GameObject("Unassigned").AddComponent<ScriptMachine>().nest.SwitchToMacro(null);
        new GameObject("No machine");
        Require(EditorSceneManager.SaveScene(scene, ScenePath), "Could not save fixture.");
    }

    public static void Check()
    {
        Guard();
        var scene = EditorSceneManager.OpenScene(ScenePath);
        var root = scene.GetRootGameObjects().Single(o => o.name == "Inspection target");
        var machines = root.GetComponents<ScriptMachine>();
        var macro = machines[1].nest.macro;
        var embedded = machines[0].nest.graph;
        var start = embedded.units.OfType<Unity.VisualScripting.Start>().Single();
        var toast = embedded.units.OfType<AddToastMessage>().Single();
        var text = embedded.units.OfType<Literal>().Single();
        var other = scene.GetRootGameObjects().Single(o => o.name == "Other asset user");
        Require(!scene.isDirty && !EditorUtility.IsDirty(macro), "Fixture must start clean.");
        var overview = SelectedGraphInspector.Describe(root);
        var report = string.Join("\n", SelectedGraphInspector.ReadPages(root));
        Require(overview.Contains("Machine 2 (") && !overview.Contains("\nUnit "), "Expected machine overview before details.");
        foreach (var fragment in new[] {
            "2 Script Machine(s)", "Machine 1", "Machine 2", "Embedded graph", "Graph asset \"" + GraphPath + "\"",
            $"Unit {toast.guid} {toast.GetType().FullName}", "ValueInput \"Message\" System.String",
            $"Control {start.guid}:\"{start.trigger.key}\" -> {toast.guid}:\"\"",
            $"Value {text.guid}:\"{text.output.key}\" -> {toast.guid}:\"Message\"",
            $"Unit {macro.graph.units.Single().guid}"
        }) Require(report.Contains(fragment), "Missing report entry: " + fragment);
        Require(report == string.Join("\n", SelectedGraphInspector.ReadPages(root)), "Repeated reads differ.");
        Require(!report.Contains("fixture value not for display"), "Literal value exposed.");
        Require((GameObject)embedded.variables.Get("object reference") == other &&
            macro == other.GetComponent<ScriptMachine>().nest.macro, "Reference changed.");
        Require(SelectedGraphInspector.Describe(null).Contains("Select one"), "Missing selection guidance.");
        Require(SelectedGraphInspector.Describe(GameObject.Find("No machine")).Contains("No Script Machine"), "Empty selection misreported.");
        Require(SelectedGraphInspector.Describe(GameObject.Find("Unassigned")).Contains("not assigned or missing"), "Missing graph misreported.");
        Require(!scene.isDirty && !EditorUtility.IsDirty(macro) && !machines.Any(m => EditorUtility.IsDirty(m)), "Inspection dirtied the fixture.");
        Debug.Log("KIT_INSPECTOR_CHECK_PASSED\n" + report);
    }

    public static void SeedLarge()
    {
        Guard();
        Require(!File.Exists(LargeScenePath) && !File.Exists(LargeScenePath + ".meta"), "Refusing to overwrite large fixture.");
        var scene = EditorSceneManager.OpenScene(ScenePath);
        var machine = scene.GetRootGameObjects().Single(o => o.name == "Inspection target").GetComponents<ScriptMachine>()[0];
        for (int i = 0; i < 200; i++) machine.nest.graph.units.Add(new Unity.VisualScripting.Start());
        EditorUtility.SetDirty(machine);
        Require(EditorSceneManager.SaveScene(scene, LargeScenePath, true), "Could not save disposable scene copy.");
    }

    public static void CheckLarge()
    {
        Guard();
        var scene = EditorSceneManager.OpenScene(LargeScenePath);
        var root = scene.GetRootGameObjects().Single(o => o.name == "Inspection target");
        var machines = root.GetComponents<ScriptMachine>();
        var originals = machines.Select(m => m.nest.graph.Serialize()).ToArray();
        var pages = SelectedGraphInspector.ReadPages(root).ToArray();
        Require(pages.Length >= 4 && pages[0].Contains("Units: 203; connections: 2 (1 control, 1 value, 0 invalid).") &&
            pages[0].Contains("Units: 1; connections: 0 (0 control, 0 value, 0 invalid).") &&
            pages[0].Contains("Machine 1 (") && pages[0].Contains("Machine 2 (") && !pages[0].Contains("\nUnit "), "Incomplete overview.");
        var lines = string.Join("\n", pages.Skip(1)).Split('\n').Select(l => l.Trim()).ToArray();
        foreach (var machine in machines)
        {
            foreach (var unit in machine.nest.graph.units)
            {
                Require(lines.Count(l => l.StartsWith("Unit " + unit.guid + " ")) == 1, "Missing or duplicate unit: " + unit.guid);
                foreach (var port in unit.ports)
                    Require(lines.Count(l => l.StartsWith(unit.guid + " " + port.GetType().Name + " \"" + port.key + "\"")) == 1, "Missing or duplicate port.");
            }
        }
        Require(lines.Count(l => l.StartsWith("Control ")) == 1 && lines.Count(l => l.StartsWith("Value ")) == 1, "Missing or duplicate edges.");
        Require(pages.Last().Contains("| Machine 2 details") && pages.Last().EndsWith("End of report."), "Final machine unreachable.");
        for (int i = 0; i < pages.Length; i++)
            Require(pages[i].StartsWith($"Script graphs | Page {i + 1} | ") && pages[i].Length <= 10000, "Page number or size invalid.");
        for (int i = 0; i < machines.Length; i++)
        {
            var actual = machines[i].nest.graph.Serialize();
            Require(actual.json == originals[i].json && (actual.objectReferences ?? Array.Empty<UnityEngine.Object>())
                .SequenceEqual(originals[i].objectReferences ?? Array.Empty<UnityEngine.Object>()), "Loaded graph changed while paging.");
        }
        Require(!scene.isDirty && !EditorUtility.IsDirty(machines[1].nest.macro), "Reading large graph dirtied fixture.");
        Debug.Log("KIT_LARGE_PAGES_PASSED " + pages.Length);
    }

    public static void CheckManyMachines()
    {
        Guard();
        EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
        var target = new GameObject("Overview overflow");
        var asset = AssetDatabase.LoadAssetAtPath<ScriptGraphAsset>(GraphPath);
        Require(asset != null, "Seed the shared fixture first.");
        const int count = 100;
        for (int i = 0; i < count; i++) target.AddComponent<ScriptMachine>().nest.SwitchToMacro(asset);
        var pages = SelectedGraphInspector.ReadPages(target).ToArray();
        var overviews = pages.TakeWhile(p => p.Split('\n')[0].EndsWith("| Overview")).ToArray();
        Require(overviews.Length > 1, "Expected more than one overview page.");
        var rows = string.Join("\n", overviews).Split('\n').Where(l => l.StartsWith("Machine ")).ToArray();
        Require(rows.Length == count, "Overview lost or repeated a machine.");
        for (int i = 0; i < count; i++)
            Require(rows[i].StartsWith($"Machine {i + 1} (") && rows[i].Contains("connections: 0 ("),
                "Missing machine count or incorrect overview order.");
        Require(pages.Skip(overviews.Length).All(p => !p.Split('\n')[0].EndsWith("| Overview")) &&
            pages.Last().Contains("| Machine 100 details"), "Overview interleaved with details or final machine omitted.");
        var other = new GameObject("Other selected object");
        other.AddComponent<ScriptMachine>().nest.SwitchToMacro(asset);
        string observed = null;
        Application.LogCallback capture = (message, stack, type) =>
        {
            if (message.StartsWith("Script graphs |") || message.StartsWith("Select one GameObject")) observed = message;
        };
        void Click(string item, string expected)
        {
            observed = null;
            Require(EditorApplication.ExecuteMenuItem("Tools/AltspaceVR-Kit/" + item) &&
                observed != null && observed.Contains(expected), "Wrong menu result for " + item);
        }
        Application.logMessageReceived += capture;
        try
        {
            Selection.activeGameObject = target;
            Click("Inspect Selected Script Graphs", "Page 1 | Overview");
            Click("Script Graph Pages/Previous Page", "Page 1 | Overview");
            Click("Script Graph Pages/Next Page", "Page 2 | Overview");
            Selection.activeGameObject = other;
            Click("Script Graph Pages/Next Page", "Page 1 | Overview");
            Require(observed.Contains("Object \"Other selected object\""), "Navigation retained the previous selection.");
            Selection.objects = new UnityEngine.Object[] { target, other };
            Click("Script Graph Pages/Next Page", "Select one GameObject");
        }
        finally { Application.logMessageReceived -= capture; }
        Debug.Log("KIT_WIDE_OVERVIEW_PASSED " + overviews.Length);
    }

    public static void CheckDenseConnections()
    {
        Guard();
        EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
        var target = new GameObject("Dense connections");
        var graph = new FlowGraph();
        var expected = new System.Collections.Generic.HashSet<string>();
        for (int i = 0; i < 150; i++)
        {
            var start = new Unity.VisualScripting.Start();
            var toast = new AddToastMessage();
            var literal = new Literal(typeof(string), "fixture");
            graph.units.Add(start);
            graph.units.Add(toast);
            graph.units.Add(literal);
            graph.controlConnections.Add(new ControlConnection(start.trigger, toast.inputTrigger));
            graph.valueConnections.Add(new ValueConnection(literal.output, toast.message));
            expected.Add($"Control {start.guid}:\"{start.trigger.key}\" -> {toast.guid}:\"{toast.inputTrigger.key}\"");
            expected.Add($"Value {literal.guid}:\"{literal.output.key}\" -> {toast.guid}:\"{toast.message.key}\"");
        }
        target.AddComponent<ScriptMachine>().nest.SwitchToEmbed(graph);
        var pages = SelectedGraphInspector.ReadPages(target).ToArray();
        Require(pages[0].Contains("connections: 300 (150 control, 150 value, 0 invalid)"), "Incorrect dense overview.");
        var edges = pages.Skip(1).SelectMany(p => p.Split('\n')).Select(l => l.TrimEnd('\r'))
            .Where(l => l.StartsWith("Control ") || l.StartsWith("Value ")).ToArray();
        Require(pages.Count(p => p.Contains("\nControl ")) > 1 && pages.Count(p => p.Contains("\nValue ")) > 1,
            "The dense fixture did not cross a page boundary inside both connection lists.");
        Require(edges.Length == 300 && expected.Count == 300 && expected.SetEquals(edges), "Missing, duplicate or wrong connection endpoints.");
        Debug.Log("KIT_DENSE_CONNECTIONS_PASSED " + edges.Length);
    }
}
