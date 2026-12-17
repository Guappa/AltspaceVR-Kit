using System;
using System.Linq;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.SceneManagement;

namespace AltspaceVRKit.SceneChecks.Tests
{
    public sealed class SpawnFloorCheckTests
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

        BoxCollider Floor()
        {
            var holder = new GameObject("spawn floor fixture");
            SceneManager.MoveGameObjectToScene(holder, fixtureScene);
            holder.transform.position = new Vector3(0, -0.5f, 0);
            return holder.AddComponent<BoxCollider>();
        }

        GameObject Spawn(Vector3 position)
        {
            var type = AppDomain.CurrentDomain.GetAssemblies().Select(assembly => assembly.GetType("BS.BSSpawn"))
                .FirstOrDefault(candidate => candidate != null);
            Assert.IsNotNull(type, "Install the Creator SDK before running spawn discovery tests.");
            var holder = new GameObject("authored spawn fixture");
            SceneManager.MoveGameObjectToScene(holder, fixtureScene);
            holder.transform.position = position;
            holder.AddComponent(type);
            return holder;
        }

        [Test]
        public void SpawnOverBoxPassesWithoutChangingScene()
        {
            var position = new Vector3(3, 0, 4);
            Floor().transform.position += position;
            Spawn(position);
            var dirty = fixtureScene.isDirty;
            var report = SpawnFloorCheck.Check(fixtureScene);
            Assert.AreEqual(0, report.Failures);
            StringAssert.Contains("ok: spawn authored spawn fixture", report.Text);
            StringAssert.DoesNotContain("spawn origin", report.Text);
            StringAssert.Contains("SpawnPoint set by page script", report.Text);
            Assert.AreEqual(dirty, fixtureScene.isDirty);
        }

        [Test]
        public void SpawnOverNothingFails()
        {
            Spawn(new Vector3(3, 0, 4));
            var report = SpawnFloorCheck.Check(fixtureScene);
            Assert.AreEqual(1, report.Failures);
            StringAssert.Contains("no floor under spawn authored spawn fixture", report.Text);
            StringAssert.Contains("players fall", report.Text);
        }

        [Test]
        public void SpawnOverTriggerFails()
        {
            Floor().isTrigger = true;
            Spawn(Vector3.zero);
            Assert.AreEqual(1, SpawnFloorCheck.Check(fixtureScene).Failures);
        }

        [Test]
        public void ChecksEveryActiveSpawnAndSkipsInactiveSpawns()
        {
            Floor();
            Spawn(Vector3.zero);
            Spawn(new Vector3(3, 0, 4));
            Spawn(new Vector3(8, 0, 9)).SetActive(false);
            Assert.AreEqual(1, SpawnFloorCheck.Check(fixtureScene).Failures);
        }

        [Test]
        public void UsesOriginWhenNoSpawnIsAuthored()
        {
            Floor();
            var report = SpawnFloorCheck.Check(fixtureScene);
            Assert.AreEqual(0, report.Failures);
            StringAssert.Contains("ok: spawn origin", report.Text);
        }

        [TestCase(5)]
        [TestCase(14)]
        [TestCase(22)]
        public void NonStandableLayerFails(int layer)
        {
            Floor().gameObject.layer = layer;
            Assert.AreEqual(1, SpawnFloorCheck.Check(fixtureScene).Failures);
        }

        [Test]
        public void DistantFloorFails()
        {
            Floor().transform.position = Vector3.down * 2;
            Assert.AreEqual(1, SpawnFloorCheck.Check(fixtureScene).Failures);
        }

        [Test]
        public void EditorOnlyFloorFails()
        {
            Floor().gameObject.tag = "EditorOnly";
            Assert.AreEqual(1, SpawnFloorCheck.Check(fixtureScene).Failures);
        }
    }
}
