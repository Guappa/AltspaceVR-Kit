using BS;
using NUnit.Framework;
using UnityEditor;
using UnityEngine;
using UnityEngine.SceneManagement;

namespace AltspaceVRKit.SceneChecks.Tests
{
    public sealed class BSMaterialShaderCheckTests
    {
        Scene fixture;
        Scene previous;
        Material material;

        [SetUp]
        public void Open()
        {
            previous = SceneManager.GetActiveScene();
            fixture = FixtureScene.Open();
            SceneManager.SetActiveScene(fixture);
            material = new Material(Shader.Find("Hidden/InternalErrorShader")) { name = "Screen material" };
        }

        [TearDown]
        public void Close()
        {
            Object.DestroyImmediate(material);
            FixtureScene.Close(fixture, previous);
        }

        BSMaterial Screen(string name, string shader = "Unlit/Diffuse", string texture = "asset_browser_world")
        {
            var item = new GameObject(name);
            item.SetActive(false);
            item.AddComponent<MeshRenderer>().sharedMaterial = material;
            var component = item.AddComponent<BSMaterial>();
            using (var serialized = new SerializedObject(component))
            {
                serialized.FindProperty("shaderName").stringValue = shader;
                serialized.FindProperty("texture").stringValue = texture;
                serialized.ApplyModifiedPropertiesWithoutUndo();
            }
            return component;
        }

        [Test]
        public void BuiltInNamesComeFromSdkAndVersionedRules()
        {
            var rules = BSMaterialShaderCheck.LoadRules();
            var names = BSMaterialShaderCheck.ShaderNames(rules);
            Assert.IsNotEmpty(rules.sdkVersion);
            StringAssert.Contains("components/rendering.md", rules.docs);
            foreach (var name in rules.shipped) Assert.IsTrue(names.Contains(name), name);
            foreach (var name in rules.mobileFallback) Assert.IsTrue(names.Contains(name), name);
            Assert.IsFalse(names.Contains("World/Board"));
            Assert.IsFalse(names.Contains("BS/Mobile/Invented"));
        }

        [TestCase("World/Board", 1)]
        [TestCase("Universal Render Pipeline/Unlit", 1)]
        [TestCase("", 1)]
        [TestCase("Unlit/Diffuse", 0)]
        [TestCase("BS/Mobile/Unlit", 0)]
        public void ChecksEveryMaterialIncludingInactiveNonScreens(string shader, int failures)
        {
            var component = Screen("Material owner", shader, "");
            component.gameObject.SetActive(false);
            Assert.AreEqual(failures, BSMaterialShaderCheck.Check(new[] { component }, new Renderer[0], BSMaterialShaderCheck.LoadRules()).Failures);
        }

        [Test]
        public void SharedFramesFailButSharedScreensPassWithoutChangingTheScene()
        {
            var first = Screen("First screen");
            var second = Screen("Second screen");
            var frame = new GameObject("Frame").AddComponent<MeshRenderer>();
            frame.sharedMaterials = new[] { (Material)null, material };
            frame.gameObject.SetActive(false);
            var components = new[] { first, second };
            var renderers = new Renderer[] { first.GetComponent<MeshRenderer>(), second.GetComponent<MeshRenderer>(), frame };
            var rootCount = fixture.rootCount;
            var dirty = fixture.isDirty;
            var materialCount = Resources.FindObjectsOfTypeAll<Material>().Length;
            var report = BSMaterialShaderCheck.Check(components, renderers, BSMaterialShaderCheck.LoadRules());
            Assert.AreEqual(1, report.Failures);
            StringAssert.Contains("Frame", report.Text);
            StringAssert.Contains("separate material", report.Text);
            Assert.AreEqual(rootCount, fixture.rootCount);
            Assert.AreEqual(dirty, fixture.isDirty);
            Assert.AreEqual(materialCount, Resources.FindObjectsOfTypeAll<Material>().Length);
            Assert.AreSame(material, frame.sharedMaterials[1]);
            frame.sharedMaterials = new Material[0];
            Assert.AreEqual(0, BSMaterialShaderCheck.Check(components, renderers, BSMaterialShaderCheck.LoadRules()).Failures);
        }

        [Test]
        public void MissingDestroyedAndPartRenderersAreReportedAsSkipped()
        {
            var missing = Screen("Missing renderer");
            Object.DestroyImmediate(missing.GetComponent<MeshRenderer>());
            var part = Screen("Kit part");
            using (var serialized = new SerializedObject(part))
            {
                serialized.FindProperty("part").stringValue = "/Panel";
                serialized.ApplyModifiedPropertiesWithoutUndo();
            }
            var destroyed = Screen("Destroyed");
            Object.DestroyImmediate(destroyed.gameObject);
            var remaining = Screen("Unsupported shader", "World/Board");
            var report = BSMaterialShaderCheck.Check(new[] { missing, part, destroyed, remaining }, new Renderer[0], BSMaterialShaderCheck.LoadRules());
            Assert.AreEqual(3, report.Skipped);
            Assert.AreEqual(1, report.Failures);
            StringAssert.Contains("Missing renderer", report.Text);
            StringAssert.Contains("Kit part", report.Text);
            StringAssert.Contains("destroyed or missing", report.Text);
        }

        [Test]
        public void NamedBrowserScreensAndSecondarySlotsAreIncluded()
        {
            var screen = Screen("Browser screen", "Unlit/Diffuse", "asset_browser_panel");
            screen.GetComponent<MeshRenderer>().sharedMaterials = new[] { (Material)null, material };
            var frame = new GameObject("Browser frame").AddComponent<MeshRenderer>();
            frame.sharedMaterial = material;
            var report = BSMaterialShaderCheck.Check(new[] { screen }, new[] { frame }, BSMaterialShaderCheck.LoadRules());
            Assert.AreEqual(1, report.Failures);
            Assert.AreEqual(0, report.Skipped);
        }
    }
}
