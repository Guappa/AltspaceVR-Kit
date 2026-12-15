using System.Collections.Generic;
using UnityEditor;
using UnityEngine;
using UnityEngine.Rendering;

namespace AltspaceVRKit.Environments
{
    // Coat Lit's keywords follow its values as BS/Mobile's do (a map set, emission not black), so a material keeps its
    // look moving between Coat Lit and BS/Mobile/PBR, and an unused map costs nothing
    public sealed class CoatLitShaderGUI : ShaderGUI
    {
        const string UrpLitShaderName = "Universal Render Pipeline/Lit";

        public override void OnGUI(MaterialEditor materialEditor, MaterialProperty[] properties)
        {
            base.OnGUI(materialEditor, properties);
            if (IsEmissive((Material)materialEditor.target)) materialEditor.LightmapEmissionProperty();
        }

        public override void ValidateMaterial(Material material) => SetKeywordsAndQueue(material);

        public override void AssignNewShaderToMaterial(Material material, Shader oldShader, Shader newShader)
        {
            var wasCutout = material.HasFloat("_RenderMode") &&
                            Mathf.RoundToInt(material.GetFloat("_RenderMode")) == (int)BS.MobileShaders.RenderMode.Cutout;
            var unreadMaps = oldShader != null && oldShader.name == UrpLitShaderName ? UrpLitMapsCoatLitCantRead(material) : null;
            base.AssignNewShaderToMaterial(material, oldShader, newShader);
            if (wasCutout) material.SetFloat("_AlphaClip", 1f);
            SetKeywordsAndQueue(material);
            if (unreadMaps != null)
                Debug.LogWarning($"Coat Lit: {material.name} came from URP Lit with {string.Join("; ", unreadMaps)}. " +
                                 "Coat Lit kept Metallic, Smoothness and Occlusion Strength but reads one Mask Map " +
                                 "(linear, R metallic, G occlusion, A smoothness) instead, so until one is packed from these " +
                                 "the surface shows the sliders alone. Pack it, set it as Mask Map, and set Metallic to 1 where " +
                                 "URP took metallic from a map: the switch-the-world-look skill, Moving URP Lit materials to Coat Lit.",
                                 material);
        }

        static List<string> UrpLitMapsCoatLitCantRead(Material material)
        {
            var unread = new List<string>();
            if (Mathf.RoundToInt(material.GetFloat("_WorkflowMode")) == 0)
                unread.Add("the specular workflow, which Coat Lit lacks (set Metallic and Smoothness by eye)");
            else if (material.GetTexture("_MetallicGlossMap") is { } metallicMap)
                unread.Add($"Metallic Map {Describe(metallicMap)} (to mask R, and A for smoothness)");
            if (material.GetTexture("_OcclusionMap") is { } occlusionMap)
                unread.Add($"Occlusion Map {Describe(occlusionMap)} (G to mask G)");
            if (Mathf.RoundToInt(material.GetFloat("_SmoothnessTextureChannel")) == 1 && material.GetTexture("_BaseMap") is { } baseMap)
                unread.Add($"smoothness in Base Map {Describe(baseMap)} alpha (to mask A)");
            return unread.Count > 0 ? unread : null;
        }

        static string Describe(Texture texture) =>
            AssetDatabase.GetAssetPath(texture) is { Length: > 0 } path ? path : texture.name;

        static bool IsEmissive(Material material) => material.GetColor("_EmissionColor").maxColorComponent > 0f;

        static void SetKeywordsAndQueue(Material material)
        {
            var clipped = material.GetFloat("_AlphaClip") >= 0.5f;
            var emissive = IsEmissive(material);
            SetKeyword(material, "_ALPHATEST_ON", clipped);
            SetKeyword(material, "_MASKMAP", material.GetTexture("_MaskMap") != null);
            SetKeyword(material, "_NORMALMAP", material.GetTexture("_BumpMap") != null);
            SetKeyword(material, "_EMISSION", emissive);
            SetKeyword(material, "_SPECULARHIGHLIGHTS_OFF", material.GetFloat("_SpecularHighlights") < 0.5f);
            SetKeyword(material, "_ENVIRONMENTREFLECTIONS_OFF", material.GetFloat("_EnvironmentReflections") < 0.5f);
            SetKeyword(material, "_COAT_NOISE", material.GetFloat("_CoatNoise") >= 0.5f);
            material.globalIlluminationFlags = EmissionGIFlags(material.globalIlluminationFlags, emissive);
            material.SetOverrideTag("RenderType", clipped ? "TransparentCutout" : "");
            material.renderQueue = (int)(clipped ? RenderQueue.AlphaTest : RenderQueue.Geometry);
        }

        // None is a creator's opt-out and stays; a material that never chose a mode bakes its emission, as URP's do
        static MaterialGlobalIlluminationFlags EmissionGIFlags(MaterialGlobalIlluminationFlags flags, bool emissive)
        {
            if (flags == MaterialGlobalIlluminationFlags.None) return flags;
            if (!emissive) return flags | MaterialGlobalIlluminationFlags.EmissiveIsBlack;
            if (flags == MaterialGlobalIlluminationFlags.EmissiveIsBlack) return MaterialGlobalIlluminationFlags.BakedEmissive;
            return flags & ~MaterialGlobalIlluminationFlags.EmissiveIsBlack;
        }

        static void SetKeyword(Material material, string name, bool enabled) =>
            material.SetKeyword(new LocalKeyword(material.shader, name), enabled);
    }
}
