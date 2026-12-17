using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using AltspaceVRKit.SceneColliders;
using UnityEditor;
using UnityEngine;
using UnityEngine.SceneManagement;

namespace AltspaceVRKit.SceneChecks
{
    internal static class DrawCallScene
    {
        internal const string MenuRoot = "Tools/AltspaceVR-Kit/Draw calls/";

        internal static Renderer[] Renderers() => Components<Renderer>();

        internal static T[] Components<T>() where T : Component => Enumerable.Range(0, SceneManager.sceneCount)
            .Select(SceneManager.GetSceneAt).Where(scene => scene.isLoaded)
            .SelectMany(scene => scene.GetRootGameObjects())
            .SelectMany(root => root.GetComponentsInChildren<T>(true))
            .Where(component => component != null && !component.GetComponentsInParent<Transform>(true).Any(parent => parent.CompareTag("EditorOnly")))
            .OrderBy(Label, StringComparer.Ordinal).ToArray();

        internal static Mesh MeshOf(Renderer renderer) => renderer is SkinnedMeshRenderer skin
            ? skin.sharedMesh
            : renderer is MeshRenderer && renderer.TryGetComponent(out MeshFilter filter) ? filter.sharedMesh : null;

        internal static IEnumerable<(Renderer renderer, Mesh mesh)> Meshes(IEnumerable<Renderer> renderers, StringBuilder report)
        {
            foreach (var renderer in renderers.Distinct())
            {
                if (renderer == null) { report.AppendLine("Skipped Renderer (destroyed or missing): object no longer exists."); continue; }
                var mesh = MeshOf(renderer);
                if (mesh == null) { report.AppendLine($"Skipped {Label(renderer)}: no supported MeshFilter/shared mesh (renderer type {renderer.GetType().Name})."); continue; }
                yield return (renderer, mesh);
            }
        }

        internal static string Label(Component component) =>
            $"{component.gameObject.scene.path}:{ColliderRoles.PathOf(component.transform)}";

        internal static string AssetLabel(UnityEngine.Object asset)
        {
            var path = AssetDatabase.GetAssetPath(asset);
            return string.IsNullOrEmpty(path) ? $"{asset.name} (generated, instance {asset.GetInstanceID()})" : $"{path} ({asset.name})";
        }

        internal sealed class Findings
        {
            readonly StringBuilder report;
            readonly string rule;
            readonly Dictionary<string, HashSet<(string rule, string id)>> acceptedByScene = new Dictionary<string, HashSet<(string rule, string id)>>();
            int acceptedCount;

            internal Findings(StringBuilder report, string rule)
            {
                this.report = report;
                this.rule = rule;
            }

            internal void Append(Component component, string detail)
            {
                if (component == null) { report.AppendLine("Skipped finding: its component was destroyed during the scan."); return; }
                var sceneGuid = AssetDatabase.AssetPathToGUID(component.gameObject.scene.path);
                var id = GlobalObjectId.GetGlobalObjectIdSlow(component.gameObject).ToString();
                if (!string.IsNullOrEmpty(sceneGuid))
                {
                    if (!acceptedByScene.TryGetValue(sceneGuid, out var accepted))
                        acceptedByScene[sceneGuid] = accepted = AcceptedFindings.Load(sceneGuid);
                    if (accepted.Contains((rule, id)))
                    {
                        acceptedCount++;
                        return;
                    }
                }
                report.AppendLine($"- {Label(component)}: {detail}");
                if (!string.IsNullOrEmpty(sceneGuid)) report.AppendLine($"  Rule: {rule}; accept id: {id}");
            }

            internal void Complete(string subject = "renderer") => report.AppendLine(
                $"Accepted findings: {acceptedCount}. Call this check's Accept({subject}, reason) to record an intentional finding in {AcceptedFindings.FilePath}; scans never write it.");
        }

        internal static void Accept(string rule, Component component, string reason)
        {
            if (component == null || string.IsNullOrWhiteSpace(reason))
                throw new ArgumentException("Accepting a finding needs its component and a reason. Pass the component named in the report and explain why it is intentional.");
            var sceneGuid = AssetDatabase.AssetPathToGUID(component.gameObject.scene.path);
            if (string.IsNullOrEmpty(sceneGuid))
                throw new InvalidOperationException("This component is in an unsaved scene. Save the scene and rerun the report before accepting a finding.");
            AcceptedFindings.Add(rule, sceneGuid, GlobalObjectId.GetGlobalObjectIdSlow(component.gameObject).ToString(), Label(component), reason);
        }

        internal static void Positive(float value, string name)
        {
            if (float.IsNaN(value) || float.IsInfinity(value) || value <= 0)
                throw new ArgumentOutOfRangeException(name, "Use a finite number greater than zero for this measurement.");
        }
    }
}
