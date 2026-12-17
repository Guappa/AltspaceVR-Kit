using System;
using System.IO;
using Newtonsoft.Json.Linq;
using Unity.VisualScripting;
using UnityEditor;
using UnityEngine;
using UnityEngine.Rendering;

namespace AltspaceVRKit.PageBoards
{
    public static class PageScreens
    {
        public sealed class Settings
        {
            public string layoutPath, shader, message, meshFolder, materialPath, graphPath;
        }
        [Serializable] public class FacePose { public float[] position; public float[] rotationQuaternionXyzw; public float[] size; }
        public static Transform Build(Settings settings, Transform parent, string name, string slot, FacePose pose, float reach)
        {
            var meshName = slot + "Screen";
            var meshPath = settings.meshFolder + "/" + meshName + ".asset";
            var materialPath = settings.materialPath;
            var layout = JObject.Parse(File.ReadAllText(settings.layoutPath));
            var region = layout["screens"]?[slot];
            if (region == null) throw new InvalidOperationException($"No page region {slot} in {settings.layoutPath}. Add its rectangle to the layout and retry the screen hook-up.");
            var rect = new Rect((float)region["x"], (float)region["y"], (float)region["width"], (float)region["height"]);
            var width = (float)layout["sheet"]["width"];
            var height = (float)layout["sheet"]["height"];
            var shader = Shader.Find(settings.shader);
            if (shader == null) throw new InvalidOperationException($"Page shader {settings.shader} is missing. Choose the SDK's shipped unlit _MainTex shader and retry the screen hook-up; see the SDK's components/rendering.md.");
            var left = rect.x / width;
            var right = (rect.x + rect.width) / width;
            var bottom = 1f - (rect.y + rect.height) / height;
            var top = 1f - rect.y / height;
            Directory.CreateDirectory(Path.GetDirectoryName(meshPath));
            var mesh = AssetDatabase.LoadAssetAtPath<Mesh>(meshPath);
            if (mesh == null)
            {
                mesh = new Mesh();
                AssetDatabase.CreateAsset(mesh, meshPath);
            }
            // written through the Mesh API: copying serialized data into a loaded mesh leaves its GPU copy stale until Unity restarts
            mesh.Clear();
            mesh.name = meshName;
            mesh.vertices = new[] { new Vector3(-0.5f, -0.5f, 0), new Vector3(0.5f, -0.5f, 0), new Vector3(-0.5f, 0.5f, 0), new Vector3(0.5f, 0.5f, 0) };
            mesh.uv = new[] { new Vector2(left, bottom), new Vector2(right, bottom), new Vector2(left, top), new Vector2(right, top) };
            mesh.triangles = new[] { 0, 2, 1, 2, 3, 1 };
            mesh.RecalculateNormals();
            mesh.RecalculateBounds();
            EditorUtility.SetDirty(mesh);
            var material = AssetDatabase.LoadAssetAtPath<Material>(materialPath);
            if (material == null)
            {
                Directory.CreateDirectory(Path.GetDirectoryName(materialPath));
                material = new Material(shader);
                AssetDatabase.CreateAsset(material, materialPath);
            }
            material.shader = shader;
            EditorUtility.SetDirty(material);
            var screen = Rebuild(parent, name);
            screen.localPosition = new Vector3(pose.position[0], pose.position[1], pose.position[2]);
            var rotation = pose.rotationQuaternionXyzw;
            screen.localRotation = new Quaternion(rotation[0], rotation[1], rotation[2], rotation[3]);
            screen.localScale = new Vector3(pose.size[0], pose.size[1], 1f);
            screen.gameObject.layer = 5;
            screen.gameObject.AddComponent<MeshFilter>().sharedMesh = mesh;
            var renderer = screen.gameObject.AddComponent<MeshRenderer>();
            renderer.sharedMaterial = material;
            renderer.shadowCastingMode = ShadowCastingMode.Off;
            renderer.receiveShadows = false;
            screen.gameObject.AddComponent<BS.BSObjectId>();
            var browser = new SerializedObject(screen.gameObject.AddComponent<BS.BSMaterial>());
            browser.FindProperty("shaderName").stringValue = settings.shader;
            browser.FindProperty("texture").stringValue = "asset_browser_world";
            browser.ApplyModifiedPropertiesWithoutUndo();
            var collider = screen.gameObject.AddComponent<BoxCollider>();
            collider.size = new Vector3(1f, 1f, 0.001f);
            screen.gameObject.AddComponent<BS.BSPointerRange>().Distance = reach;
            GameObjectUtility.SetStaticEditorFlags(screen.gameObject, 0);
            return screen;
        }

        public static void ResizeBrowser(Settings settings, Transform parent)
        {
            var layout = JObject.Parse(File.ReadAllText(settings.layoutPath));
            var scale = (float)layout["scale"];
            var graph = new FlowGraph();
            var asked = new BS.VisualScripting.OnJsReturnValue { guid = GraphId(settings.graphPath, 0) };
            graph.units.Add(asked);
            asked.id.SetDefaultValue(settings.message);
            var resize = new BS.VisualScripting.SetWorldBrowserSize { guid = GraphId(settings.graphPath, 1) };
            graph.units.Add(resize);
            resize.width.SetDefaultValue(Mathf.RoundToInt((float)layout["sheet"]["width"] * scale));
            resize.height.SetDefaultValue(Mathf.RoundToInt((float)layout["sheet"]["height"] * scale));
            graph.controlConnections.Add(new ControlConnection(asked.trigger, resize.inputTrigger) { guid = GraphId(settings.graphPath, 2) });
            var asset = AssetDatabase.LoadAssetAtPath<ScriptGraphAsset>(settings.graphPath);
            if (asset == null)
            {
                Directory.CreateDirectory(Path.GetDirectoryName(settings.graphPath));
                asset = ScriptableObject.CreateInstance<ScriptGraphAsset>();
                AssetDatabase.CreateAsset(asset, settings.graphPath);
            }
            asset.graph = graph;
            EditorUtility.SetDirty(asset);
            var machine = Rebuild(parent, "PageSheet").gameObject.AddComponent<ScriptMachine>();
            machine.nest.source = GraphSource.Macro;
            machine.nest.macro = asset;
        }

        // a screen whose GPU mesh lags its asset, or that faces the wrong region, looks fine in every number but this one
        public static System.Collections.Generic.List<string> CheckDrawn(string shader, float tolerance = 0.02f)
        {
            const int width = 64, height = 32;
            var findings = new System.Collections.Generic.List<string>();
            var camera = new GameObject("PageScreenCheck").AddComponent<Camera>();
            camera.orthographic = true;
            camera.nearClipPlane = 0.001f;
            camera.farClipPlane = 0.2f;
            camera.clearFlags = CameraClearFlags.SolidColor;
            camera.backgroundColor = Color.magenta;
            var drawn = new RenderTexture(width, height, 24);
            var region = new RenderTexture(width, height, 0);
            var drawnPixels = new Texture2D(width, height, TextureFormat.RGB24, false);
            var regionPixels = new Texture2D(width, height, TextureFormat.RGB24, false);
            camera.targetTexture = drawn;
            try
            {
                foreach (var renderer in UnityEngine.Object.FindObjectsByType<MeshRenderer>(FindObjectsInactive.Exclude, FindObjectsSortMode.None))
                {
                    var material = renderer.sharedMaterial;
                    if (material == null || material.shader.name != shader) continue;
                    var screen = renderer.transform;
                    var uvs = renderer.GetComponent<MeshFilter>().sharedMesh.uv;
                    var low = new Vector2(Mathf.Min(uvs[0].x, uvs[3].x), Mathf.Min(uvs[0].y, uvs[3].y));
                    var high = new Vector2(Mathf.Max(uvs[0].x, uvs[3].x), Mathf.Max(uvs[0].y, uvs[3].y));
                    camera.transform.SetPositionAndRotation(screen.position - screen.forward * 0.05f, Quaternion.LookRotation(screen.forward, screen.up));
                    camera.orthographicSize = screen.lossyScale.y / 2;
                    camera.aspect = screen.lossyScale.x / screen.lossyScale.y;
                    camera.cullingMask = 1 << renderer.gameObject.layer;
                    camera.Render();
                    Read(drawn, drawnPixels);
                    Graphics.Blit(material.mainTexture, region, high - low, low);
                    Read(region, regionPixels);
                    var difference = MeanDifference(drawnPixels.GetPixels(), regionPixels.GetPixels());
                    if (difference > tolerance)
                        findings.Add($"{screen.name} draws something other than its sheet region (mean difference {difference:F3}). Rerun the hook-up that builds it; if it persists, restart Unity and check the mesh asset's UVs.");
                }
            }
            finally
            {
                RenderTexture.active = null;
                camera.targetTexture = null;
                UnityEngine.Object.DestroyImmediate(camera.gameObject);
                UnityEngine.Object.DestroyImmediate(drawn);
                UnityEngine.Object.DestroyImmediate(region);
                UnityEngine.Object.DestroyImmediate(drawnPixels);
                UnityEngine.Object.DestroyImmediate(regionPixels);
            }
            return findings;
        }

        static void Read(RenderTexture source, Texture2D into)
        {
            RenderTexture.active = source;
            into.ReadPixels(new Rect(0, 0, source.width, source.height), 0, 0);
            into.Apply();
        }

        static float MeanDifference(Color[] first, Color[] second)
        {
            var total = 0f;
            for (var index = 0; index < first.Length; index++)
                total += Mathf.Abs(first[index].r - second[index].r) + Mathf.Abs(first[index].g - second[index].g) + Mathf.Abs(first[index].b - second[index].b);
            return total / (first.Length * 3);
        }

        static Guid GraphId(string path, int index)
        {
            using (var digest = System.Security.Cryptography.MD5.Create())
                return new Guid(digest.ComputeHash(System.Text.Encoding.UTF8.GetBytes($"{path}:{index}")));
        }

        static Transform Rebuild(Transform parent, string name)
        {
            var existing = parent.Find(name);
            if (existing != null) UnityEngine.Object.DestroyImmediate(existing.gameObject);
            var made = new GameObject(name).transform;
            made.SetParent(parent, false);
            return made;
        }
    }
}
