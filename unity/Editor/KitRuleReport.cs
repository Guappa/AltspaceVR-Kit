using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using AltspaceVRKit.PageExport;
using AltspaceVRKit.SceneColliders;
using UnityEditor;
using UnityEngine;
using UnityEngine.SceneManagement;

namespace AltspaceVRKit.SceneChecks
{
    // A report a creator or agent chooses to run: it reads the active scene against the kit's skills and changes nothing,
    // so no build, Play mode or CI ever waits on it
    public static class KitRuleReport
    {
        const string MenuRoot = "Tools/AltspaceVR-Kit/";
        // build-a-landscape: the SDK's default far plane (the SDK's Docs/components/player-setup.md, Settings)
        const float DefaultFarPlane = 1500f;
        // light-a-world: Quest's extra lights per object (the SDK's Docs/reference/performance.md)
        const int QuestLightsPerObject = 4;
        // the filter's headset half splits Quest into low end (Quest 2 and older) and high end (Quest 3 and newer)
        static readonly (string name, bool lowEnd)[] QuestDevices = { ("Quest 2", true), ("Quest 3", false) };
        // optimize-meshes-and-materials: the Builder's Android textures warning (the SDK's Docs/reference/performance.md)
        const int QuestTextureSize = 2048;
        // optimize-meshes-and-materials: 1024 px is plenty for most world textures (measured on SDK 4.0.37)
        const int PlentyTextureSize = 1024;
        // optimize-meshes-and-materials and place-furniture-and-props: one coarse walkable-ground mesh per outdoor map
        const int WalkableMeshColliders = 1;
        // a long list buries the other rules, so each names this many and counts the rest
        const int ListedPerRule = 10;
        const string EditorOnlyTag = "EditorOnly";
        const string AndroidPlatform = "Android";
        static readonly (string name, bool android)[] Builds = { ("Quest", true), ("PC", false) };
        const string FarSceneryId = "far-scenery";
        const string UnbakedLightsId = "unbaked-lights";
        const string WalkableCollidersId = "walkable-colliders";
        const string LightsPerObjectId = "lights-per-object";
        const string TextureSizesId = "texture-sizes";
        const string ClickLayersId = "click-layers";
        const string RoomReflectionsId = "room-reflections";
        const string IndoorProbesId = "indoor-probes";
        const string ProbePicturesId = "probe-pictures";
        const string DefaultReflectionId = "default-reflection";
        static readonly string[] RuleIds = { FarSceneryId, UnbakedLightsId, WalkableCollidersId, LightsPerObjectId, TextureSizesId, ClickLayersId, RoomReflectionsId,
            IndoorProbesId, ProbePicturesId, DefaultReflectionId };
        // clicks look only at these layers (the SDK's Docs/building-in-unity/layers.md, Click), named by the SDK's Setup
        static readonly string[] ClickLayerNames = { "UI", "Menu" };
        const string ButtonKind = "button";

        sealed class Finding
        {
            public string Id;
            public string Text;
        }

        sealed class Section
        {
            public string Id;
            public string Rule;
            public List<Finding> Findings = new List<Finding>();
            public List<string> CheckInBuilder = new List<string>();
            public int Accepted;
            public string Note;
            public string Unchecked;

            public void Add(UnityEngine.Object target, string path, string detail) => Findings.Add(new Finding { Id = IdOf(target), Text = $"{path}: {detail}" });
        }

        [MenuItem(MenuRoot + "Check this scene against the kit's rules")]
        static void ReportFromMenu() => Debug.Log(Report());

        public static string Report()
        {
            var scene = SceneManager.GetActiveScene();
            GuardStatus.Write(scene, checkedNow: true);
            var sections = new[] { Inspect(FarScenery, scene), Inspect(UnbakedLights, scene), Inspect(WalkableColliders, scene),
                Inspect(LightsPerObject, scene), Inspect(TextureSizes, scene), Inspect(ClickLayers, scene),
                Inspect(RoomReflections, scene), Inspect(IndoorProbes, scene), Inspect(ProbePictures, scene), Inspect(DefaultReflection, scene) };
            var sceneGuid = SceneGuid(scene);
            var saved = !string.IsNullOrEmpty(sceneGuid);
            if (saved)
            {
                var accepted = AcceptedFindings.Load(sceneGuid);
                foreach (var section in sections) section.Accepted = section.Findings.RemoveAll(finding => accepted.Contains((section.Id, finding.Id)));
            }
            var report = new StringBuilder($"Kit rule report for {(saved ? scene.path : scene.name)}: " +
                                           "a check you chose to run. It reads the active scene only and changes nothing.\n");
            foreach (var section in sections.Where(section => section.Findings.Count > 0))
            {
                report.Append($"\n{section.Rule} ({section.Id}): {section.Findings.Count} found.{(section.Note == null ? "" : " " + section.Note)}\n");
                AppendCapped(report, section.Findings.Select(finding => saved ? $"{finding.Text} Accept id: {finding.Id}" : finding.Text).ToList());
                if (section.Accepted > 0) report.Append($"- Accepted: {section.Accepted}\n");
            }
            var toCheck = sections.Where(section => section.CheckInBuilder.Count > 0).ToList();
            if (toCheck.Count > 0)
            {
                report.Append("\nCheck in the Builder (the report can't measure these from their import settings, so they are not counted as found):\n");
                foreach (var section in toCheck)
                {
                    var unfound = section.Findings.Count == 0;
                    report.Append($"{section.Rule} ({section.Id}): incomplete, {section.CheckInBuilder.Count} to check in the Builder." +
                                  $"{(unfound && section.Note != null ? " " + section.Note : "")}{(unfound && section.Accepted > 0 ? $" Accepted: {section.Accepted}." : "")}\n");
                    AppendCapped(report, section.CheckInBuilder);
                }
            }
            var passed = sections.Where(section => section.Findings.Count == 0 && section.CheckInBuilder.Count == 0 && section.Unchecked == null).ToList();
            if (passed.Count > 0)
            {
                report.Append("\nPassed:\n");
                foreach (var section in passed)
                    report.Append($"- {section.Rule}{(section.Note == null ? "" : ". " + section.Note)}{(section.Accepted > 0 ? $" Accepted: {section.Accepted}." : "")}\n");
            }
            var skipped = sections.Where(section => section.Unchecked != null).ToList();
            if (skipped.Count > 0)
            {
                report.Append("\nNot checked:\n");
                foreach (var section in skipped) report.Append($"- {section.Rule}: {section.Unchecked}\n");
            }
            report.Append(saved
                ? $"\nTo mark a finding as intentional, call KitRuleReport.Accept(\"<rule id>\", \"<accept id>\", \"<reason>\") through MCP, with the id " +
                  "in the rule's heading and the accept id that ends the finding (or pass the object or asset itself); it then counts under that " +
                  $"rule's Accepted in this scene, kept in {AcceptedFindings.FilePath} for the world to commit.\n"
                : $"\n{UnsavedSceneAccept}\n");
            return report.ToString();
        }

        const string UnsavedSceneAccept = "Accepting a finding as intentional needs a saved scene, as an accepted finding is kept under the scene's asset. " +
                                          "Save the scene, then run the report again for the accept ids.";

        static Section Inspect(Func<Scene, Section> inspect, Scene scene)
        {
            try { return inspect(scene); }
            catch (MissingReferenceException error)
            {
                return new Section { Id = inspect.Method.Name, Rule = inspect.Method.Name,
                    Unchecked = $"An object was destroyed during this section: {error.Message}. Rerun it after edits settle; the other sections continue." };
            }
        }

        // the one write the report makes: a finding marked intentional, kept in the world's accepted list
        public static void Accept(string ruleId, UnityEngine.Object target, string reason)
        {
            var sceneGuid = AcceptingScene(ruleId);
            if (target == null)
                throw new ArgumentException("No object given. Pass the object or asset the finding names, or the accept id that ends its line in the report.", nameof(target));
            Record(ruleId, sceneGuid, target is Component component ? component.gameObject : target, reason);
        }

        public static void Accept(string ruleId, string acceptId, string reason)
        {
            var sceneGuid = AcceptingScene(ruleId);
            if (!GlobalObjectId.TryParse(acceptId, out var id))
                throw new ArgumentException($"\"{acceptId}\" is not an accept id. Copy the id after \"Accept id:\" at the end of the finding's line in the report.", nameof(acceptId));
            var target = GlobalObjectId.GlobalObjectIdentifierToObjectSlow(id);
            if (target == null)
                throw new ArgumentException($"\"{acceptId}\" names no object loaded in the editor, probably as the object was deleted or its scene is not open. " +
                                            "Open the scene, run the report again and copy the id from it.", nameof(acceptId));
            Record(ruleId, sceneGuid, target, reason);
        }

        static string AcceptingScene(string ruleId)
        {
            if (!RuleIds.Contains(ruleId))
                throw new ArgumentException($"\"{ruleId}\" is not a rule id of the kit's rule report ({string.Join(", ", RuleIds)}). " +
                                            "Copy the id in parentheses from the rule's heading in the report.", nameof(ruleId));
            var sceneGuid = SceneGuid(SceneManager.GetActiveScene());
            if (string.IsNullOrEmpty(sceneGuid)) throw new InvalidOperationException(UnsavedSceneAccept);
            return sceneGuid;
        }

        static void Record(string ruleId, string sceneGuid, UnityEngine.Object target, string reason) =>
            AcceptedFindings.Add(ruleId, sceneGuid, IdOf(target),
                                 target is GameObject gameObject ? ColliderRoles.PathOf(gameObject.transform) : AssetDatabase.GetAssetPath(target), reason);

        static string SceneGuid(Scene scene) => AssetDatabase.AssetPathToGUID(scene.path);

        // stable across sessions for a saved scene's objects and for assets, unlike a hierarchy path
        static string IdOf(UnityEngine.Object target) => GlobalObjectId.GetGlobalObjectIdSlow(target).ToString();

        static void AppendCapped(StringBuilder report, IReadOnlyList<string> lines)
        {
            foreach (var line in lines.Take(ListedPerRule)) report.Append($"- {line}\n");
            if (lines.Count > ListedPerRule) report.Append($"- and {lines.Count - ListedPerRule} more of the same rule.\n");
        }

        static Section FarScenery(Scene scene)
        {
            var section = new Section { Id = FarSceneryId, Rule = "Scenery past the far clipping plane" };
            var settings = Shipped<BS.BSSettings>(scene).Where(component => component.enabled).ToList();
            var walkable = Shipped<Collider>(scene).Where(IsWalkable).ToList();
            var spawns = Shipped<BS.BSSpawn>(scene).Where(spawn => spawn.enabled).ToList();
            var renderers = Shipped<Renderer>(scene).Where(renderer => renderer.enabled && (renderer is MeshRenderer || renderer is SkinnedMeshRenderer))
                .Select(renderer => (scenery: (Component)renderer, bounds: renderer.bounds));
            var scenery = renderers.Concat(ShippedTerrains(scene)).ToList();
            var measured = new List<string>();
            var unmeasured = new List<string>();
            var past = new Dictionary<Component, (float farthest, List<string> builds)>();
            foreach (var (build, android) in Builds)
            {
                var (farPlane, farSource) = FarPlane(settings.FirstOrDefault(component => ShipsInBuild(component, android)));
                var buildWalkable = walkable.Where(collider => ShipsInBuild(collider, android)).ToList();
                var buildSpawns = spawns.Where(spawn => ShipsInBuild(spawn, android)).ToList();
                var reachable = buildWalkable.SelectMany(collider => TopCorners(collider.bounds)).Concat(buildSpawns.SelectMany(SpawnPoints)).ToList();
                if (reachable.Count == 0)
                {
                    unmeasured.Add(build);
                    continue;
                }
                measured.Add($"the {build} build's far plane is {farPlane:F0} m, {farSource}, measured from {buildWalkable.Count} walkable colliders and {buildSpawns.Count} spawns");
                foreach (var (item, bounds) in scenery.Where(entry => ShipsInBuild(entry.scenery, android)))
                {
                    var distance = Corners(bounds).Max(corner => reachable.Max(point => Vector3.Distance(point, corner)));
                    if (distance <= farPlane) continue;
                    var entry = past.TryGetValue(item, out var found) ? found : (farthest: 0f, builds: new List<string>());
                    entry.builds.Add($"in the {build} build it reaches {distance:F0} m from where a player can be, past that build's {farPlane:F0} m far plane " +
                                     $"(raise it to at least {Mathf.Ceil(distance):F0} m)");
                    past[item] = (Mathf.Max(entry.farthest, distance), entry.builds);
                }
            }
            if (measured.Count == 0)
            {
                section.Unchecked = "no build ships an active spawn or a walkable collider, so there is no player-reachable area to measure from. " +
                                    "Add a Spawn Point (the SDK's Easy Prefabs) or the walkable colliders, then run the report again.";
                return section;
            }
            section.Note = $"Each build ({string.Join(" and ", Builds.Select(build => build.name))}) is measured on its own, with only the Scene Settings, " +
                           $"walkable colliders, spawns and scenery a Platform Filter ships to it: {string.Join("; ", measured)}. Where a player can be is " +
                           "approximated as the tops of walkable colliders' bounds and spawns with their radius, so ground behind a fence counts as reachable, " +
                           "and each object is measured to the farthest corner of its bounds box (a terrain's is its size from its position)." +
                           (unmeasured.Count == 0 ? "" : $" Not measured: the {string.Join(" and ", unmeasured)} build, which ships no active spawn and no walkable collider.");
            foreach (var pair in past.OrderByDescending(pair => pair.Value.farthest))
                section.Add(pair.Key.gameObject, ColliderRoles.PathOf(pair.Key.transform), $"{string.Join("; ", pair.Value.builds)}, so it is sliced flat and pops " +
                                     "as a player turns their head. Set the far value (y) of clippingPlane on the Scene Settings that ship to that build, " +
                                     "or bring the object closer. Skill: build-a-landscape.");
            return section;
        }

        static (float farPlane, string source) FarPlane(BS.BSSettings settings)
        {
            if (settings == null) return (DefaultFarPlane, "the SDK's default, as no active Scene Settings ships to it");
            using var serialized = new SerializedObject(settings);
            return (serialized.FindProperty("clippingPlane").vector2Value.y, $"set by Scene Settings on {ColliderRoles.PathOf(settings.transform)}");
        }

        static IEnumerable<Vector3> SpawnPoints(BS.BSSpawn spawn)
        {
            using var serialized = new SerializedObject(spawn);
            var radius = serialized.FindProperty("radius").floatValue;
            var centre = spawn.transform.position;
            return new[] { centre, centre + Vector3.left * radius, centre + Vector3.right * radius, centre + Vector3.forward * radius, centre + Vector3.back * radius };
        }

        // UnbakedLightGuard's rule: a Baked light only stops drawing live once a bake has marked it baked
        static bool NeedsBake(Light light) => light.enabled && light.lightmapBakeType == LightmapBakeType.Baked && !light.bakingOutput.isBaked;

        static Section UnbakedLights(Scene scene)
        {
            var section = new Section { Id = UnbakedLightsId, Rule = "Baked lights still needing a bake" };
            foreach (var light in Bundled<Light>(scene).Where(NeedsBake))
                section.Add(light.gameObject, ColliderRoles.PathOf(light.transform), "a Baked light with no bake (it was added or rebuilt since the last one), so the editor draws it " +
                                     "live with its shadows and the build guard ships it switched off, its light missing. Bake the scene, then run the report again. " +
                                     "Skill: light-a-world.");
            return section;
        }

        static Section WalkableColliders(Scene scene)
        {
            var section = new Section
            {
                Id = WalkableCollidersId,
                Rule = "Walkable surfaces and collider roles",
                Note = $"Walkable mesh colliders are counted per build ({string.Join(" and ", Builds.Select(build => build.name))}), with only the ones a Platform Filter ships to it.",
            };
            var walkableMeshes = Shipped<Collider>(scene).Where(IsWalkable).OfType<MeshCollider>().ToList();
            var strays = new Dictionary<MeshCollider, (string text, List<string> builds)>();
            foreach (var (build, android) in Builds)
            {
                var meshes = walkableMeshes.Where(collider => ShipsInBuild(collider, android)).ToList();
                if (meshes.Count <= WalkableMeshColliders) continue;
                var ground = meshes.OrderByDescending(collider => collider.bounds.size.x * collider.bounds.size.z).First();
                var described = meshes.Where(collider => collider != ground).Zip(ColliderRoles.StrayMeshColliders(meshes, ground), (collider, text) => (collider, text));
                foreach (var (stray, text) in described)
                {
                    if (!strays.ContainsKey(stray)) strays[stray] = (text, new List<string>());
                    strays[stray].builds.Add($"the {build} build's {meshes.Count} (its ground taken to be the widest, {ColliderRoles.PathOf(ground.transform)})");
                }
            }
            foreach (var pair in strays)
                section.Findings.Add(new Finding
                {
                    Id = IdOf(pair.Key.gameObject),
                    Text = $"{pair.Value.text}: one of {string.Join(" and ", pair.Value.builds)} walkable mesh colliders, where the kit keeps {WalkableMeshColliders} " +
                           "per build (an outdoor map's coarse ground). A mesh catches feet on its steps and the app raycasts against it constantly; floors, " +
                           "stairs and terraces walk on flat boxes or a slope plane. Skills: generate-geometry, optimize-meshes-and-materials.",
                });
            foreach (var collider in Shipped<Collider>(scene))
            {
                if (!ColliderRoles.TryRoleOf(collider, out var role)) continue;
                var layer = collider.gameObject.layer;
                var expected = ColliderRoles.LayerOf(role);
                if (layer == expected) continue;
                var standing = ColliderRoles.Standable(layer) ? "players can stand and teleport onto it" : "nobody can stand or teleport onto it";
                section.Add(collider.gameObject, ColliderRoles.PathOf(collider.transform), $"a {role} collider on layer {layer} ({LayerMask.LayerToName(layer)}) where the {role} role's " +
                                     $"layer is {expected} ({LayerMask.LayerToName(expected)}), so {standing} and hands and bodies meet it as another role. Move it to " +
                                     $"layer {expected}, or rename it after the role it plays. Skill: place-furniture-and-props.");
            }
            return section;
        }

        static Section LightsPerObject(Scene scene)
        {
            var section = new Section
            {
                Id = LightsPerObjectId,
                Rule = "Realtime lights per object on Quest",
                Note = $"Each Quest headset ({string.Join(" and ", QuestDevices.Select(device => device.name))}, a Platform Filter's low and high end) is " +
                       "counted on its own, with only the lights and objects that ship to it, and the worse one is named. A point or spot light counts when " +
                       "its position is within its range of an object's bounds (a spot's cone is not narrowed), and every directional light but that " +
                       "headset's main one counts on every object; renderers whose shaders are all unlit are skipped, and a terrain's bounds are its size from its position.",
            };
            var live = Shipped<Light>(scene)
                .Where(light => light.enabled && (light.lightmapBakeType != LightmapBakeType.Baked || NeedsBake(light)))
                .ToList();
            var devices = QuestDevices.Select(device => (device.name, device.lowEnd,
                                                         additional: AdditionalLights(live.Where(light => ShipsOnDevice(light, device.lowEnd)).ToList()))).ToList();
            var lit = Shipped<Renderer>(scene).Where(renderer => renderer.enabled && IsLit(renderer))
                .Select(renderer => (scenery: (Component)renderer, bounds: renderer.bounds))
                .Concat(ShippedTerrains(scene));
            foreach (var (item, bounds) in lit)
            {
                var (device, reaching) = devices.Where(entry => ShipsOnDevice(item, entry.lowEnd))
                    .Select(entry => (entry.name, reaching: entry.additional.Where(light => Reaches(light, item, bounds)).ToList()))
                    .OrderByDescending(entry => entry.reaching.Count)
                    .FirstOrDefault();
                if (reaching == null || reaching.Count <= QuestLightsPerObject) continue;
                section.Add(item.gameObject, ColliderRoles.PathOf(item.transform), $"on {device}, reached by {reaching.Count} realtime lights ({string.Join(", ", reaching.Take(6).Select(light => light.name))}), " +
                                     $"over Quest's {QuestLightsPerObject} per object, so Quest leaves some out and its light jumps as the chosen few change. Split it so " +
                                     $"no piece's bounds meets more than {QuestLightsPerObject}, shorten the lights' ranges, or bake them. Skill: light-a-world.");
            }
            return section;
        }

        static List<Light> AdditionalLights(List<Light> live)
        {
            var directional = live.Where(light => light.type == LightType.Directional).ToList();
            // URP's main light: the scene's sun when it is live, otherwise the brightest directional light
            var main = directional.Contains(RenderSettings.sun) ? RenderSettings.sun : directional.OrderByDescending(light => light.intensity).FirstOrDefault();
            return live.Where(light => light.type == LightType.Point || light.type == LightType.Spot || (light.type == LightType.Directional && light != main)).ToList();
        }

        static bool Reaches(Light light, Component item, Bounds bounds) =>
            (light.cullingMask & (1 << item.gameObject.layer)) != 0 &&
            (light.type == LightType.Directional || bounds.SqrDistance(light.transform.position) < light.range * light.range);

        static bool IsLit(Renderer renderer) =>
            renderer.sharedMaterials.Any(material => material != null && material.shader != null &&
                                                     material.shader.name.IndexOf("Unlit", StringComparison.OrdinalIgnoreCase) < 0);

        static Section TextureSizes(Scene scene)
        {
            var section = new Section
            {
                Id = TextureSizesId,
                Rule = "Texture sizes on Quest",
                Note = "Textures are every asset the Quest bundle's objects reference, inactive objects included, followed through materials, terrain " +
                       "data, prefab assets referenced outright (whole, as a Platform Filter strips only the scene's own objects) and other assets, plus the skybox and the lightmaps those objects use; objects under EditorOnly or a Platform Filter without " +
                       "Android are left out. Sizes are the Android import's: Unity's own when Android is the active build target, otherwise the source " +
                       "through the importer's Non-Power of 2 scaling, cubemap face layout and Android Max Size.",
            };
            var questComponents = ShippedToQuestBundle(scene).ToList();
            var assetUsers = new Dictionary<UnityEngine.Object, string>();
            foreach (var component in questComponents)
                CollectReferencedAssets(component, $"on {ColliderRoles.PathOf(component.transform)}", assetUsers);
            if (RenderSettings.skybox != null && !assetUsers.ContainsKey(RenderSettings.skybox)) assetUsers[RenderSettings.skybox] = "the scene's skybox";
            foreach (var texture in UsedLightmaps(questComponents))
                if (!assetUsers.ContainsKey(texture)) assetUsers[texture] = "a baked lightmap of the scene";
            var users = new Dictionary<Texture, string>();
            foreach (var pair in assetUsers)
                foreach (var texture in EditorUtility.CollectDependencies(new[] { pair.Key }).OfType<Texture>())
                    if (!users.ContainsKey(texture)) users[texture] = pair.Value;
            var oversized = new List<(Texture texture, string path, int size, string user)>();
            foreach (var pair in users)
            {
                var path = AssetDatabase.GetAssetPath(pair.Key);
                if (!(AssetImporter.GetAtPath(path) is TextureImporter importer)) continue;
                var size = QuestSize(pair.Key, importer);
                if (size == null)
                    section.CheckInBuilder.Add($"{path} ({pair.Value}): a {importer.textureShape} texture whose Quest size the report " +
                                               "can't work out from its import settings; the Builder's Android textures check measures it.");
                else if (size > QuestTextureSize) oversized.Add((pair.Key, path, size.Value, pair.Value));
            }
            foreach (var (texture, path, size, user) in oversized.OrderByDescending(entry => entry.size))
                section.Add(texture, path, $"{size} px on Quest ({user}), over the {QuestTextureSize} px the Builder's Android " +
                                  $"textures check warns about, so it takes memory and download the headset can't spare. Set its importer's Android Max Size to " +
                                  $"{QuestTextureSize} or less; {PlentyTextureSize} is plenty for most world textures. Skills: optimize-meshes-and-materials, build-for-each-device.");
            return section;
        }

        static Section ClickLayers(Scene scene)
        {
            var section = new Section
            {
                Id = ClickLayersId,
                Rule = "Page buttons on a layer clicks reach",
                Note = $"Every object marked for the page as a {ButtonKind} is checked: it, or one of its children, needs an enabled collider on " +
                       $"{string.Join(" or ", ClickLayerNames)}, as clicks look at no other layer.",
            };
            var clickLayers = ClickLayerNames.Select(LayerMask.NameToLayer).ToList();
            if (clickLayers.Contains(-1))
            {
                section.Unchecked = $"the project names no {string.Join(" or ", ClickLayerNames.Where(name => LayerMask.NameToLayer(name) < 0))} layer. " +
                                    "Run the SDK's Setup (its SDK layers and tags item), then run the report again.";
                return section;
            }
            // a marker is EditorOnly itself, so markers are found among every object and their marked parents checked as shipped
            var buttons = scene.GetRootGameObjects().SelectMany(root => root.GetComponentsInChildren<Transform>(true))
                .Where(marker => marker.parent != null && marker.name.StartsWith(SceneExport.MarkerPrefix, StringComparison.Ordinal) &&
                                 marker.name.Substring(SceneExport.MarkerPrefix.Length).Split(':')[0] == ButtonKind)
                .Select(marker => marker.parent)
                .Where(target => !UnderEditorOnly(target))
                .Distinct();
            foreach (var button in buttons)
            {
                var colliders = button.GetComponentsInChildren<Collider>(true).Where(collider => collider.enabled && !UnderEditorOnly(collider)).ToList();
                if (colliders.Any(collider => clickLayers.Contains(collider.gameObject.layer))) continue;
                var found = colliders.Count == 0
                    ? "it and its children hold no enabled collider"
                    : $"its colliders sit on {string.Join(", ", colliders.Select(collider => LayerMask.LayerToName(collider.gameObject.layer)).Distinct())}";
                section.Add(button.gameObject, ColliderRoles.PathOf(button), $"a page {ButtonKind}, but {found}, so a player's click never reaches the page. " +
                                                                            $"Put the collider the page listens on on {string.Join(" or ", ClickLayerNames)} " +
                                                                            "(the SDK's layers page, Click). Skill: write-the-page-script.");
            }
            return section;
        }

        static Section RoomReflections(Scene scene) => ReflectionSection(new Section
        {
            Id = RoomReflectionsId,
            Rule = "Glass, metal and polish mirroring the room they stand in",
            Note = "Read from material settings, a shader's own source and the probes' boxes, not from a picture. A Shader Graph shader without Metallic " +
                   "and Smoothness settings isn't seen as shiny, and indoors means a roof and three walls within 30 m.",
        }, RoomReflectionCheck.Surfaces(ShippedProbes(scene), ShippedMeshes(scene)));

        static Section IndoorProbes(Scene scene) => ReflectionSection(new Section { Id = IndoorProbesId, Rule = "Box projection on indoor reflection probes" },
            RoomReflectionCheck.IndoorBoxes(ShippedProbes(scene), ShippedMeshes(scene)));

        static Section ProbePictures(Scene scene) => ReflectionSection(new Section { Id = ProbePicturesId, Rule = "Reflection probes holding a picture" },
            RoomReflectionCheck.MissingPictures(ShippedProbes(scene)));

        static Section DefaultReflection(Scene scene) => ReflectionSection(new Section { Id = DefaultReflectionId, Rule = "The default reflection following the player's room" },
            RoomReflectionCheck.DefaultPicture(ShippedProbes(scene)));

        static Section ReflectionSection(Section section, IEnumerable<(Component target, string detail)> findings)
        {
            foreach (var (target, detail) in findings)
                section.Add(target.gameObject, ColliderRoles.PathOf(target.transform), $"{detail} Skill: light-a-world.");
            return section;
        }

        static List<ReflectionProbe> ShippedProbes(Scene scene) => Shipped<ReflectionProbe>(scene).Where(probe => probe.enabled).ToList();

        static List<Renderer> ShippedMeshes(Scene scene) =>
            Shipped<Renderer>(scene).Where(renderer => renderer.enabled && (renderer is MeshRenderer || renderer is SkinnedMeshRenderer)).ToList();

        // only the lightmaps the inspected scene's objects point at, as LightmapSettings also holds those of additively loaded scenes
        static IEnumerable<Texture> UsedLightmaps(IReadOnlyCollection<Component> components)
        {
            var lightmaps = LightmapSettings.lightmaps;
            return components.OfType<Renderer>().Select(renderer => renderer.lightmapIndex)
                .Concat(components.OfType<Terrain>().Select(terrain => terrain.lightmapIndex))
                .Where(index => index >= 0 && index < lightmaps.Length)
                .Distinct()
                .SelectMany(index => new Texture[] { lightmaps[index].lightmapColor, lightmaps[index].lightmapDir, lightmaps[index].shadowMask })
                .Where(texture => texture != null);
        }

        // the largest side as imported for Android, or null where the import's own conversion decides it
        static int? QuestSize(Texture texture, TextureImporter importer)
        {
            if (EditorUserBuildSettings.activeBuildTarget == BuildTarget.Android) return Mathf.Max(texture.width, texture.height);
            var android = importer.GetPlatformTextureSettings(AndroidPlatform);
            var maxSize = android.overridden ? android.maxTextureSize : importer.maxTextureSize;
            importer.GetSourceTextureWidthAndHeight(out var width, out var height);
            var largest = ImportedLargestSide(importer, width, height);
            return largest == null ? (int?)null : Mathf.Min(largest.Value, maxSize);
        }

        static int? ImportedLargestSide(TextureImporter importer, int width, int height)
        {
            if (importer.textureShape == TextureImporterShape.Texture2D)
                return Mathf.Max(ScaledToPowerOfTwo(width, importer.npotScale), ScaledToPowerOfTwo(height, importer.npotScale));
            if (importer.textureShape != TextureImporterShape.TextureCube) return null;
            if (importer.generateCubemap != TextureImporterGenerateCubemap.AutoCubemap && importer.generateCubemap != TextureImporterGenerateCubemap.FullCubemap) return null;
            var face = CubemapFace(width, height);
            return face == null ? (int?)null : ScaledToPowerOfTwo(face.Value, importer.npotScale);
        }

        // a strip of six faces or a cross of four by three; a latitude-longitude or sphere map's face size is the conversion's choice
        static int? CubemapFace(int width, int height)
        {
            int longer = Mathf.Max(width, height), shorter = Mathf.Min(width, height);
            if (longer == shorter * 6) return shorter;
            if (longer * 3 == shorter * 4) return longer / 4;
            return null;
        }

        static int ScaledToPowerOfTwo(int side, TextureImporterNPOTScale scale)
        {
            if (Mathf.IsPowerOfTwo(side)) return side;
            switch (scale)
            {
                case TextureImporterNPOTScale.ToNearest: return Mathf.ClosestPowerOfTwo(side);
                case TextureImporterNPOTScale.ToLarger: return Mathf.NextPowerOfTwo(side);
                case TextureImporterNPOTScale.ToSmaller: return Mathf.NextPowerOfTwo(side) / 2;
                default: return side;
            }
        }

        static bool IsWalkable(Collider collider) =>
            collider.enabled && !collider.isTrigger && collider.gameObject.layer != ColliderRoles.GrabbableLayer && ColliderRoles.Standable(collider.gameObject.layer);

        // what the world ships: active, and not under an EditorOnly object, which the Builder leaves out
        static IEnumerable<T> Shipped<T>(Scene scene) where T : Component =>
            Bundled<T>(scene).Where(component => component.gameObject.activeInHierarchy);

        // the bundle holds inactive objects too, as a page or graph can switch them on
        static IEnumerable<T> Bundled<T>(Scene scene) where T : Component =>
            scene.GetRootGameObjects().SelectMany(root => root.GetComponentsInChildren<T>(true))
                .Where(component => component != null && !UnderEditorOnly(component));

        static bool UnderEditorOnly(Component component) => component.GetComponentsInParent<Transform>(true).Any(step => step.CompareTag(EditorOnlyTag));

        static IEnumerable<Component> ShippedToQuestBundle(Scene scene) => Bundled<Component>(scene).Where(component => ShipsInBuild(component, true));

        static readonly HashSet<string> SkippedReferences = new HashSet<string> { "m_Script", "m_CorrespondingSourceObject", "m_PrefabInstance", "m_PrefabAsset" };

        // a scene object or a prefab's bookkeeping would walk into objects the bundle leaves out, while a prefab asset referenced outright ships whole
        static void CollectReferencedAssets(Component component, string user, Dictionary<UnityEngine.Object, string> assetUsers)
        {
            using var serialized = new SerializedObject(component);
            var property = serialized.GetIterator();
            while (property.Next(true))
            {
                if (property.propertyType != SerializedPropertyType.ObjectReference || SkippedReferences.Contains(property.name)) continue;
                var asset = property.objectReferenceValue;
                if (asset == null || !EditorUtility.IsPersistent(asset)) continue;
                var prefabPart = asset is GameObject gameObject ? gameObject : (asset as Component)?.gameObject;
                var shipped = prefabPart == null ? asset : prefabPart.transform.root.gameObject;
                if (assetUsers.ContainsKey(shipped)) continue;
                assetUsers[shipped] = prefabPart == null ? user : $"{user}, through the prefab {AssetDatabase.GetAssetPath(shipped)}";
            }
        }

        static IEnumerable<(Component scenery, Bounds bounds)> ShippedTerrains(Scene scene) =>
            Shipped<Terrain>(scene).Where(terrain => terrain.enabled && terrain.terrainData != null)
                .Select(terrain => (scenery: (Component)terrain, bounds: TerrainBounds(terrain)));

        static Bounds TerrainBounds(Terrain terrain)
        {
            var size = terrain.terrainData.size;
            return new Bounds(terrain.GetPosition() + size / 2f, size);
        }

        // a Platform Filter whose platform half leaves a platform out keeps the object out of that platform's bundle
        static bool ShipsInBuild(Component component, bool android) =>
            component.GetComponentsInParent<BS.BSPlatformFilter>(true).All(filter => BS.BSPlatformFilter.IsPlatformIncluded(android, filter.includeOnMobile, filter.includeOnDesktop));

        // a Quest player is always in a headset, so the filter's VR half applies too
        static bool ShipsOnDevice(Component component, bool lowEnd) =>
            component.GetComponentsInParent<BS.BSPlatformFilter>(true).All(filter => BS.BSPlatformFilter.ShouldShowOnDevice(
                true, true, lowEnd, filter.includeOnMobile, filter.includeOnDesktop, filter.includeInVR, filter.includeInNonVR,
                filter.includeOnLowEndMobile, filter.includeOnHighEndMobile));

        static IEnumerable<Vector3> TopCorners(Bounds bounds) => new[]
        {
            new Vector3(bounds.min.x, bounds.max.y, bounds.min.z), new Vector3(bounds.min.x, bounds.max.y, bounds.max.z),
            new Vector3(bounds.max.x, bounds.max.y, bounds.min.z), new Vector3(bounds.max.x, bounds.max.y, bounds.max.z),
        };

        static IEnumerable<Vector3> Corners(Bounds bounds) =>
            TopCorners(bounds).Concat(TopCorners(bounds).Select(corner => new Vector3(corner.x, bounds.min.y, corner.z)));
    }
}
