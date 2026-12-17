using System;
using System.Collections.Generic;
using System.Linq;
using System.Reflection;
using System.Text;
using UnityEditor;
using UnityEngine;
using UnityEngine.Rendering;

namespace AltspaceVRKit.SceneChecks
{
    public static class MaterialBatchingCheck
    {
        const string Rule = "draw-calls-property-block";

        [MenuItem(DrawCallScene.MenuRoot + "Report materials and property blocks")]
        static void ReportFromMenu() => Debug.Log(Report());

        public static string Report() => Report(DrawCallScene.Renderers());

        public static string Report(IEnumerable<Renderer> renderers)
        {
            var supplied = renderers.ToArray();
            var sources = supplied.Where(renderer => renderer != null).Distinct().ToArray();
            var materials = sources.SelectMany(renderer => renderer.sharedMaterials).Where(material => material != null).Distinct().ToArray();
            var groups = materials.GroupBy(material => material.shader).OrderBy(group => group.Key == null ? "" : group.Key.name, StringComparer.Ordinal).ToArray();
            var variants = groups.Sum(group => group.Select(KeywordSet).Distinct().Count());
            var report = new StringBuilder($"Material batching: {materials.Length} materials, {groups.Count(group => group.Key != null)} shaders, {variants} material keyword sets.\n");
            foreach (var missing in supplied.Where(renderer => renderer == null)) report.AppendLine("Skipped Renderer (destroyed or missing): object no longer exists.");
            report.AppendLine("Includes inactive and disabled renderers in open scenes, excluding EditorOnly hierarchies. Keyword sets exclude engine/global keywords, passes and lightmap variants; they are not compiled variant counts.");
            var compatibility = typeof(ShaderUtil).GetMethod("GetSRPBatcherCompatibilityCode", BindingFlags.Static | BindingFlags.NonPublic | BindingFlags.Public,
                null, new[] { typeof(Shader), typeof(int) }, null);
            foreach (var group in groups)
            {
                report.AppendLine($"\nShader: {(group.Key == null ? "missing shader" : DrawCallScene.AssetLabel(group.Key))}; {group.Count()} materials, {group.Select(KeywordSet).Distinct().Count()} keyword sets");
                AppendCompatibility(report, group.Key, compatibility);
                foreach (var material in group.OrderBy(DrawCallScene.AssetLabel, StringComparer.Ordinal))
                    report.AppendLine($"- {DrawCallScene.AssetLabel(material)}; keywords: [{KeywordSet(material)}]");
            }
            AppendIdenticalMaterials(report, materials);
            var blocked = sources.Where(renderer => renderer.HasPropertyBlock()).ToArray();
            report.AppendLine($"\nMaterialPropertyBlock: {blocked.Length} renderers incompatible with SRP batching.");
            var findings = new DrawCallScene.Findings(report, Rule);
            foreach (var renderer in blocked)
                findings.Append(renderer,
                    $"MaterialPropertyBlock set (renderer or material slot); materials: {string.Join(", ", renderer.sharedMaterials.Where(material => material != null).Select(DrawCallScene.AssetLabel))}. Review the override before using a shared material; confirm the draw in Frame Debugger.");
            findings.Complete();
            return report.ToString();
        }

        public static void Accept(Renderer renderer, string reason) => DrawCallScene.Accept(Rule, renderer, reason);

        static string KeywordSet(Material material) => string.Join(" ", material.shaderKeywords.OrderBy(keyword => keyword, StringComparer.Ordinal));

        static void AppendCompatibility(StringBuilder report, Shader shader, MethodInfo compatibility)
        {
            if (shader == null)
            {
                report.AppendLine("Shader compatibility: unavailable because the shader is missing. Assign the intended shader and rerun the report.");
                return;
            }
            if (compatibility == null)
            {
                report.AppendLine("Shader compatibility: unknown. ShaderUtil.GetSRPBatcherCompatibilityCode is missing in this editor; inspect the Shader Inspector and Frame Debugger.");
                return;
            }
            for (int index = 0; index < shader.subshaderCount; index++)
            {
                var code = (int)compatibility.Invoke(null, new object[] { shader, index });
                report.AppendLine($"Shader compatibility: {(code == 0 ? "compatible" : "incompatible")} (code {code}, subshader {index}).");
            }
            report.AppendLine("Uses the editor's compiled shader data; confirm the active subshader and draw in Frame Debugger.");
        }

        static void AppendIdenticalMaterials(StringBuilder report, IEnumerable<Material> materials)
        {
            var signatures = new List<(Material material, MaterialSignature signature)>();
            foreach (var material in materials.OrderBy(DrawCallScene.AssetLabel, StringComparer.Ordinal))
            {
                if (material == null || material.shader == null) { report.AppendLine($"Skipped material {(material == null ? "(destroyed)" : material.name)}: no material or shader."); continue; }
                try { signatures.Add((material, new MaterialSignature(material))); }
                catch (NotSupportedException error) { report.AppendLine($"Skipped {DrawCallScene.AssetLabel(material)}: {error.Message}"); }
            }
            var groups = signatures.GroupBy(entry => entry.signature, entry => entry.material).Where(group => group.Count() > 1).ToArray();
            report.AppendLine($"\nIdentical material groups: {groups.Length}");
            report.AppendLine("Matches shader, keywords, declared property values, texture references/transforms, render queue, instancing/GI flags and pass switches. Review animation, runtime overrides and variant inheritance before sharing.");
            foreach (var group in groups)
            {
                report.AppendLine($"{group.Count()} distinct materials with identical values:");
                foreach (var material in group) report.AppendLine($"- {DrawCallScene.AssetLabel(material)}");
            }
        }

        sealed class MaterialSignature : IEquatable<MaterialSignature>
        {
            readonly List<object> values;

            public MaterialSignature(Material material)
            {
                var shader = material.shader;
                values = new List<object>
                {
                    shader, KeywordSet(material), material.renderQueue, material.enableInstancing,
                    material.doubleSidedGI, material.globalIlluminationFlags,
                };
                for (int index = 0; index < shader.GetPropertyCount(); index++)
                    AppendProperty(material, shader.GetPropertyNameId(index), shader.GetPropertyType(index));
                for (int index = 0; index < material.passCount; index++)
                    values.Add(material.GetShaderPassEnabled(material.GetPassName(index)));
            }

            void AppendProperty(Material material, int property, ShaderPropertyType type)
            {
                switch (type)
                {
                    case ShaderPropertyType.Color: values.Add(material.GetColor(property)); break;
                    case ShaderPropertyType.Vector: values.Add(material.GetVector(property)); break;
                    case ShaderPropertyType.Float:
                    case ShaderPropertyType.Range: values.Add(material.GetFloat(property)); break;
                    case ShaderPropertyType.Int: values.Add(material.GetInteger(property)); break;
                    case ShaderPropertyType.Texture:
                        values.Add(material.GetTexture(property));
                        values.Add(material.GetTextureScale(property));
                        values.Add(material.GetTextureOffset(property));
                        break;
                    default: throw new NotSupportedException($"Material property type {type} is not supported by this audit. Update the kit before comparing materials using it.");
                }
            }

            public bool Equals(MaterialSignature other) => other != null && values.SequenceEqual(other.values);
            public override bool Equals(object other) => other is MaterialSignature signature && Equals(signature);

            public override int GetHashCode()
            {
                var hash = 17;
                foreach (var value in values) hash = unchecked(hash * 31 + (value?.GetHashCode() ?? 0));
                return hash;
            }
        }
    }
}
