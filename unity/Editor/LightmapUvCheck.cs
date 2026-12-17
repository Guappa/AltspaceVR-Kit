using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.SceneManagement;

namespace AltspaceVRKit.SceneChecks
{
    public static class LightmapUvCheck
    {
        public const string HistoryFile = "ProjectSettings/AltspaceVRKitLightmapCounts.json";

        [Serializable]
        sealed class BakeCount
        {
            public string scene = "";
            public int count = 0;
        }

        [Serializable]
        sealed class History
        {
            public List<BakeCount> bakes = new List<BakeCount>();
        }

        [MenuItem("Tools/AltspaceVR-Kit/Check lightmap UVs")]
        static void ShowReport() => Debug.Log(Report());

        public static string Report()
        {
            var report = Check(DrawCallScene.Renderers());
            History history;
            try { history = ReadHistory(); }
            catch (Exception error) when (error is IOException || error is ArgumentException || error is InvalidOperationException || error is UnauthorizedAccessException)
            { report.Fail(HistoryFile, $"Could not read bake counts ({error.Message}). Fix its JSON or permissions, then rerun; mesh inspection finished."); return report.Text; }
            for (var index = 0; index < SceneManager.sceneCount; index++)
            {
                var scene = SceneManager.GetSceneAt(index);
                if (!scene.isLoaded) continue;
                var guid = AssetDatabase.AssetPathToGUID(scene.path);
                var previous = history.bakes.FirstOrDefault(bake => bake.scene == guid);
                if (previous == null) report.Skip(scene.name, "no recorded bake count; record it after verifying the next bake");
                else CompareCount(report, scene.name, Count(scene), previous.count);
            }
            return report.Text;
        }

        public static SceneCheckReport Check(IEnumerable<Renderer> renderers)
        {
            var report = new SceneCheckReport("Lightmap UVs: presence only; overlaps and chart quality need a bake inspection");
            report.Scan(renderers, (renderer, label) =>
            {
                if (!(renderer is MeshRenderer meshRenderer)) { report.Skip(label, "not a MeshRenderer"); return; }
                if (!GameObjectUtility.AreStaticEditorFlagsSet(renderer.gameObject, StaticEditorFlags.ContributeGI) ||
                    meshRenderer.receiveGI != ReceiveGI.Lightmaps) return;
                var mesh = DrawCallScene.MeshOf(renderer);
                if (mesh == null) { report.Skip(label, "no MeshFilter or shared mesh"); return; }
                if (mesh.HasVertexAttribute(VertexAttribute.TexCoord1)) return;
                var importer = AssetImporter.GetAtPath(AssetDatabase.GetAssetPath(mesh)) as ModelImporter;
                if (importer != null && importer.generateSecondaryUV) return;
                report.Fail(label, "lightmapped ContributeGI mesh lacks UV2 and importer lightmap-UV generation. Generate secondary UVs after rebuilding the mesh, or enable Generate Lightmap UVs on its model importer.");
            });
            return report;
        }

        public static void CompareCount(SceneCheckReport report, string scene, int current, int previous)
        {
            if (current < previous) report.Fail(scene, $"lightmap count dropped from {previous} to {current}. Check for cleared bake data or missing renderers before recording this bake.");
            else report.Note($"{scene}: {current} lightmaps, last recorded bake {previous}.");
        }

        static int Count(Scene scene)
        {
            var components = scene.GetRootGameObjects().SelectMany(root => root.GetComponentsInChildren<Component>(true)).Where(component => component != null).ToArray();
            var maps = LightmapSettings.lightmaps;
            return components.OfType<Renderer>().Select(renderer => renderer.lightmapIndex)
                .Concat(components.OfType<Terrain>().Select(terrain => terrain.lightmapIndex))
                .Where(index => index >= 0 && index < maps.Length && maps[index].lightmapColor != null).Distinct().Count();
        }

        [MenuItem("Tools/AltspaceVR-Kit/Record verified bake counts")]
        public static void RecordBake()
        {
            var history = ReadHistory();
            for (var index = 0; index < SceneManager.sceneCount; index++)
            {
                var scene = SceneManager.GetSceneAt(index);
                if (!scene.isLoaded || string.IsNullOrEmpty(scene.path)) continue;
                var guid = AssetDatabase.AssetPathToGUID(scene.path);
                history.bakes.RemoveAll(bake => bake.scene == guid);
                history.bakes.Add(new BakeCount { scene = guid, count = Count(scene) });
            }
            File.WriteAllText(HistoryFile, JsonUtility.ToJson(history, true) + "\n");
        }

        static History ReadHistory()
        {
            if (!File.Exists(HistoryFile)) return new History();
            var history = JsonUtility.FromJson<History>(File.ReadAllText(HistoryFile));
            if (history == null || history.bakes == null)
                throw new InvalidOperationException($"{HistoryFile} needs a bakes array. Restore its recorded counts before running again.");
            return history;
        }
    }
}
