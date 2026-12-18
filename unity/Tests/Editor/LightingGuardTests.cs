using NUnit.Framework;
using UnityEditor;
using UnityEngine;
using UnityEngine.SceneManagement;

namespace AltspaceVRKit.SceneChecks.Tests
{
    public sealed class LightingGuardTests
    {
        Scene fixtureScene;
        Scene previousScene;

        [SetUp]
        public void SetUp()
        {
            previousScene = SceneManager.GetActiveScene();
            fixtureScene = FixtureScene.Open();
        }

        [TearDown]
        public void TearDown() => FixtureScene.Close(fixtureScene, previousScene);

        GameObject BakedCube(string name)
        {
            var cube = GameObject.CreatePrimitive(PrimitiveType.Cube);
            cube.name = name;
            SceneManager.MoveGameObjectToScene(cube, fixtureScene);
            GameObjectUtility.SetStaticEditorFlags(cube, StaticEditorFlags.ContributeGI);
            return cube;
        }

        [Test]
        public void MovingABakedObjectMakesTheBakeStale()
        {
            var sign = BakedCube("sign");
            var baked = BakeRecord.Snapshot(fixtureScene);
            sign.transform.position += new Vector3(0.05f, 0, 0);
            CollectionAssert.AreEqual(new[] { "moved or changed: sign" }, BakeRecord.Changes(baked, BakeRecord.Snapshot(fixtureScene)));
        }

        [Test]
        public void TurningEitherWayIsAChange()
        {
            var sign = BakedCube("sign");
            sign.transform.rotation = Quaternion.Euler(0, 30, 0);
            var baked = BakeRecord.Snapshot(fixtureScene);
            sign.transform.rotation = Quaternion.Euler(0, -30, 0);
            Assert.AreEqual(1, BakeRecord.Changes(baked, BakeRecord.Snapshot(fixtureScene)).Count);
        }

        [Test]
        public void FloatNoiseIsNotAMove()
        {
            var sign = BakedCube("sign");
            var baked = BakeRecord.Snapshot(fixtureScene);
            sign.transform.position += new Vector3(0.0004f, 0, 0);
            CollectionAssert.IsEmpty(BakeRecord.Changes(baked, BakeRecord.Snapshot(fixtureScene)));
        }

        [Test]
        public void AddedRemovedAndUnbakedObjectsAreTold()
        {
            var old = BakedCube("old stand");
            var baked = BakeRecord.Snapshot(fixtureScene);
            Object.DestroyImmediate(old);
            BakedCube("new stand");
            var moving = GameObject.CreatePrimitive(PrimitiveType.Cube);
            SceneManager.MoveGameObjectToScene(moving, fixtureScene);
            CollectionAssert.AreEquivalent(new[] { "new since the bake: new stand", "gone since the bake: old stand" },
                BakeRecord.Changes(baked, BakeRecord.Snapshot(fixtureScene)));
        }

        [Test]
        public void ABakedLightChangingIsAChange()
        {
            var holder = new GameObject("lamp");
            SceneManager.MoveGameObjectToScene(holder, fixtureScene);
            var lamp = holder.AddComponent<Light>();
            lamp.lightmapBakeType = LightmapBakeType.Baked;
            var baked = BakeRecord.Snapshot(fixtureScene);
            lamp.intensity += 1;
            CollectionAssert.AreEqual(new[] { "moved or changed: lamp (light)" }, BakeRecord.Changes(baked, BakeRecord.Snapshot(fixtureScene)));
        }

        [Test]
        public void AnUnbakedSceneHasNoBakerToMismatch()
        {
            BakedCube("sign");
            Assert.IsFalse(LightingSetup.Lightmapped(fixtureScene));
            Assert.IsFalse(LightingSetup.BakedWithBakery(fixtureScene));
        }
    }
}
