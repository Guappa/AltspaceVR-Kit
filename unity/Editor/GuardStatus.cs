using System;
using System.Collections.Generic;
using System.IO;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;

namespace AltspaceVRKit.SceneChecks
{
    // The agent hooks can't look inside Unity, so the editor writes what the lighting guards see, and when the scene was saved
    // and last checked, to a file the hooks read before a bake, build or upload and before a turn ends.
    [InitializeOnLoad]
    public static class GuardStatus
    {
        public const string StatusFile = "Library/AltspaceVRKit/guard-status.json";
        // Bakery saves a scratch scene there during each bake; it is no scene of the world's
        const string BakeryScratch = "Assets/Bakery/";

        [Serializable]
        sealed class SceneStatus
        {
            public string scene = "";
            public string savedAt = "";
            public string checkedAt = "";
            public string bakerMismatch = "";
            public List<string> staleBake = new List<string>();
        }

        [Serializable]
        sealed class Status
        {
            public List<SceneStatus> scenes = new List<SceneStatus>();
        }

        static GuardStatus() => EditorSceneManager.sceneSaved += scene => Write(scene, saved: true);

        public static void Write(Scene scene, bool saved = false, bool checkedNow = false)
        {
            if (string.IsNullOrEmpty(scene.path) || scene.path.StartsWith(BakeryScratch, StringComparison.Ordinal)) return;
            var status = Read();
            var entry = status.scenes.Find(item => item.scene == scene.path);
            if (entry == null) status.scenes.Add(entry = new SceneStatus { scene = scene.path });
            var now = DateTime.UtcNow.ToString("o");
            if (saved) entry.savedAt = now;
            if (checkedNow) entry.checkedAt = now;
            entry.bakerMismatch = KitSwitches.On(KitSwitches.BakerGuard) ? LightingSetup.Mismatch(scene) ?? "" : "";
            entry.staleBake = KitSwitches.On(KitSwitches.StaleBakeGuard) ? BakeRecord.StaleObjects(scene) : new List<string>();
            Directory.CreateDirectory(Path.GetDirectoryName(StatusFile));
            File.WriteAllText(StatusFile, JsonUtility.ToJson(status, true) + "\n");
        }

        static Status Read()
        {
            if (!File.Exists(StatusFile)) return new Status();
            try { return JsonUtility.FromJson<Status>(File.ReadAllText(StatusFile)) ?? new Status(); }
            catch (ArgumentException) { return new Status(); }
        }
    }
}
