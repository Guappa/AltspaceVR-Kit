#if UNITY_EDITOR
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using BS;
using Unity.VisualScripting;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.Profiling;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;
using Debug = UnityEngine.Debug;

public static class AreaSceneryProbe
{
    const int Pieces = 500, Graphs = 200, Units = 20, Textures = 8;

    public static void Run()
    {
        if (!Application.isBatchMode || !File.Exists(Path.Combine(Application.dataPath, "../.kit-graph-test"))) throw new Exception("disposable project only");
        EditorUtility.audioMasterMute = true;
        Directory.CreateDirectory("Assets/Probe");
        AssetDatabase.Refresh();
        if (GraphicsSettings.defaultRenderPipeline == null)
        {
            var renderer = ScriptableObject.CreateInstance<UniversalRendererData>();
            AssetDatabase.CreateAsset(renderer, "Assets/Probe/Renderer.asset");
            ResourceReloader.ReloadAllNullIn(renderer, UniversalRenderPipelineAsset.packagePath);
            var pipeline = UniversalRenderPipelineAsset.Create(renderer);
            AssetDatabase.CreateAsset(pipeline, "Assets/Probe/Pipeline.asset");
            GraphicsSettings.defaultRenderPipeline = pipeline;
            QualitySettings.renderPipeline = null;
        }
        var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
        new GameObject("Sun").AddComponent<Light>().type = LightType.Directional;
        var graph = BusyGraph();
        Area("Hall", 0, graph);
        Area("Yard", 300, graph);
        var path = GameObject.CreatePrimitive(PrimitiveType.Cube);
        path.transform.position = new Vector3(150, -0.5f, 0);
        path.transform.localScale = new Vector3(60, 1, 60);
        Named(new GameObject("Marker"), "Marker").transform.position = new Vector3(0, -50, 0);
        new GameObject("Watch").AddComponent<AreaSceneryWatch>();
        var starter = (GameObject)PrefabUtility.InstantiatePrefab(Resources.Load<GameObject>("Prefabs/BSStarterUpper"));
        // a port of its own, so an editor already in Play mode keeps the page server's usual one
        var serverType = TypeCache.GetTypesDerivedFrom<MonoBehaviour>().First(type => type.Name == "OraManager");
        var server = starter.GetComponent(serverType);
        if (!server) server = starter.AddComponent(serverType);
        serverType.GetField("staticPort").SetValue(server, 42168);
        EditorSceneManager.SaveScene(scene, "Assets/Probe/Probe.unity");
        EditorApplication.EnterPlaymode();
    }

    static GameObject Named(GameObject made, string id)
    {
        var holder = made.GetComponent<BSObjectId>();
        if (!holder) holder = made.AddComponent<BSObjectId>();
        holder.Id = id;
        return made;
    }

    static void Area(string name, float east, ScriptGraphAsset graph)
    {
        var floor = GameObject.CreatePrimitive(PrimitiveType.Cube);
        floor.name = name + "Floor";
        floor.transform.position = new Vector3(east, -0.5f, 0);
        floor.transform.localScale = new Vector3(60, 1, 60);
        var zone = Named(new GameObject(name + "Zone"), name + "Zone");
        zone.transform.position = new Vector3(east, 5, 0);
        var box = zone.AddComponent<BoxCollider>();
        box.isTrigger = true;
        box.size = new Vector3(50, 12, 50);
        zone.AddComponent<BSColliderEvents>();
        var root = Named(new GameObject(name + "Scenery"), name + "Scenery");
        root.transform.position = new Vector3(east, 0, 0);
        root.AddComponent<AreaScenerySpy>();
        var mesh = Bumpy(name);
        var shader = Shader.Find("Universal Render Pipeline/Lit");
        var materials = Enumerable.Range(0, Textures).Select(at =>
        {
            var texture = new Texture2D(1024, 1024, TextureFormat.RGBA32, true);
            texture.SetPixels32(Enumerable.Range(0, 1024 * 1024).Select(p => new Color32((byte)(p * (at + 3)), (byte)(p >> 7), (byte)(p >> 3), 255)).ToArray());
            texture.Apply(true, false);
            AssetDatabase.CreateAsset(texture, $"Assets/Probe/{name}{at}.asset");
            var material = new Material(shader) { mainTexture = texture };
            AssetDatabase.CreateAsset(material, $"Assets/Probe/{name}{at}.mat");
            return material;
        }).ToArray();
        for (var at = 0; at < Pieces; at++)
        {
            var piece = new GameObject("Piece");
            piece.transform.SetParent(root.transform, false);
            piece.transform.localPosition = new Vector3(at % 25 * 2 - 24, 1.5f, at / 25 * 2 + 4);
            piece.AddComponent<MeshFilter>().sharedMesh = mesh;
            piece.AddComponent<MeshRenderer>().sharedMaterial = materials[at % Textures];
            piece.AddComponent<BoxCollider>();
        }
        for (var at = 0; at < Graphs; at++)
        {
            var holder = new GameObject("Graph");
            holder.transform.SetParent(root.transform, false);
            Variables.Object(holder).Set("count", 0);
            var machine = holder.AddComponent<ScriptMachine>();
            machine.nest.source = GraphSource.Macro;
            machine.nest.macro = graph;
        }
    }

    static Mesh Bumpy(string name)
    {
        const int across = 32;
        var mesh = new Mesh();
        mesh.vertices = Enumerable.Range(0, across * across).Select(at => new Vector3(at % across / 31f - 0.5f, Mathf.Sin(at) * 0.05f, at / across / 31f - 0.5f)).ToArray();
        mesh.uv = mesh.vertices.Select(at => new Vector2(at.x, at.z)).ToArray();
        mesh.triangles = Enumerable.Range(0, across * across).Where(at => at % across < across - 1 && at / across < across - 1)
            .SelectMany(at => new[] { at, at + across, at + 1, at + 1, at + across, at + across + 1 }).ToArray();
        mesh.RecalculateNormals();
        AssetDatabase.CreateAsset(mesh, $"Assets/Probe/{name}.mesh");
        return mesh;
    }

    static ScriptGraphAsset BusyGraph()
    {
        var asset = ScriptableObject.CreateInstance<ScriptGraphAsset>();
        asset.graph = new FlowGraph();
        Unit first = new Update();
        asset.graph.units.Add(first);
        var from = first.controlOutputs.First();
        for (var index = 0; index < Units; index++)
        {
            var set = new SetVariable { kind = VariableKind.Object };
            asset.graph.units.Add(set);
            set.name.SetDefaultValue("count");
            var value = new Literal(typeof(int), index);
            asset.graph.units.Add(value);
            asset.graph.valueConnections.Add(new ValueConnection(value.output, set.input));
            asset.graph.controlConnections.Add(new ControlConnection(from, set.assign));
            from = set.assigned;
        }
        AssetDatabase.CreateAsset(asset, "Assets/Probe/Busy.asset");
        return asset;
    }
}
#endif
