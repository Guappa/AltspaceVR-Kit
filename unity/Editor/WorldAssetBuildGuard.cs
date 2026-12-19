using System.IO;
using UnityEditor;
using UnityEditor.Build;
using UnityEditor.Build.Reporting;
using UnityEngine.SceneManagement;

namespace AltspaceVRKit.SceneChecks
{
    public sealed class WorldAssetBuildGuard : IPreprocessBuildWithReport, IProcessSceneWithReport
    {
        public int callbackOrder => -2;

        public void OnPreprocessBuild(BuildReport report)
        {
            CheckPage();
            CheckFloor(SceneManager.GetActiveScene());
        }

        public void OnProcessScene(Scene scene, BuildReport report)
        {
            if (EditorApplication.isPlayingOrWillChangePlaymode) return;
            CheckPage();
            CheckFloor(scene);
        }

        static void CheckPage()
        {
            if (!KitSwitches.On(KitSwitches.WorldAssetGuard) || !File.Exists(PageAttributeCheck.PagePath)) return;
            var problem = PageAttributeCheck.Problem(File.ReadAllText(PageAttributeCheck.PagePath), PageAttributeCheck.LoadRules());
            if (problem != null) throw new BuildFailedException(problem);
        }

        static void CheckFloor(Scene scene)
        {
            if (!KitSwitches.On(KitSwitches.SpawnFloorGuard)) return;
            var result = SpawnFloorCheck.Check(scene);
            if (result.Failures > 0) throw new BuildFailedException(result.Text);
        }
    }
}
