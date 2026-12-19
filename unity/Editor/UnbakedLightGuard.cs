using System.Linq;
using UnityEditor;
using UnityEditor.Build;
using UnityEditor.Build.Reporting;
using UnityEngine;
using UnityEngine.SceneManagement;

namespace AltspaceVRKit.SceneChecks
{
    // a Baked light whose bake is gone (rebuilt or recreated since) renders live with its shadows, the costliest light a
    // headset draws, so a build ships it switched off and says to bake
    public sealed class UnbakedLightGuard : IProcessSceneWithReport
    {
        public int callbackOrder => -1;

        public void OnProcessScene(Scene scene, BuildReport report)
        {
            if (EditorApplication.isPlayingOrWillChangePlaymode || !KitSwitches.On(KitSwitches.UnbakedLightGuard)) return;
            var disabled = scene.GetRootGameObjects().SelectMany(root => root.GetComponentsInChildren<Light>(true))
                .Where(light => light != null && (!light.enabled || !light.gameObject.activeInHierarchy) && light.lightmapBakeType == LightmapBakeType.Baked)
                .Where(light => FirstDisabledNotice(scene.path, AltspaceVRKit.SceneColliders.ColliderRoles.PathOf(light.transform))).ToArray();
            if (disabled.Length > 0)
                Debug.Log($"Disabled baked lights in {scene.name}: {string.Join(", ", disabled.Select(light => light.name))}. Delete unused lights; document any a graph enables. This note appears once per light per editor session.");
            var unbaked = scene.GetRootGameObjects().SelectMany(root => root.GetComponentsInChildren<Light>(true))
                .Where(light => light.enabled && light.lightmapBakeType == LightmapBakeType.Baked && !light.bakingOutput.isBaked)
                .ToArray();
            if (unbaked.Length == 0) return;
            foreach (var light in unbaked) light.enabled = false;
            Debug.LogWarning($"Unbaked light guard: {unbaked.Length} Baked light(s) in {scene.name} have no bake (first: " +
                             $"{string.Join(", ", unbaked.Take(5).Select(light => light.name))}), so this build ships them off and their light " +
                             "is missing. They were rebuilt or added after the last bake; bake the scene, then build again.");
        }

        public static bool FirstDisabledNotice(string scene, string path)
        {
            var key = $"AltspaceVRKit.DisabledLight:{scene}:{path}";
            if (SessionState.GetBool(key, false)) return false;
            SessionState.SetBool(key, true);
            return true;
        }
    }
}
