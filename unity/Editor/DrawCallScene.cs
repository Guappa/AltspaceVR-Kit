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

        internal static Renderer[] Renderers() => Enumerable.Range(0, SceneManager.sceneCount)
            .Select(SceneManager.GetSceneAt).Where(scene => scene.isLoaded)
            .SelectMany(scene => scene.GetRootGameObjects())
            .SelectMany(root => root.GetComponentsInChildren<Renderer>(true))
            .Where(renderer => !renderer.GetComponentsInParent<Transform>(true).Any(parent => parent.CompareTag("EditorOnly")))
            .OrderBy(Label, StringComparer.Ordinal).ToArray();

        internal static Mesh MeshOf(Renderer renderer) => renderer is SkinnedMeshRenderer skin
            ? skin.sharedMesh : renderer.GetComponent<MeshFilter>()?.sharedMesh;

        internal static string Label(Renderer renderer) =>
            $"{renderer.gameObject.scene.path}:{ColliderRoles.PathOf(renderer.transform)}";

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

            internal void Append(Renderer renderer, string detail)
            {
                var sceneGuid = AssetDatabase.AssetPathToGUID(renderer.gameObject.scene.path);
                var id = GlobalObjectId.GetGlobalObjectIdSlow(renderer.gameObject).ToString();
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
                report.AppendLine($"- {Label(renderer)}: {detail}");
                if (!string.IsNullOrEmpty(sceneGuid)) report.AppendLine($"  Rule: {rule}; accept id: {id}");
            }

            internal void Complete() => report.AppendLine(
                $"Accepted findings: {acceptedCount}. Call this check's Accept(renderer, reason) to record an intentional finding in {AcceptedFindings.FilePath}; scans never write it.");
        }

        internal static void Accept(string rule, Renderer renderer, string reason)
        {
            if (renderer == null || string.IsNullOrWhiteSpace(reason))
                throw new ArgumentException("Accepting a finding needs its renderer and a reason. Pass the renderer named in the report and explain why it is intentional.");
            var sceneGuid = AssetDatabase.AssetPathToGUID(renderer.gameObject.scene.path);
            if (string.IsNullOrEmpty(sceneGuid))
                throw new InvalidOperationException("This renderer is in an unsaved scene. Save the scene and rerun the report before accepting a finding.");
            AcceptedFindings.Add(rule, sceneGuid, GlobalObjectId.GetGlobalObjectIdSlow(renderer.gameObject).ToString(), Label(renderer), reason);
        }

        internal static void Positive(float value, string name)
        {
            if (float.IsNaN(value) || float.IsInfinity(value) || value <= 0)
                throw new ArgumentOutOfRangeException(name, "Use a finite number greater than zero for this measurement.");
        }
    }
}
