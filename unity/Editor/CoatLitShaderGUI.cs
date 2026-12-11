using UnityEditor;
using UnityEngine;
using UnityEngine.Rendering;

namespace AltspaceVRKit.Environments
{
    // Coat Lit's keywords follow its values as BS/Mobile's do (a map set, emission not black), so a material keeps its
    // look moving between Coat Lit and BS/Mobile/PBR, and an unused map costs nothing
    public sealed class CoatLitShaderGUI : ShaderGUI
    {
        public override void ValidateMaterial(Material material) => SetKeywordsAndQueue(material);

        public override void AssignNewShaderToMaterial(Material material, Shader oldShader, Shader newShader)
        {
            var wasCutout = material.HasFloat("_RenderMode") &&
                            Mathf.RoundToInt(material.GetFloat("_RenderMode")) == (int)BS.MobileShaders.RenderMode.Cutout;
            base.AssignNewShaderToMaterial(material, oldShader, newShader);
            if (wasCutout) material.SetFloat("_AlphaClip", 1f);
            SetKeywordsAndQueue(material);
        }

        static void SetKeywordsAndQueue(Material material)
        {
            var clipped = material.GetFloat("_AlphaClip") >= 0.5f;
            SetKeyword(material, "_ALPHATEST_ON", clipped);
            SetKeyword(material, "_MASKMAP", material.GetTexture("_MaskMap") != null);
            SetKeyword(material, "_NORMALMAP", material.GetTexture("_BumpMap") != null);
            SetKeyword(material, "_EMISSION", material.GetColor("_EmissionColor").maxColorComponent > 0f);
            SetKeyword(material, "_SPECULARHIGHLIGHTS_OFF", material.GetFloat("_SpecularHighlights") < 0.5f);
            SetKeyword(material, "_ENVIRONMENTREFLECTIONS_OFF", material.GetFloat("_EnvironmentReflections") < 0.5f);
            SetKeyword(material, "_COAT_NOISE", material.GetFloat("_CoatNoise") >= 0.5f);
            material.SetOverrideTag("RenderType", clipped ? "TransparentCutout" : "");
            material.renderQueue = (int)(clipped ? RenderQueue.AlphaTest : RenderQueue.Geometry);
        }

        static void SetKeyword(Material material, string name, bool enabled) =>
            material.SetKeyword(new LocalKeyword(material.shader, name), enabled);
    }
}
