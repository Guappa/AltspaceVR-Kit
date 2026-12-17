using System.Linq;
using NUnit.Framework;
using UnityEditor.SceneManagement;
using UnityEngine.SceneManagement;

namespace AltspaceVRKit.SceneChecks.Tests
{
    static class FixtureScene
    {
        // Unity cannot add a scene beside an untitled one, so a clean untitled scene is replaced and a dirty one stops the test.
        public static Scene Open()
        {
            var open = Enumerable.Range(0, SceneManager.sceneCount).Select(SceneManager.GetSceneAt).ToArray();
            var untitled = open.Where(scene => string.IsNullOrEmpty(scene.path)).ToArray();
            if (untitled.Any(scene => scene.isDirty))
                Assert.Inconclusive("An unsaved untitled scene is open. Save or close it, then run the kit's tests again.");
            var mode = untitled.Length > 0 ? NewSceneMode.Single : NewSceneMode.Additive;
            return EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, mode);
        }

        public static void Close(Scene fixture, Scene previous)
        {
            if (SceneManager.sceneCount > 1) EditorSceneManager.CloseScene(fixture, true);
            else EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
            if (previous.IsValid() && previous.isLoaded) SceneManager.SetActiveScene(previous);
        }
    }
}
