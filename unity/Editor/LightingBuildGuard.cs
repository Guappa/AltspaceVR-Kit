using System.Linq;
using UnityEditor;
using UnityEditor.Build;
using UnityEditor.Build.Reporting;
using UnityEngine.SceneManagement;

namespace AltspaceVRKit.SceneChecks
{
    // A world built from a bake that no longer matches its scene shows shadows where nothing stands, so the build stops
    // until the scene is baked once more with the world's own baker. Each check has its own switch (KitSwitches).
    public sealed class LightingBuildGuard : IProcessSceneWithReport
    {
        const int ChangesShown = 8;

        public int callbackOrder => -3;

        public void OnProcessScene(Scene scene, BuildReport report)
        {
            if (EditorApplication.isPlayingOrWillChangePlaymode) return;
            var problem = Problem(scene);
            if (problem != null) throw new BuildFailedException(problem);
        }

        public static string Problem(Scene scene)
        {
            var mismatch = KitSwitches.On(KitSwitches.BakerGuard) ? LightingSetup.Mismatch(scene) : null;
            if (mismatch != null) return mismatch;
            if (!KitSwitches.On(KitSwitches.StaleBakeGuard)) return null;
            var stale = BakeRecord.StaleObjects(scene);
            if (stale.Count == 0) return null;
            return $"{scene.name}'s lightmaps no longer match the scene: {stale.Count} baked object(s) or light(s) changed since " +
                   $"the last bake ({string.Join("; ", stale.Take(ChangesShown))}{(stale.Count > ChangesShown ? "; ..." : "")}). " +
                   "The old shadows stay where things stood. Finish every move, then bake the whole scene once and check it as " +
                   "light-a-world (Checking a bake) says. If the creator has looked and accepts the lighting as it is, use " +
                   "Tools/AltspaceVR-Kit/Lighting/Accept the scene as baked; \"staleBakeGuard\": false in page/package.json under \"altspacevr-kit\" turns this guard off.";
        }
    }
}
