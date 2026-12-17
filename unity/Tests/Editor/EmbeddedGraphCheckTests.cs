using System.Collections.Generic;
using NUnit.Framework;
using Unity.VisualScripting;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;

namespace AltspaceVRKit.SceneChecks.Tests
{
    public sealed class EmbeddedGraphCheckTests
    {
        readonly List<UnityEngine.Object> assets = new List<UnityEngine.Object>();
        Scene fixtureScene;
        Scene previousScene;

        [SetUp]
        public void SetUp()
        {
            previousScene = SceneManager.GetActiveScene();
            fixtureScene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Additive);
        }

        [TearDown]
        public void TearDown()
        {
            EditorSceneManager.CloseScene(fixtureScene, true);
            if (previousScene.IsValid() && previousScene.isLoaded) SceneManager.SetActiveScene(previousScene);
            foreach (var asset in assets) UnityEngine.Object.DestroyImmediate(asset);
            assets.Clear();
        }

        T Machine<T>(string name) where T : Component
        {
            var holder = new GameObject(name);
            SceneManager.MoveGameObjectToScene(holder, fixtureScene);
            holder.SetActive(false);
            return holder.AddComponent<T>();
        }

        ScriptMachine Script(string name, FlowGraph graph)
        {
            var machine = Machine<ScriptMachine>(name);
            machine.nest.SwitchToEmbed(graph);
            return machine;
        }

        FlowGraph Graph()
        {
            var graph = new FlowGraph();
            graph.units.Add(new Literal(typeof(int), 42));
            return graph;
        }

        [Test]
        public void IdenticalEmbeddedCopiesFormOneGroupWithoutEditingMachines()
        {
            var graph = Graph();
            var copy = graph.CloneViaSerialization();
            var first = Script("first embedded fixture", graph);
            var second = Script("second embedded fixture", copy);
            var before = graph.Serialize();
            var dirtyBefore = fixtureScene.isDirty;
            var report = EmbeddedGraphCheck.Report(new[] { first, second, first });
            StringAssert.Contains("Duplicate embedded graph groups: 1", report);
            StringAssert.Contains("2 machines. Share one ScriptGraphAsset", report);
            StringAssert.Contains("first embedded fixture", report);
            StringAssert.Contains("second embedded fixture", report);
            StringAssert.Contains("rules/WORLD.md#rules", report);
            StringAssert.Contains("embedded machines: 2; graph-asset machines: 0", report);
            Assert.AreSame(graph, first.nest.embed);
            Assert.AreSame(copy, second.nest.embed);
            Assert.AreEqual(GraphSource.Embed, first.nest.source);
            Assert.AreEqual(before.json, graph.Serialize().json);
            Assert.AreEqual(dirtyBefore, fixtureScene.isDirty);
            Assert.AreEqual(report, EmbeddedGraphCheck.Report(new[] { second, first }));
        }

        [Test]
        public void DifferentEmbeddedContentDoesNotMatch()
        {
            var graph = Graph();
            var copy = graph.CloneViaSerialization();
            copy.variables.Set("amount", 12);
            var report = EmbeddedGraphCheck.Report(new[] { Script("first", graph), Script("different", copy) });
            StringAssert.Contains("Duplicate embedded graph groups: 0", report);
            StringAssert.Contains("embedded machines: 2", report);
        }

        [TestCase(false)]
        [TestCase(true)]
        public void ReferenceIdentityIsPartOfGraphContent(bool sameReference)
        {
            var first = Script("first", Graph());
            first.nest.embed.variables.Set("target", first.gameObject);
            var copy = first.nest.embed.CloneViaSerialization();
            var second = Script("second", copy);
            if (!sameReference) copy.variables.Set("target", second.gameObject);
            var report = EmbeddedGraphCheck.Report(new[] { first, second });
            StringAssert.Contains($"Duplicate embedded graph groups: {(sameReference ? 1 : 0)}", report);
        }

        [TestCase(false)]
        [TestCase(true)]
        public void SharedGraphAssetsAreCountedButNotFlagged(bool stateGraph)
        {
            Component first, second;
            if (stateGraph)
            {
                var asset = ScriptableObject.CreateInstance<StateGraphAsset>();
                assets.Add(asset);
                var firstState = Machine<StateMachine>("first state");
                var secondState = Machine<StateMachine>("second state");
                firstState.nest.SwitchToMacro(asset);
                secondState.nest.SwitchToMacro(asset);
                first = firstState;
                second = secondState;
            }
            else
            {
                var asset = ScriptableObject.CreateInstance<ScriptGraphAsset>();
                assets.Add(asset);
                var firstScript = Machine<ScriptMachine>("first script");
                var secondScript = Machine<ScriptMachine>("second script");
                firstScript.nest.SwitchToMacro(asset);
                secondScript.nest.SwitchToMacro(asset);
                first = firstScript;
                second = secondScript;
            }
            var report = EmbeddedGraphCheck.Report(new[] { first, second });
            StringAssert.Contains("Duplicate embedded graph groups: 0", report);
            StringAssert.Contains("embedded machines: 0; graph-asset machines: 2", report);
        }

        [Test]
        public void StateGraphCopiesAreGrouped()
        {
            var graph = new StateGraph();
            graph.states.Add(new FlowState());
            var first = Machine<StateMachine>("first state");
            var second = Machine<StateMachine>("second state");
            first.nest.SwitchToEmbed(graph);
            second.nest.SwitchToEmbed(graph.CloneViaSerialization());
            var report = EmbeddedGraphCheck.Report(new[] { first, second });
            StringAssert.Contains("Duplicate embedded graph groups: 1", report);
            StringAssert.Contains("Share one StateGraphAsset", report);
        }

        [Test]
        public void OpenSceneReportIncludesInactiveMachinesAndExcludesEditorOnlyHierarchies()
        {
            var graph = Graph();
            Script("embedded-inactive-first-fixture", graph);
            Script("embedded-inactive-second-fixture", graph.CloneViaSerialization());
            var excluded = Script("embedded-editor-only-fixture", graph.CloneViaSerialization());
            var parent = new GameObject("editor-only parent") { tag = "EditorOnly" };
            SceneManager.MoveGameObjectToScene(parent, fixtureScene);
            excluded.transform.SetParent(parent.transform);
            var report = EmbeddedGraphCheck.Report();
            StringAssert.Contains("embedded-inactive-first-fixture", report);
            StringAssert.Contains("embedded-inactive-second-fixture", report);
            StringAssert.DoesNotContain("embedded-editor-only-fixture", report);
        }
    }
}
