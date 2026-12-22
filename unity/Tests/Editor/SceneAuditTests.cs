using System;
using NUnit.Framework;
using UnityEditor;
using UnityEditor.Animations;
using UnityEngine;
using UnityEngine.SceneManagement;

namespace AltspaceVRKit.SceneChecks.Tests
{
    public sealed class SceneAuditTests
    {
        Scene fixture;
        Scene previous;

        [SetUp]
        public void Open()
        {
            previous = SceneManager.GetActiveScene();
            fixture = FixtureScene.Open();
            SceneManager.SetActiveScene(fixture);
        }

        [TearDown]
        public void Close() => FixtureScene.Close(fixture, previous);

        [Test]
        public void AnimatorNeedsStatesAndDefaultState()
        {
            var animator = new GameObject("Animated prop").AddComponent<Animator>();
            var controller = new AnimatorController();
            controller.AddLayer("Base");
            animator.runtimeAnimatorController = controller;
            try
            {
                var empty = AnimatorControllerCheck.Check(new[] { animator });
                Assert.AreEqual(1, empty.Failures, empty.Text);
                var machine = controller.layers[0].stateMachine;
                var state = machine.AddState("Idle");
                machine.defaultState = state;
                Assert.AreEqual(0, AnimatorControllerCheck.Check(new[] { animator }).Failures);
            }
            finally { UnityEngine.Object.DestroyImmediate(controller); }
        }

        [Test]
        public void LightmappedMeshNeedsUv2AndMissingFilterIsNamed()
        {
            var item = new GameObject("Generated mesh");
            var renderer = item.AddComponent<MeshRenderer>();
            renderer.receiveGI = ReceiveGI.Lightmaps;
            GameObjectUtility.SetStaticEditorFlags(item, StaticEditorFlags.ContributeGI);
            Assert.AreEqual(1, LightmapUvCheck.Check(new[] { renderer }).Skipped);
            var mesh = new Mesh { vertices = new[] { Vector3.zero, Vector3.right, Vector3.up }, triangles = new[] { 0, 1, 2 } };
            item.AddComponent<MeshFilter>().sharedMesh = mesh;
            try
            {
                Assert.AreEqual(1, LightmapUvCheck.Check(new[] { renderer }).Failures);
                mesh.uv2 = new[] { Vector2.zero, Vector2.right, Vector2.up };
                Assert.AreEqual(0, LightmapUvCheck.Check(new[] { renderer }).Failures);
                var report = new SceneCheckReport("Bake count");
                LightmapUvCheck.CompareCount(report, "Fixture", 1, 2);
                Assert.AreEqual(1, report.Failures);
                StringAssert.Contains("dropped from 2 to 1", report.Text);
            }
            finally { UnityEngine.Object.DestroyImmediate(mesh); }
        }

        [Test]
        public void CatchTriggerRequiresSolidFloorInsideItsHeight()
        {
            var trigger = new GameObject("Catch").AddComponent<BoxCollider>();
            trigger.isTrigger = true;
            trigger.size = new Vector3(2, 2, 2);
            Assert.AreEqual(1, CatchTriggerCheck.Check(new[] { trigger }).Failures);
            var floor = new GameObject("Floor").AddComponent<BoxCollider>();
            floor.transform.position = new Vector3(0, -0.75f, 0);
            floor.size = new Vector3(2, 0.1f, 2);
            Assert.AreEqual(0, CatchTriggerCheck.Check(new[] { trigger }).Failures);
            floor.isTrigger = true;
            Assert.AreEqual(1, CatchTriggerCheck.Check(new[] { trigger }).Failures);
            floor.isTrigger = false;
            floor.transform.position = new Vector3(0, -2, 0);
            Assert.AreEqual(1, CatchTriggerCheck.Check(new[] { trigger }).Failures);
        }

        [Test]
        public void DisabledLightsAreNamedAndBuildNoticeIsOncePerSession()
        {
            var light = new GameObject("Unused light").AddComponent<Light>();
            light.lightmapBakeType = LightmapBakeType.Realtime;
            light.enabled = false;
            Assert.AreEqual(1, DisabledLightCheck.Check(new[] { light }, true).Failures);
            light.lightmapBakeType = LightmapBakeType.Baked;
            StringAssert.Contains("Delete unused lights", DisabledLightCheck.Check(new[] { light }, false).Text);
            var id = Guid.NewGuid().ToString();
            Assert.IsTrue(UnbakedLightGuard.FirstDisabledNotice(id, "Unused light"));
            Assert.IsFalse(UnbakedLightGuard.FirstDisabledNotice(id, "Unused light"));
            SessionState.EraseBool($"AltspaceVRKit.DisabledLight:{id}:Unused light");
        }

        [Test]
        public void DestroyedObjectsAreSkippedAndScanContinues()
        {
            var removed = new GameObject("Removed").AddComponent<Animator>();
            var remaining = new GameObject("Remaining").AddComponent<Animator>();
            UnityEngine.Object.DestroyImmediate(removed.gameObject);
            var report = AnimatorControllerCheck.Check(new[] { removed, remaining });
            Assert.AreEqual(2, report.Skipped);
            StringAssert.Contains("destroyed or missing", report.Text);
            StringAssert.Contains("Remaining", report.Text);
        }

        [Test]
        public void ExistingMeshScansNameUnsupportedAndDestroyedRenderers()
        {
            var renderer = new GameObject("No mesh filter").AddComponent<MeshRenderer>();
            var removed = new GameObject("Removed renderer").AddComponent<MeshRenderer>();
            UnityEngine.Object.DestroyImmediate(removed.gameObject);
            var renderers = new[] { removed, renderer };
            StringAssert.Contains("No mesh filter", DuplicateMeshCheck.Report(renderers));
            StringAssert.Contains("destroyed or missing", TinyDetailCheck.Report(renderers, 10, 1, 1080, 60));
            var placement = AltspaceVRKit.ScenePlacement.PlacementCheck.Resting(new[] { renderer.transform },
                new AltspaceVRKit.ScenePlacement.MeshSurfaces(Array.Empty<MeshFilter>()), item => null);
            StringAssert.Contains("no MeshFilter", string.Join("\n", placement));
        }

        [TestCase(PrimitiveType.Cube, 2.5f)]
        [TestCase(PrimitiveType.Plane, 2.625f)]
        public void APointExactlyOnItsSupportHolds(PrimitiveType shape, float underside)
        {
            var support = GameObject.CreatePrimitive(shape).transform;
            support.position = new Vector3(0, 2.625f, 0);
            support.localScale = new Vector3(6, 0.25f, 4);
            var lamp = new GameObject("Lamp").transform;
            string Problems(float height) => string.Join("\n", AltspaceVRKit.ScenePlacement.PlacementCheck.Hung(new[]
            {
                new AltspaceVRKit.ScenePlacement.Hanging { Piece = lamp, Support = support, Points = new[] { new Vector3(0.3f, height, 0.4f) } },
            }));
            Assert.IsEmpty(Problems(underside));
            StringAssert.Contains("cm off", Problems(underside - 0.05f));
        }
    }
}
