using System;
using System.Collections;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEngine;
using UnityEngine.SceneManagement;

namespace AltspaceVRKit.SceneChecks
{
    // Bakery is a paid asset, so a world opts in to it; a world that never says expects Bakery only where Bakery is installed
    public static class LightingSetup
    {
        public const string SetupFile = "ProjectSettings/AltspaceVRKitLighting.json";
        public const string Bakery = "bakery";
        public const string UnityBaker = "unity";
        const string MenuRoot = "Tools/AltspaceVR-Kit/Lighting/";
        const string BakeryFolder = "Assets/Bakery";
        const string BakeryStorage = "ftLightmapsStorage";

        [Serializable]
        sealed class Setup
        {
            public string baker = "";
            public bool guards = true;
        }

        [MenuItem(MenuRoot + "Bake with Bakery")]
        static void UseBakery() => Declare(Bakery);

        [MenuItem(MenuRoot + "Bake with Unity's baker")]
        static void UseUnityBaker() => Declare(UnityBaker);

        public static void Declare(string baker)
        {
            var setup = Read();
            setup.baker = baker;
            File.WriteAllText(SetupFile, JsonUtility.ToJson(setup, true) + "\n");
            Debug.Log($"This world now bakes with {(baker == Bakery ? "Bakery" : "Unity's baker")}; {SetupFile} records it. Commit that file.");
        }

        public static bool GuardsOn() => Read().guards;

        public static bool BakeryInstalled() => Directory.Exists(BakeryFolder);

        public static string ExpectedBaker()
        {
            var declared = Read().baker;
            if (declared == Bakery || declared == UnityBaker) return declared;
            return BakeryInstalled() ? Bakery : UnityBaker;
        }

        // the scene's lightmaps came from Bakery when its storage holds the maps the scene draws; an old storage left by an earlier Bakery bake does not count
        public static bool BakedWithBakery(Scene scene)
        {
            var storages = scene.GetRootGameObjects().SelectMany(root => root.GetComponentsInChildren<Component>(true))
                .Where(component => component != null && component.GetType().Name == BakeryStorage).ToArray();
            if (storages.Length == 0) return false;
            var drawn = LightmapSettings.lightmaps.Select(map => map.lightmapColor).Where(map => map != null).ToArray();
            return storages.Any(storage =>
                !(storage.GetType().GetField("maps")?.GetValue(storage) is IList maps) || drawn.Any(maps.Contains));
        }

        public static bool Lightmapped(Scene scene) => scene.GetRootGameObjects()
            .SelectMany(root => root.GetComponentsInChildren<Renderer>(true))
            .Any(renderer => renderer.lightmapIndex >= 0 && renderer.lightmapIndex < LightmapSettings.lightmaps.Length);

        public static string Mismatch(Scene scene)
        {
            var expected = ExpectedBaker();
            if (expected == Bakery && !BakeryInstalled())
                return $"This world bakes with Bakery ({SetupFile}), but {BakeryFolder} isn't in this project. Import Bakery " +
                       "as light-a-world says (it stays git-ignored), or switch with Tools/AltspaceVR-Kit/Lighting/Bake with Unity's baker.";
            if (!Lightmapped(scene)) return null;
            var bakery = BakedWithBakery(scene);
            if (expected == Bakery && !bakery)
                return $"{scene.name} was baked with Unity's baker, but this world bakes with Bakery. Bake the whole scene once " +
                       "with Bakery, from code as light-a-world (Baking from code) says, then build again.";
            if (expected == UnityBaker && bakery)
                return $"{scene.name} was baked with Bakery, but this world bakes with Unity's baker ({SetupFile}). Bake it with " +
                       "Unity's baker, or switch with Tools/AltspaceVR-Kit/Lighting/Bake with Bakery.";
            return null;
        }

        static Setup Read()
        {
            if (!File.Exists(SetupFile)) return new Setup();
            try { return JsonUtility.FromJson<Setup>(File.ReadAllText(SetupFile)) ?? new Setup(); }
            catch (ArgumentException error)
            {
                Debug.LogError($"{SetupFile} is not valid JSON ({error.Message}), so the lighting guards use their defaults. Fix the file, or delete it and choose a baker again under Tools/AltspaceVR-Kit/Lighting.");
                return new Setup();
            }
        }
    }
}
