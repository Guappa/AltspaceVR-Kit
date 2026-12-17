using System;
using System.Collections.Generic;
using NUnit.Framework;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;

namespace AltspaceVRKit.SceneChecks.Tests
{
    public sealed class DrawCallChecksTests
    {
        readonly List<UnityEngine.Object> assets = new List<UnityEngine.Object>();
        Scene fixtureScene;
        Scene previousScene;

        [SetUp]
        public void SetUp()
        {
            previousScene = SceneManager.GetActiveScene();
            fixtureScene = FixtureScene.Open();
        }

        [TearDown]
        public void TearDown()
        {
            FixtureScene.Close(fixtureScene, previousScene);
            foreach (var asset in assets) UnityEngine.Object.DestroyImmediate(asset);
            assets.Clear();
        }

        Mesh Triangle(float size = 1f)
        {
            var mesh = new Mesh
            {
                name = "fixture triangle",
                vertices = new[] { Vector3.zero, Vector3.right * size, Vector3.up * size },
                triangles = new[] { 0, 1, 2 },
                normals = new[] { Vector3.forward, Vector3.forward, Vector3.forward },
                uv = new[] { Vector2.zero, Vector2.right, Vector2.up },
            };
            mesh.RecalculateBounds();
            assets.Add(mesh);
            return mesh;
        }

        MeshRenderer Renderer(string name, Mesh mesh, params Material[] materials)
        {
            var holder = new GameObject(name);
            SceneManager.MoveGameObjectToScene(holder, fixtureScene);
            holder.AddComponent<MeshFilter>().sharedMesh = mesh;
            var renderer = holder.AddComponent<MeshRenderer>();
            renderer.sharedMaterials = materials;
            return renderer;
        }

        Material Material(Shader shader)
        {
            var material = new Material(shader);
            assets.Add(material);
            return material;
        }

        Shader MaterialShader(bool compatible = true)
        {
            var tintDeclaration = compatible ? "float4 _Tint;" : "";
            var looseTint = compatible ? "" : "float4 _Tint;";
            var shader = ShaderUtil.CreateShaderAsset($@"Shader ""Hidden/DrawCallFixture{compatible}"" {{
                Properties {{
                    _Tint (""Tint"", Color) = (1,1,1,1)
                    _Direction (""Direction"", Vector) = (0,0,0,0)
                    _Amount (""Amount"", Float) = 1
                    _Strength (""Strength"", Range(0,1)) = 1
                    _Index (""Index"", Integer) = 1
                    _Map (""Map"", 2D) = ""white"" {{}}
                }}
                SubShader {{ Pass {{
                    Name ""Fixture""
                    HLSLPROGRAM
                    #pragma target 3.5
                    #pragma vertex vert
                    #pragma fragment frag
                    #pragma multi_compile_local __ FIXTURE_TINT
                    #pragma multi_compile_local __ FIXTURE_DETAIL
                    cbuffer UnityPerMaterial {{
                        {tintDeclaration}
                        float4 _Direction;
                        float _Amount;
                        float _Strength;
                        int _Index;
                        float4 _Map_ST;
                    }};
                    {looseTint}
                    Texture2D _Map;
                    SamplerState sampler_Map;
                    float4 vert(float4 vertex : POSITION) : SV_POSITION {{ return vertex + _Direction; }}
                    float4 frag() : SV_Target {{ return _Tint * _Amount * _Strength * _Index * _Map.Sample(sampler_Map, _Map_ST.xy + _Map_ST.zw); }}
                    ENDHLSL
                }} }} }}");
            assets.Add(shader);
            Assert.IsFalse(ShaderUtil.ShaderHasError(shader), "The material fixture must compile before auditing it.");
            return shader;
        }

        [Test]
        public void DuplicateMeshesFindDistinctCopiesAndCountBuffersOncePerAsset()
        {
            var firstMesh = Triangle();
            var secondMesh = Triangle();
            var first = Renderer("first", firstMesh);
            var second = Renderer("second", secondMesh);
            var reused = Renderer("reused", firstMesh);
            second.transform.localScale = Vector3.one * 2f;
            var report = DuplicateMeshCheck.Report(new[] { first, second, reused });
            StringAssert.Contains("Duplicate groups: 1", report);
            StringAssert.Contains("2 distinct meshes", report);
            StringAssert.Contains("(1 copies)", report);
            StringAssert.Contains("first", report);
            StringAssert.Contains("second", report);
            StringAssert.Contains("reused", report);
            StringAssert.DoesNotContain("saving: 0 bytes", report);
            Assert.AreSame(firstMesh, first.GetComponent<MeshFilter>().sharedMesh);
            Assert.AreSame(secondMesh, second.GetComponent<MeshFilter>().sharedMesh);
        }

        [Test]
        public void RenderersWithoutAMeshFilterAreSkipped()
        {
            var particles = new GameObject("particles").AddComponent<ParticleSystem>().GetComponent<ParticleSystemRenderer>();
            var mesh = Triangle();
            var renderers = new Renderer[] { particles, Renderer("first", mesh), Renderer("second", mesh) };
            StringAssert.Contains("Duplicate groups: 0", DuplicateMeshCheck.Report(renderers));
            Assert.DoesNotThrow(() => TinyDetailCheck.Report(renderers, 10, 1, 1080, 60));
        }

        [Test]
        public void SharingOneMeshIsNotReportedAsDuplicateStorage()
        {
            var mesh = Triangle();
            StringAssert.Contains("Duplicate groups: 0", DuplicateMeshCheck.Report(new[] { Renderer("first", mesh), Renderer("second", mesh) }));
        }

        [TestCase("vertices")]
        [TestCase("triangles")]
        [TestCase("uv")]
        [TestCase("uv2")]
        [TestCase("normals")]
        [TestCase("submeshes")]
        public void DifferentContentIsNotAReusableDuplicate(string channel)
        {
            var firstMesh = Triangle();
            var secondMesh = Triangle();
            switch (channel)
            {
                case "vertices": secondMesh.vertices = new[] { Vector3.zero, Vector3.right * 2, Vector3.up }; break;
                case "triangles": secondMesh.triangles = new[] { 0, 2, 1 }; break;
                case "uv": secondMesh.uv = new[] { Vector2.zero, Vector2.one, Vector2.up }; break;
                case "uv2": secondMesh.uv2 = new[] { Vector2.zero, Vector2.right, Vector2.up }; break;
                case "normals": secondMesh.normals = new[] { Vector3.back, Vector3.back, Vector3.back }; break;
                case "submeshes": secondMesh.subMeshCount = 2; secondMesh.SetTriangles(Array.Empty<int>(), 1); break;
            }
            StringAssert.Contains("Duplicate groups: 0", DuplicateMeshCheck.Report(new[] { Renderer("first", firstMesh), Renderer("second", secondMesh) }));
        }

        [Test]
        public void NonReadableMeshesAreInspectedWithoutEnablingReadWrite()
        {
            var firstMesh = Triangle();
            var secondMesh = Triangle();
            firstMesh.UploadMeshData(true);
            secondMesh.UploadMeshData(true);
            var first = Renderer("first", firstMesh);
            var second = Renderer("second", secondMesh);
            var dirtyBefore = fixtureScene.isDirty;
            StringAssert.Contains("Duplicate groups: 1", DuplicateMeshCheck.Report(new[] { first, second }));
            StringAssert.Contains("tiny triangles: 1/1", TinyDetailCheck.Report(new[] { first, second }, 1000, 1, 1080, 60));
            Assert.IsFalse(firstMesh.isReadable);
            Assert.IsFalse(secondMesh.isReadable);
            Assert.AreEqual(dirtyBefore, fixtureScene.isDirty);
            Assert.IsTrue(first.enabled);
            Assert.IsTrue(second.enabled);
        }

        [TestCase(false)]
        [TestCase(true)]
        public void PropertyBlockOnRendererOrSlotIsReportedWithoutChangingMaterials(bool perSlot)
        {
            var material = Material(Shader.Find("Hidden/InternalErrorShader"));
            var renderer = Renderer("blocked", Triangle(), material);
            var block = new MaterialPropertyBlock();
            block.SetColor("_Color", Color.red);
            if (perSlot) renderer.SetPropertyBlock(block, 0);
            else renderer.SetPropertyBlock(block);
            var report = MaterialBatchingCheck.Report(new[] { renderer });
            StringAssert.Contains("MaterialPropertyBlock: 1 renderers incompatible", report);
            Assert.AreSame(material, renderer.sharedMaterial);
            Assert.IsTrue(renderer.HasPropertyBlock());
        }

        [TestCase(true)]
        [TestCase(false)]
        public void ShaderCompatibilityReportsTheCompiledCode(bool compatible)
        {
            var material = Material(MaterialShader(compatible));
            Assert.IsTrue(material.SetPass(0), "Compile the fixture's active pass before querying compatibility.");
            var renderer = Renderer("shader fixture", Triangle(), material);
            var dirtyBefore = EditorUtility.IsDirty(material);
            var report = MaterialBatchingCheck.Report(new[] { renderer });
            if (compatible) StringAssert.Contains("Shader compatibility: compatible (code 0, subshader 0)", report);
            else StringAssert.IsMatch(@"Shader compatibility: incompatible \(code -?[1-9]\d*, subshader 0\)", report);
            StringAssert.DoesNotContain("Shader compatibility: unknown", report);
            Assert.AreEqual(dirtyBefore, EditorUtility.IsDirty(material));
            Assert.AreSame(material, renderer.sharedMaterial);
        }

        [Test]
        public void MaterialsAreGroupedByShaderAndDistinctKeywordSets()
        {
            var shader = MaterialShader();
            var first = Material(shader);
            var second = Material(shader);
            var tinted = Material(shader);
            tinted.EnableKeyword("FIXTURE_TINT");
            var mesh = Triangle();
            var report = MaterialBatchingCheck.Report(new[]
            {
                Renderer("first", mesh, first), Renderer("second", mesh, second), Renderer("tinted", mesh, tinted), Renderer("reused", mesh, first),
            });
            StringAssert.Contains("3 materials, 1 shaders, 2 material keyword sets", report);
            StringAssert.Contains("MaterialPropertyBlock: 0", report);
            StringAssert.Contains("Identical material groups: 1", report);
            StringAssert.Contains("2 distinct materials with identical values", report);
        }

        [Test]
        public void IdenticalMaterialValuesMatchDespiteNamesAndKeywordOrderWithoutEditing()
        {
            var shader = MaterialShader();
            var first = Material(shader);
            first.name = "first material";
            first.EnableKeyword("FIXTURE_DETAIL");
            first.EnableKeyword("FIXTURE_TINT");
            var second = Material(shader);
            second.name = "second material";
            second.EnableKeyword("FIXTURE_TINT");
            second.EnableKeyword("FIXTURE_DETAIL");
            first.SetTexture("_Map", Texture2D.whiteTexture);
            second.SetTexture("_Map", Texture2D.whiteTexture);
            var mesh = Triangle();
            var firstRenderer = Renderer("first", mesh, first);
            var secondRenderer = Renderer("second", mesh, second);
            var reused = Renderer("reused", mesh, first);
            var dirtyBefore = fixtureScene.isDirty;
            var report = MaterialBatchingCheck.Report(new[] { firstRenderer, secondRenderer, reused });
            StringAssert.Contains("Identical material groups: 1", report);
            StringAssert.Contains("2 distinct materials with identical values", report);
            StringAssert.Contains("first material", report);
            StringAssert.Contains("second material", report);
            Assert.AreSame(first, firstRenderer.sharedMaterial);
            Assert.AreSame(second, secondRenderer.sharedMaterial);
            Assert.AreEqual(dirtyBefore, fixtureScene.isDirty);
        }

        [TestCase("shader")]
        [TestCase("keywords")]
        [TestCase("color")]
        [TestCase("vector")]
        [TestCase("float")]
        [TestCase("range")]
        [TestCase("integer")]
        [TestCase("texture")]
        [TestCase("texture scale")]
        [TestCase("texture offset")]
        [TestCase("render queue")]
        [TestCase("pass")]
        public void DifferentMaterialValuesAreNotGrouped(string difference)
        {
            var shader = MaterialShader();
            var first = Material(shader);
            var second = Material(shader);
            switch (difference)
            {
                case "shader": second.shader = MaterialShader(false); break;
                case "keywords": second.EnableKeyword("FIXTURE_TINT"); break;
                case "color": second.SetColor("_Tint", Color.red); break;
                case "vector": second.SetVector("_Direction", new Vector4(0.0000001f, 0, 0, 0)); break;
                case "float": second.SetFloat("_Amount", 2); break;
                case "range": second.SetFloat("_Strength", 0.5f); break;
                case "integer": second.SetInteger("_Index", 2); break;
                case "texture": second.SetTexture("_Map", Texture2D.blackTexture); break;
                case "texture scale": second.SetTextureScale("_Map", Vector2.one * 2); break;
                case "texture offset": second.SetTextureOffset("_Map", Vector2.one); break;
                case "render queue": second.renderQueue = 3000; break;
                case "pass": second.SetShaderPassEnabled("Fixture", false); break;
            }
            var mesh = Triangle();
            var report = MaterialBatchingCheck.Report(new[] { Renderer("first", mesh, first), Renderer("second", mesh, second) });
            StringAssert.Contains("Identical material groups: 0", report);
        }

        [Test]
        public void SharingOneMaterialDoesNotReportDuplicateMaterials()
        {
            var material = Material(MaterialShader());
            var mesh = Triangle();
            var report = MaterialBatchingCheck.Report(new[] { Renderer("first", mesh, material), Renderer("second", mesh, material) });
            StringAssert.Contains("1 materials, 1 shaders, 1 material keyword sets", report);
            StringAssert.Contains("Identical material groups: 0", report);
        }

        [Test]
        public void TinyDetailAppliesScaleAndDistanceAndRanksDenseBounds()
        {
            var mesh = Triangle(0.001f);
            var tiny = Renderer("tiny", mesh);
            var large = Renderer("large", mesh);
            large.transform.localScale = Vector3.one * 1000;
            var report = TinyDetailCheck.Report(new[] { large, tiny }, 10, 1, 1080, 60);
            StringAssert.Contains("tiny triangles: 1/1", report);
            StringAssert.Contains("dense tiny bounds", report);
            StringAssert.Contains("Offending renderers: 1", report);
            StringAssert.Contains("tiny:", report);
            StringAssert.DoesNotContain("large:", report);
            StringAssert.Contains("Offending renderers: 2", TinyDetailCheck.Report(new[] { large, tiny }, 1000, 1, 1080, 60));
        }

        [Test]
        public void TinyDetailHonoursSubmeshBaseVertex()
        {
            var mesh = Triangle();
            mesh.vertices = new[] { Vector3.zero, Vector3.right, Vector3.up, Vector3.zero, Vector3.right * 0.001f, Vector3.up * 0.001f };
            mesh.SetTriangles(new[] { 0, 1, 2 }, 0, true, 3);
            var report = TinyDetailCheck.Report(new[] { Renderer("offset", mesh) }, 10, 1, 1080, 60);
            StringAssert.Contains("tiny triangles: 1/1", report);
        }

        [Test]
        public void TinyDetailRejectsInvalidViewingConditions()
        {
            var renderers = new[] { Renderer("fixture", Triangle()) };
            Assert.Throws<ArgumentOutOfRangeException>(() => TinyDetailCheck.Report(renderers, 0, 1, 1080, 60));
            Assert.Throws<ArgumentOutOfRangeException>(() => TinyDetailCheck.Report(renderers, 10, float.NaN, 1080, 60));
            Assert.Throws<ArgumentOutOfRangeException>(() => TinyDetailCheck.Report(renderers, 10, 1, 1080, 180));
        }

        [Test]
        public void OpenSceneAuditIncludesInactiveRenderersAndExcludesEditorOnly()
        {
            var material = Material(Shader.Find("Hidden/InternalErrorShader"));
            var block = new MaterialPropertyBlock();
            block.SetFloat("_Value", 1);
            var included = Renderer("draw-call-inactive-fixture", Triangle(), material);
            included.SetPropertyBlock(block);
            included.gameObject.SetActive(false);
            var excluded = Renderer("draw-call-editor-only-fixture", Triangle(), material);
            var parent = new GameObject("editor-only parent") { tag = "EditorOnly" };
            SceneManager.MoveGameObjectToScene(parent, fixtureScene);
            excluded.transform.SetParent(parent.transform);
            excluded.SetPropertyBlock(block);
            var report = MaterialBatchingCheck.Report();
            StringAssert.Contains("draw-call-inactive-fixture", report);
            StringAssert.DoesNotContain("draw-call-editor-only-fixture", report);
        }
    }
}
