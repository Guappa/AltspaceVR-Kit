using System.Collections.Generic;
using System.Linq;
using AltspaceVRKit.Environments;
using NUnit.Framework;
using Unity.VisualScripting;
using UnityEditor;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.SceneManagement;

namespace AltspaceVRKit.SceneChecks.Tests
{
    public sealed class RoomReflectionTests
    {
        static readonly Vector3 Inside = new Vector3(0, 1.5f, 0), Outside = new Vector3(0, 1.5f, 12);
        readonly List<Object> made = new List<Object>();
        Scene fixture;
        Scene previous;
        static readonly string GraphFolder = System.IO.Path.GetDirectoryName(RoomReflections.GraphPath).Replace('\\', '/');
        bool hadGraph, hadFolder;

        [SetUp]
        public void Open()
        {
            hadGraph = AssetDatabase.LoadAssetAtPath<ScriptGraphAsset>(RoomReflections.GraphPath) != null;
            hadFolder = AssetDatabase.IsValidFolder(GraphFolder);
            previous = SceneManager.GetActiveScene();
            fixture = FixtureScene.Open();
            SceneManager.SetActiveScene(fixture);
            Wall(new Vector3(0, 3, 0), new Vector3(6, 0.1f, 6));
            Wall(new Vector3(-3, 1.5f, 0), new Vector3(0.1f, 3, 6));
            Wall(new Vector3(3, 1.5f, 0), new Vector3(0.1f, 3, 6));
            Wall(new Vector3(0, 1.5f, -3), new Vector3(6, 3, 0.1f));
        }

        [TearDown]
        public void Close()
        {
            FixtureScene.Close(fixture, previous);
            if (!hadGraph) AssetDatabase.DeleteAsset(RoomReflections.GraphPath);
            if (!hadFolder) AssetDatabase.DeleteAsset(GraphFolder);
            foreach (var item in made) Object.DestroyImmediate(item);
            made.Clear();
        }

        static void Wall(Vector3 position, Vector3 size)
        {
            var wall = GameObject.CreatePrimitive(PrimitiveType.Cube).transform;
            wall.name = "Wall";
            wall.position = position;
            wall.localScale = size;
        }

        ReflectionProbe Probe(string name, Vector3 position, Vector3 size, int importance, bool box)
        {
            var probe = new GameObject(name).AddComponent<ReflectionProbe>();
            probe.transform.position = position;
            probe.mode = ReflectionProbeMode.Custom;
            probe.size = size;
            probe.importance = importance;
            probe.boxProjection = box;
            var picture = new Cubemap(16, TextureFormat.RGBA32, false) { name = name };
            made.Add(picture);
            probe.customBakedTexture = picture;
            return probe;
        }

        ReflectionProbe Yard() => Probe("Yard", Outside, new Vector3(60, 20, 60), 1, false);
        ReflectionProbe Room(int importance = 2) => Probe("Room", Inside, new Vector3(6, 3, 6), importance, true);

        Renderer Ball(Vector3 position, float metallic = 1f)
        {
            var ball = GameObject.CreatePrimitive(PrimitiveType.Sphere).GetComponent<Renderer>();
            ball.name = "Ball";
            ball.transform.position = position;
            ball.transform.localScale = Vector3.one * 0.3f;
            var material = new Material(Shader.Find("Universal Render Pipeline/Lit"));
            made.Add(material);
            material.SetFloat("_Metallic", metallic);
            material.SetFloat("_Smoothness", metallic);
            ball.sharedMaterial = material;
            return ball;
        }

        static string FoundOn(Component target) => string.Join("\n", RoomReflectionCheck.Find(
            Object.FindObjectsByType<ReflectionProbe>(FindObjectsSortMode.None), Object.FindObjectsByType<Renderer>(FindObjectsSortMode.None))
            .Where(finding => finding.target == target).Select(finding => finding.detail));

        [Test]
        public void MetalInARoomWithoutItsOwnProbeIsNamed()
        {
            Yard();
            var inside = Ball(Inside);
            var outside = Ball(Outside);
            StringAssert.Contains("taken outdoors", FoundOn(inside));
            Assert.IsEmpty(FoundOn(outside));
            Room();
            Assert.IsEmpty(FoundOn(inside));
        }

        [Test]
        public void ARoomLosingToALargerProbeIsNamed()
        {
            Yard().importance = 3;
            Room();
            var ball = Ball(Inside);
            StringAssert.Contains("taken outdoors", FoundOn(ball));
        }

        [Test]
        public void MetalWithoutAnyProbeIsNamedAndMattIsNot()
        {
            StringAssert.Contains("no reflection probe's box", FoundOn(Ball(Inside)));
            Assert.IsEmpty(FoundOn(Ball(Inside, 0f)));
        }

        [Test]
        public void MetalWithProbesOffIsNamed()
        {
            Room();
            var ball = Ball(Inside);
            ball.reflectionProbeUsage = ReflectionProbeUsage.Off;
            StringAssert.Contains("Reflection Probes off", FoundOn(ball));
        }

        [Test]
        public void AnIndoorProbeNeedsBoxProjectionAndAPicture()
        {
            var room = Room();
            var yard = Yard();
            StringAssert.DoesNotContain("Box Projection", FoundOn(room));
            StringAssert.DoesNotContain("Box Projection", FoundOn(yard));
            room.boxProjection = false;
            StringAssert.Contains("Box Projection off", FoundOn(room));
            room.customBakedTexture = null;
            StringAssert.Contains("holds no picture", FoundOn(room));
        }

        [Test]
        public void TheDefaultPictureHasToFollowEveryRoom()
        {
            var yard = Yard();
            StringAssert.Contains("nothing keeps", FoundOn(yard));
            var machine = RoomReflections.Build();
            Assert.AreEqual(yard.texture, RenderSettings.customReflectionTexture);
            Assert.IsEmpty(FoundOn(machine));
            var room = Room();
            StringAssert.Contains("was made before", FoundOn(machine));
            Assert.AreEqual(machine.gameObject, RoomReflections.Build().gameObject, "building again keeps the one holder");
            Assert.IsEmpty(FoundOn(RoomReflections.Existing()));
            CollectionAssert.AreEqual(new[] { yard, room }, RoomReflections.ListedProbes(RoomReflections.Existing()));
            Assert.AreEqual(yard.texture, RenderSettings.customReflectionTexture, "the widest place shows outside every room");
        }

        [Test]
        public void TheMostImportantAndThenTheSmallestBoxIsTheRoom()
        {
            var yard = Yard();
            var room = Room(importance: 1);
            var probes = new[] { room, yard };
            Assert.AreEqual(room, RoomReflections.RoomAt(probes, Inside));
            Assert.AreEqual(yard, RoomReflections.RoomAt(probes, Outside));
            Assert.IsNull(RoomReflections.RoomAt(probes, new Vector3(0, 100, 0)));
            yard.importance = 2;
            Assert.AreEqual(yard, RoomReflections.RoomAt(probes, Inside));
        }
    }
}
