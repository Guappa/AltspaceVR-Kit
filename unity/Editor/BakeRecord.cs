using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;

namespace AltspaceVRKit.SceneChecks
{
    // A lightmap keeps the shadows of where things stood when it was baked, so the baked objects and lights are recorded at
    // each bake and anything moved, added or removed since then makes the bake stale.
    [InitializeOnLoad]
    public static class BakeRecord
    {
        public const string RecordFolder = "ProjectSettings/AltspaceVRKitBakes";
        const string MenuRoot = "Tools/AltspaceVR-Kit/Lighting/";
        const string FileHash = "file:";
        static readonly CultureInfo Invariant = CultureInfo.InvariantCulture;

        [Serializable]
        public sealed class Entry
        {
            public string path = "";
            public string state = "";
        }

        [Serializable]
        sealed class Record
        {
            public List<string> lightmaps = new List<string>();
            public List<Entry> baked = new List<Entry>();
        }

        // Unity's baker ends with bakeCompleted; Bakery ends by updating the lighting data, after its maps are imported
        static BakeRecord()
        {
            Lightmapping.bakeStarted += RefuseWhileCompiling;
            Lightmapping.bakeCompleted += RecordRebakedScenes;
            Lightmapping.lightingDataUpdated += LightmapsImported;
            EditorApplication.delayCall += ConvertOlderRecords;
            EditorSceneManager.sceneOpened += (scene, mode) => EditorApplication.delayCall += ConvertOlderRecords;
        }

        // a script reload in the middle of a bake kills it
        static void RefuseWhileCompiling()
        {
            if (!KitSwitches.On(KitSwitches.CompileGuard) || !EditorApplication.isCompiling && !EditorApplication.isUpdating) return;
            Lightmapping.Cancel();
            Debug.LogError("Bake cancelled: Unity is still compiling or importing, and a reload in the middle of a bake kills it. Wait until the console shows the reload finished, then bake again.");
        }

        [MenuItem(MenuRoot + "Accept the scene as baked")]
        static void AcceptFromMenu()
        {
            var scene = SceneManager.GetActiveScene();
            if (Save(scene)) Debug.Log($"{scene.name}: its objects as they stand now count as baked. Only do this when the creator has looked at the lighting and accepted it.");
        }

        public static List<Entry> Snapshot(Scene scene)
        {
            var components = scene.GetRootGameObjects().SelectMany(root => root.GetComponentsInChildren<Component>(true)).ToArray();
            var renderers = components.OfType<MeshRenderer>()
                .Where(renderer => renderer.enabled && renderer.gameObject.activeInHierarchy &&
                                   GameObjectUtility.AreStaticEditorFlagsSet(renderer.gameObject, StaticEditorFlags.ContributeGI))
                .Select(renderer => (renderer.transform, label: "", state: Placement(renderer.transform) + " " + MeshState(renderer)));
            var lights = components.OfType<Light>()
                .Where(light => light.enabled && light.gameObject.activeInHierarchy && light.lightmapBakeType != LightmapBakeType.Realtime)
                .Select(light => (light.transform, label: " (light)", state: Placement(light.transform) + " " + LightState(light)));
            var seen = new Dictionary<string, int>();
            return renderers.Concat(lights).Select(item =>
            {
                var path = AltspaceVRKit.SceneColliders.ColliderRoles.PathOf(item.transform) + item.label;
                seen[path] = seen.TryGetValue(path, out var count) ? count + 1 : 1;
                return new Entry { path = seen[path] == 1 ? path : $"{path} #{seen[path]}", state = item.state };
            }).ToList();
        }

        public static List<string> Changes(IEnumerable<Entry> recorded, IEnumerable<Entry> now)
        {
            var before = recorded.ToDictionary(entry => entry.path, entry => entry.state);
            var after = now.ToDictionary(entry => entry.path, entry => entry.state);
            return after.Where(pair => before.TryGetValue(pair.Key, out var state) && state != pair.Value).Select(pair => $"moved or changed: {pair.Key}")
                .Concat(after.Keys.Where(path => !before.ContainsKey(path)).Select(path => $"new since the bake: {path}"))
                .Concat(before.Keys.Where(path => !after.ContainsKey(path)).Select(path => $"gone since the bake: {path}"))
                .ToList();
        }

        // no record means no bake seen since the kit was installed, so there is nothing to compare against
        public static List<string> StaleObjects(Scene scene)
        {
            var record = Read(scene);
            return record == null ? new List<string>() : Changes(record.baked, Snapshot(scene));
        }

        static void RecordRebakedScenes()
        {
            foreach (var scene in LightmappedScenes())
            {
                var record = Read(scene);
                if (record == null || !Converted(scene, record) && !record.lightmaps.SequenceEqual(LightmapHashes())) Save(scene);
            }
        }

        static void ConvertOlderRecords()
        {
            foreach (var scene in LightmappedScenes())
            {
                var record = Read(scene);
                if (record != null) Converted(scene, record);
            }
        }

        static List<Scene> LightmappedScenes() => Enumerable.Range(0, SceneManager.sceneCount).Select(SceneManager.GetSceneAt)
            .Where(scene => scene.isLoaded && !string.IsNullOrEmpty(scene.path) && LightingSetup.Lightmapped(scene)).ToList();

        // a record without file hashes can't tell a new bake from a reimport, so it keeps its objects and only takes the maps' hashes
        static bool Converted(Scene scene, Record record)
        {
            if (record.lightmaps.All(hash => hash.StartsWith(FileHash, StringComparison.Ordinal))) return false;
            var hashes = LightmapHashes();
            if (hashes.Count == 0) return true;
            record.lightmaps = hashes;
            Write(scene, record);
            return true;
        }

        internal static void LightmapsImported() => EditorApplication.delayCall += RecordRebakedScenes;

        static bool Save(Scene scene)
        {
            if (string.IsNullOrEmpty(scene.path))
            {
                Debug.LogWarning("The scene has never been saved, so its bake can't be recorded. Save the scene, then bake.");
                return false;
            }
            Write(scene, new Record { lightmaps = LightmapHashes(), baked = Snapshot(scene) });
            return true;
        }

        static void Write(Scene scene, Record record)
        {
            Directory.CreateDirectory(RecordFolder);
            File.WriteAllText(FileOf(scene), JsonUtility.ToJson(record, true) + "\n");
            GuardStatus.Write(scene);
        }

        static Record Read(Scene scene)
        {
            var file = FileOf(scene);
            if (file == null || !File.Exists(file)) return null;
            try { return JsonUtility.FromJson<Record>(File.ReadAllText(file)); }
            catch (ArgumentException error)
            {
                Debug.LogError($"{file} is not valid JSON ({error.Message}). Delete it and bake the scene once to record it again.");
                return null;
            }
        }

        static string FileOf(Scene scene)
        {
            var guid = AssetDatabase.AssetPathToGUID(scene.path);
            return string.IsNullOrEmpty(guid) ? null : Path.Combine(RecordFolder, guid + ".json");
        }

        // the files' own bytes: import settings, the platform and Unity's version change how a map imports, and only a bake changes the file
        public static List<string> LightmapHashes() => LightmapSettings.lightmaps.Select(map => map.lightmapColor)
            .Where(map => map != null).Select(AssetDatabase.GetAssetPath).Where(File.Exists)
            .Select(path => FileHash + Hash128.Compute(File.ReadAllBytes(path))).ToList();

        // centimetres and a few thousandths of rotation: float noise from a save and reload never reads as a move
        static string Placement(Transform transform)
        {
            var position = transform.position;
            var rotation = transform.rotation;
            if (rotation.w < 0) rotation = new Quaternion(-rotation.x, -rotation.y, -rotation.z, -rotation.w);
            var scale = transform.lossyScale;
            return string.Join(" ", new[] { position.x, position.y, position.z }.Select(value => value.ToString("F2", Invariant))
                .Concat(new[] { rotation.x, rotation.y, rotation.z, rotation.w }.Select(value => value.ToString("F3", Invariant)))
                .Concat(new[] { scale.x, scale.y, scale.z }.Select(value => value.ToString("F2", Invariant))));
        }

        static string MeshState(MeshRenderer renderer)
        {
            var filter = renderer.GetComponent<MeshFilter>();
            var mesh = filter == null ? null : filter.sharedMesh;
            return mesh == null ? "no mesh" : $"mesh {mesh.name} {mesh.vertexCount}";
        }

        static string LightState(Light light) =>
            $"light {light.type} {light.color.r.ToString("F2", Invariant)} {light.color.g.ToString("F2", Invariant)} " +
            $"{light.color.b.ToString("F2", Invariant)} {light.intensity.ToString("F2", Invariant)} {light.range.ToString("F1", Invariant)} " +
            $"{light.spotAngle.ToString("F0", Invariant)} {light.shadows}";
    }

    sealed class BakedLightmapWatcher : AssetPostprocessor
    {
        static void OnPostprocessAllAssets(string[] imported, string[] deleted, string[] moved, string[] movedFrom)
        {
            // Bakery names its colour maps <scene>_LM<n>_final.hdr
            if (imported.Any(path => path.EndsWith("_final.hdr", StringComparison.OrdinalIgnoreCase) ||
                                     AssetImporter.GetAtPath(path) is TextureImporter importer && importer.textureType == TextureImporterType.Lightmap))
                BakeRecord.LightmapsImported();
        }
    }
}
