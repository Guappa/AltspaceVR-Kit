using System.Collections.Generic;
using UnityEditor;
using UnityEngine;

namespace AltspaceVRKit.SceneChecks
{
    public static class DisabledLightCheck
    {
        [MenuItem("Tools/AltspaceVR-Kit/Check disabled lights")]
        static void ShowReport() => Debug.Log(Report());
        public static string Report() => Check(DrawCallScene.Components<Light>(), LightmapSettings.lightmaps.Length > 0).Text;

        public static SceneCheckReport Check(IEnumerable<Light> lights, bool bakedScene)
        {
            var report = new SceneCheckReport("Disabled lights: review before deleting lights a graph intentionally switches");
            report.Scan(lights, (light, label) =>
            {
                if (light.enabled && light.gameObject.activeInHierarchy) return;
                if (light.lightmapBakeType == LightmapBakeType.Baked || bakedScene)
                    report.Fail(label, $"disabled {light.lightmapBakeType} light. Delete unused lights; if a graph enables this one, document that use.");
            });
            return report;
        }
    }
}
