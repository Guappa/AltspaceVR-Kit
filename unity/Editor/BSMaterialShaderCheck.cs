using System;
using System.Collections.Generic;
using System.Linq;
using System.Reflection;
using BS;
using UnityEditor;
using UnityEngine;

namespace AltspaceVRKit.SceneChecks
{
    public static class BSMaterialShaderCheck
    {
        [Serializable]
        public sealed class Rules
        {
            public string sdkVersion = "";
            public string docs = "";
            public string[] shipped = Array.Empty<string>();
            public string[] mobileFallback = Array.Empty<string>();
        }

        [MenuItem("Tools/AltspaceVR-Kit/Check BS Material shaders")]
        static void ShowReport() => Debug.Log(Report());

        public static string Report() => Check(DrawCallScene.Components<BSMaterial>(), DrawCallScene.Renderers(), LoadRules()).Text;

        public static Rules LoadRules()
        {
            var asset = AssetDatabase.LoadAssetAtPath<TextAsset>("Packages/com.altspacevr-kit.creator-tools/Editor/BSMaterialShaderRules.json");
            if (asset == null)
                throw new InvalidOperationException("BSMaterialShaderRules.json is missing. Reinstall the kit's Unity package and rerun the BS Material audit.");
            return JsonUtility.FromJson<Rules>(asset.text);
        }

        public static HashSet<string> ShaderNames(Rules rules)
        {
            var mobile = typeof(BSMaterial).Assembly.GetType("BS.MobileShaders");
            var names = mobile?.GetField("Names", BindingFlags.Public | BindingFlags.Static)?.GetValue(null) as IEnumerable<string>;
            return new HashSet<string>(rules.shipped.Concat(names ?? rules.mobileFallback), StringComparer.Ordinal);
        }

        public static SceneCheckReport Check(IEnumerable<BSMaterial> components, IEnumerable<Renderer> renderers, Rules rules)
        {
            var report = new SceneCheckReport("BS Material shaders and page-screen material sharing");
            var names = ShaderNames(rules);
            var screens = new HashSet<Renderer>();
            report.Note($"Shipped shader rules checked against SDK {rules.sdkVersion}; review BSMaterialShaderRules.json when upgrading. {rules.docs}");
            report.Scan(components, (component, label) =>
            {
                using (var serialized = new SerializedObject(component))
                {
                    var shader = serialized.FindProperty("shaderName");
                    var texture = serialized.FindProperty("texture");
                    var part = serialized.FindProperty("part");
                    if (shader == null || texture == null)
                    {
                        report.Skip(label, "BS Material fields are unavailable in this SDK. Update the kit's shader audit for the installed SDK and rerun.");
                        return;
                    }
                    if (!names.Contains(shader.stringValue))
                        report.Fail(label, $"BS Material shader '{shader.stringValue}' is not an SDK built-in name. The app can fall back to another shader; select a shipped shader from {rules.docs}");
                    if (!texture.stringValue.StartsWith("asset_browser_", StringComparison.Ordinal)) return;
                    if (part != null && !string.IsNullOrEmpty(part.stringValue))
                    {
                        report.Skip(label, $"page material targets kit-asset part '{part.stringValue}'. Inspect that part's runtime renderer and material sharing in the app.");
                        return;
                    }
                    var renderer = component.GetComponent<MeshRenderer>();
                    if (renderer == null)
                        report.Skip(label, "page-screen MeshRenderer is missing. Add the screen renderer and rerun the audit.");
                    else screens.Add(renderer);
                }
            });
            CheckSharing(report, screens, renderers);
            return report;
        }

        static void CheckSharing(SceneCheckReport report, HashSet<Renderer> screens, IEnumerable<Renderer> renderers)
        {
            var pageMaterials = new Dictionary<Material, string>();
            report.Scan(screens, (screen, label) =>
            {
                var materials = screen.sharedMaterials.Where(material => material != null).Distinct().ToArray();
                if (materials.Length == 0)
                    report.Skip(label, "page-screen material is missing. Assign its own screen material and rerun the audit.");
                foreach (var material in materials) pageMaterials[material] = label;
            });
            report.Scan(renderers, (renderer, label) =>
            {
                if (screens.Contains(renderer)) return;
                foreach (var material in renderer.sharedMaterials.Distinct())
                    if (material != null && pageMaterials.TryGetValue(material, out var screen))
                        report.Fail(label, $"shares material '{material.name}' with page screen {screen}. The page texture can colour this renderer; give the frame or other non-screen renderer a separate material.");
            });
        }
    }
}
