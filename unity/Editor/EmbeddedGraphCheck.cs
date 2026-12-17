using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Security.Cryptography;
using System.Text;
using Unity.VisualScripting;
using UnityEditor;
using UnityEngine;

namespace AltspaceVRKit.SceneChecks
{
    public static class EmbeddedGraphCheck
    {
        const string Rule = "reuse-embedded-graph";
        const string RuleLink = "the kit's rules/WORLD.md, Rules";

        [MenuItem(DrawCallScene.MenuRoot + "Report duplicate embedded graphs")]
        static void ReportFromMenu() => Debug.Log(Report());

        public static string Report() => Report(DrawCallScene.Components<MonoBehaviour>());

        public static string Report(IEnumerable<Component> machines)
        {
            var report = new StringBuilder("Embedded graphs: SHA-256 of exact Visual Scripting JSON plus ordered object-reference identities (GlobalObjectId for saved objects, instance ID for unsaved objects). Read-only.\n");
            report.AppendLine("Graph IDs, layout and element order are retained: this finds serialized copies, not all behaviourally equivalent graphs. Unsaved reference identities last only for this editor session; different referenced objects do not match.");
            var copies = new List<(Component machine, string hash)>();
            int embeddedCount = 0, assetCount = 0, missingCount = 0;
            foreach (var machine in machines.Distinct().OrderBy(machine => machine == null ? "" : DrawCallScene.Label(machine), StringComparer.Ordinal))
            {
                if (!IsMachine(machine))
                { report.AppendLine($"Skipped {(machine == null ? "machine (destroyed or missing)" : DrawCallScene.Label(machine))}: not a supported ScriptMachine or StateMachine."); continue; }
                var nest = ((IGraphNester)machine).nest;
                if (nest.source == GraphSource.Macro)
                {
                    if (nest.macro is UnityEngine.Object asset && asset != null) assetCount++;
                    else missingCount++;
                    continue;
                }
                if (nest.embed == null)
                {
                    missingCount++;
                    continue;
                }
                embeddedCount++;
                copies.Add((machine, Fingerprint(nest.embed)));
            }
            var duplicates = copies.GroupBy(copy => copy.hash).Where(group => group.Count() > 1).ToArray();
            var findings = new DrawCallScene.Findings(report, Rule);
            foreach (var group in duplicates)
            {
                var assetType = group.First().machine is ScriptMachine ? "ScriptGraphAsset" : "StateGraphAsset";
                report.AppendLine($"\nDuplicate embedded graph group: {group.Count()} machines. Share one {assetType}, set per copy by variables. Rule: Repeated things share one system ({RuleLink}).");
                foreach (var copy in group) findings.Append(copy.machine, copy.machine.GetType().Name);
            }
            report.AppendLine($"\nDuplicate embedded graph groups: {duplicates.Length}; embedded machines: {embeddedCount}; graph-asset machines: {assetCount}; missing graphs: {missingCount}.");
            findings.Complete("machine");
            return report.ToString();
        }

        public static void Accept(Component machine, string reason)
        {
            if (!IsMachine(machine))
                throw new ArgumentException("Accepting an embedded-graph finding needs a ScriptMachine or StateMachine. Pass the machine named in the report.", nameof(machine));
            DrawCallScene.Accept(Rule, machine, reason);
        }

        static bool IsMachine(Component component) => component != null && (component is ScriptMachine || component is StateMachine);

        static string Fingerprint(IGraph graph)
        {
            var data = graph.Serialize();
            using var hash = SHA256.Create();
            using var stream = new CryptoStream(Stream.Null, hash, CryptoStreamMode.Write);
            using var writer = new BinaryWriter(stream);
            writer.Write(graph.GetType().FullName);
            writer.Write(data.json);
            writer.Write(data.objectReferences.Length);
            foreach (var reference in data.objectReferences) writer.Write(ReferenceIdentity(reference));
            writer.Flush();
            stream.FlushFinalBlock();
            return BitConverter.ToString(hash.Hash).Replace("-", "");
        }

        static string ReferenceIdentity(UnityEngine.Object reference)
        {
            if (reference == null) return "null";
            var id = GlobalObjectId.GetGlobalObjectIdSlow(reference);
            return id.assetGUID.Empty() ? $"instance:{reference.GetInstanceID()}" : id.ToString();
        }
    }
}
