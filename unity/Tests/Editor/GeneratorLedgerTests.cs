using System.IO;
using System.Text.RegularExpressions;
using AltspaceVRKit.Generators;
using NUnit.Framework;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEngine.TestTools;

namespace AltspaceVRKit.SceneChecks.Tests
{
    public sealed class GeneratorLedgerTests
    {
        const string Generator = "KitLedgerFixture";
        const string LedgerFile = "ProjectSettings/AltspaceVRKitGenerators/" + Generator + ".json";
        const string SceneFile = "Assets/KitLedgerFixture.unity";

        Scene fixture;
        Scene previous;
        bool agentRun;
        string pageFile;
        Transform root;
        Transform bench;

        [SetUp]
        public void Open()
        {
            agentRun = EditorPrefs.GetBool(GeneratorLedger.AgentRunPreference, false);
            EditorPrefs.SetBool(GeneratorLedger.AgentRunPreference, true);
            pageFile = File.Exists(KitSwitches.PageFile) ? File.ReadAllText(KitSwitches.PageFile) : null;
            SetHandEditGuard(true);
            previous = SceneManager.GetActiveScene();
            fixture = FixtureScene.Open();
            SceneManager.SetActiveScene(fixture);
            EditorSceneManager.SaveScene(fixture, SceneFile);
            root = new GameObject("Kit ledger room").transform;
            bench = new GameObject("Bench").transform;
            bench.SetParent(root, false);
            GeneratorLedger.Record(Generator, root);
        }

        [TearDown]
        public void Close()
        {
            FixtureScene.Close(fixture, previous);
            AssetDatabase.DeleteAsset(SceneFile);
            File.Delete(LedgerFile);
            EditorPrefs.SetBool(GeneratorLedger.AgentRunPreference, agentRun);
            if (pageFile == null) File.Delete(KitSwitches.PageFile);
            else File.WriteAllText(KitSwitches.PageFile, pageFile);
        }

        // the world's own setting wins, so the tests hold on a computer whose switches file turns the guard off
        static void SetHandEditGuard(bool on)
        {
            Directory.CreateDirectory(Path.GetDirectoryName(KitSwitches.PageFile));
            File.WriteAllText(KitSwitches.PageFile, "{ \"altspacevr-kit\": { \"handEditGuard\": " + (on ? "true" : "false") + " } }");
        }

        [TestCase(true)]
        [TestCase(false)]
        public void AnEditAfterTheChoiceStopsTheNextRun(bool adopt)
        {
            bench.localPosition = Vector3.right;
            if (adopt) GeneratorLedger.Adopt(Generator, root);
            else GeneratorLedger.Undo(Generator, root);
            bench.localPosition = 2 * Vector3.right;
            LogAssert.Expect(LogType.Error, new Regex("GENERATOR STOPPED(.|\n)*edited Kit ledger room/Bench"));
            Assert.IsFalse(GeneratorLedger.Guard(Generator, root));
            Assert.AreEqual(2 * Vector3.right, root.Find("Bench").localPosition);
        }

        [Test]
        public void ARunGoesOnOverHandEditsWithTheSwitchOff()
        {
            SetHandEditGuard(false);
            bench.localPosition = Vector3.right;
            LogAssert.Expect(LogType.Warning, new Regex("GENERATOR REBUILDS OVER HAND EDITS(.|\n)*edited Kit ledger room/Bench"));
            Assert.IsTrue(GeneratorLedger.Guard(Generator, root));
        }

        [Test]
        public void AChoiceClearsItsObjectAndHoldsThroughAnInterruptedRun()
        {
            bench.localPosition = Vector3.right;
            GeneratorLedger.Undo(Generator, root);
            Assert.IsTrue(GeneratorLedger.Guard(Generator, root));
            Assert.IsTrue(root.Find("Bench") == null);
            Assert.IsTrue(GeneratorLedger.Guard(Generator, root));
        }
    }
}
