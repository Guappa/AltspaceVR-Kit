using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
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
        // build-a-low-poly-landscape: the SDK's default far plane (the SDK's Docs/components/player-setup.md, Settings)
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
        const int ListedPerRule = 20;
        const string EditorOnlyTag = "EditorOnly";
        const string AndroidPlatform = "Android";

        sealed class Section
        {
            public string Rule;
            public List<string> Findings = new List<string>();
            public string Note;
            public string Unchecked;
        }

        [MenuItem(MenuRoot + "Check this scene against the kit's rules")]
        static void ReportFromMenu() => Debug.Log(Report());

        public static string Report()
        {
            var scene = SceneManager.GetActiveScene();
            var sections = new[] { FarScenery(scene), UnbakedLights(scene), WalkableColliders(scene), LightsPerObject(scene), TextureSizes(scene) };
            var report = new StringBuilder($"Kit rule report for {(string.IsNullOrEmpty(scene.path) ? scene.name : scene.path)}: " +
                                           "a check you chose to run. It reads the active scene only and changes nothing.\n");
            foreach (var section in sections.Where(section => section.Findings.Count > 0))
            {
                report.Append($"\n{section.Rule}: {section.Findings.Count} found.{(section.Note == null ? "" : " " + section.Note)}\n");
                foreach (var finding in section.Findings.Take(ListedPerRule)) report.Append($"- {finding}\n");
                if (section.Findings.Count > ListedPerRule) report.Append($"- and {section.Findings.Count - ListedPerRule} more of the same rule.\n");
            }
            var passed = sections.Where(section => section.Findings.Count == 0 && section.Unchecked == null).ToList();
            if (passed.Count > 0)
            {
                report.Append("\nPassed:\n");
                foreach (var section in passed) report.Append($"- {section.Rule}{(section.Note == null ? "" : ". " + section.Note)}\n");
            }
            var skipped = sections.Where(section => section.Unchecked != null).ToList();
            if (skipped.Count > 0)
            {
                report.Append("\nNot checked:\n");
                foreach (var section in skipped) report.Append($"- {section.Rule}: {section.Unchecked}\n");
            }
            return report.ToString();
        }

        static Section FarScenery(Scene scene)
        {
            var section = new Section { Rule = "Scenery past the far clipping plane" };
            var (farPlane, farSource) = FarPlane(scene);
            var walkable = Shipped<Collider>(scene).Where(IsWalkable).ToList();
            var spawns = Shipped<BS.BSSpawn>(scene).Where(spawn => spawn.enabled).ToList();
            var reachable = walkable.SelectMany(collider => TopCorners(collider.bounds)).Concat(spawns.SelectMany(SpawnPoints)).ToList();
            if (reachable.Count == 0)
            {
                section.Unchecked = "the scene has no active spawn and no walkable collider, so there is no player-reachable area to measure from. " +
                                    "Add a Spawn Point (the SDK's Easy Prefabs) or the walkable colliders, then run the report again.";
                return section;
            }
            section.Note = $"The far plane is {farPlane:F0} m, {farSource}. Where a player can be is approximated as the tops of " +
                           $"{walkable.Count} walkable colliders' bounds and {spawns.Count} spawns with their radius, so ground behind a fence " +
                           "counts as reachable, and each object is measured to the farthest corner of its bounds box.";
            var farthest = Shipped<Renderer>(scene).Where(renderer => renderer.enabled && (renderer is MeshRenderer || renderer is SkinnedMeshRenderer))
                .Select(renderer => (renderer, distance: Corners(renderer.bounds).Max(corner => reachable.Max(point => Vector3.Distance(point, corner)))))
                .Where(entry => entry.distance > farPlane)
                .OrderByDescending(entry => entry.distance);
            foreach (var (renderer, distance) in farthest)
                section.Findings.Add($"{ColliderRoles.PathOf(renderer.transform)}: reaches {distance:F0} m from where a player can be, past the {farPlane:F0} m far plane, " +
                                     "so it is sliced flat and pops as a player turns their head. Set the far value (y) of Scene Settings' clippingPlane " +
                                     $"to at least {Mathf.Ceil(distance):F0} m, or bring the object closer. Skill: build-a-low-poly-landscape.");
            return section;
        }

        static (float farPlane, string source) FarPlane(Scene scene)
        {
            var settings = Shipped<BS.BSSettings>(scene).FirstOrDefault(component => component.enabled);
            if (settings == null) return (DefaultFarPlane, "the SDK's default, as the scene has no active Scene Settings");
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
            var section = new Section { Rule = "Baked lights still needing a bake" };
            foreach (var light in Shipped<Light>(scene).Where(NeedsBake))
                section.Findings.Add($"{ColliderRoles.PathOf(light.transform)}: a Baked light with no bake (it was added or rebuilt since the last one), so the editor draws it " +
                                     "live with its shadows and the build guard ships it switched off, its light missing. Bake the scene, then run the report again. " +
                                     "Skill: light-a-world.");
            return section;
        }

        static Section WalkableColliders(Scene scene)
        {
            var section = new Section { Rule = "Walkable surfaces and collider roles" };
            var meshes = Shipped<Collider>(scene).Where(IsWalkable).OfType<MeshCollider>().ToList();
            if (meshes.Count > WalkableMeshColliders)
            {
                var ground = meshes.OrderByDescending(collider => collider.bounds.size.x * collider.bounds.size.z).First();
                foreach (var stray in ColliderRoles.StrayMeshColliders(meshes, ground))
                    section.Findings.Add($"{stray}: {meshes.Count} walkable mesh colliders where the kit keeps {WalkableMeshColliders} (an outdoor map's coarse ground, " +
                                         $"taken here to be the widest, {ColliderRoles.PathOf(ground.transform)}). A mesh catches feet on its steps and the app raycasts " +
                                         "against it constantly; floors, stairs and terraces walk on flat boxes or a slope plane. Skills: generate-geometry, " +
                                         "optimize-meshes-and-materials.");
            }
            foreach (var collider in Shipped<Collider>(scene))
            {
                if (!ColliderRoles.TryRoleOf(collider, out var role)) continue;
                var layer = collider.gameObject.layer;
                var expected = ColliderRoles.LayerOf(role);
                if (layer == expected) continue;
                var standing = ColliderRoles.Standable(layer) ? "players can stand and teleport onto it" : "nobody can stand or teleport onto it";
                section.Findings.Add($"{ColliderRoles.PathOf(collider.transform)}: a {role} collider on layer {layer} ({LayerMask.LayerToName(layer)}) where the {role} role's " +
                                     $"layer is {expected} ({LayerMask.LayerToName(expected)}), so {standing} and hands and bodies meet it as another role. Move it to " +
                                     $"layer {expected}, or rename it after the role it plays. Skill: place-furniture-and-props.");
            }
            return section;
        }

        static Section LightsPerObject(Scene scene)
        {
            var section = new Section
            {
                Rule = "Realtime lights per object on Quest",
                Note = $"Each Quest headset ({string.Join(" and ", QuestDevices.Select(device => device.name))}, a Platform Filter's low and high end) is " +
                       "counted on its own, with only the lights and objects that ship to it, and the worse one is named. A point or spot light counts when " +
                       "its position is within its range of an object's bounds (a spot's cone is not narrowed), and every directional light but that " +
                       "headset's main one counts on every object; renderers whose shaders are all unlit are skipped.",
            };
            var live = Shipped<Light>(scene)
                .Where(light => light.enabled && (light.lightmapBakeType != LightmapBakeType.Baked || NeedsBake(light)))
                .ToList();
            var devices = QuestDevices.Select(device => (device.name, device.lowEnd,
                                                         additional: AdditionalLights(live.Where(light => ShipsOnDevice(light, device.lowEnd)).ToList()))).ToList();
            foreach (var renderer in Shipped<Renderer>(scene).Where(renderer => renderer.enabled && IsLit(renderer)))
            {
                var (device, reaching) = devices.Where(entry => ShipsOnDevice(renderer, entry.lowEnd))
                    .Select(entry => (entry.name, reaching: entry.additional.Where(light => Reaches(light, renderer)).ToList()))
                    .OrderByDescending(entry => entry.reaching.Count)
                    .FirstOrDefault();
                if (reaching == null || reaching.Count <= QuestLightsPerObject) continue;
                section.Findings.Add($"{ColliderRoles.PathOf(renderer.transform)}: on {device}, reached by {reaching.Count} realtime lights ({string.Join(", ", reaching.Take(6).Select(light => light.name))}), " +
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

        static bool Reaches(Light light, Renderer renderer) =>
            (light.cullingMask & (1 << renderer.gameObject.layer)) != 0 &&
            (light.type == LightType.Directional || renderer.bounds.SqrDistance(light.transform.position) < light.range * light.range);

        static bool IsLit(Renderer renderer) =>
            renderer.sharedMaterials.Any(material => material != null && material.shader != null &&
                                                     material.shader.name.IndexOf("Unlit", StringComparison.OrdinalIgnoreCase) < 0);

        static Section TextureSizes(Scene scene)
        {
            var section = new Section
            {
                Rule = "Texture sizes on Quest",
                Note = "Textures are every asset the Quest bundle's objects reference, inactive objects included, followed through materials, terrain " +
                       "data and other assets, plus the skybox and the lightmaps; objects under EditorOnly or a Platform Filter without Android are left out.",
            };
            var assetUsers = new Dictionary<UnityEngine.Object, string>();
            foreach (var component in ShippedToQuestBundle(scene))
                foreach (var asset in ReferencedAssets(component))
                    if (!assetUsers.ContainsKey(asset)) assetUsers[asset] = $"on {ColliderRoles.PathOf(component.transform)}";
            if (RenderSettings.skybox != null && !assetUsers.ContainsKey(RenderSettings.skybox)) assetUsers[RenderSettings.skybox] = "the scene's skybox";
            foreach (var lightmap in LightmapSettings.lightmaps)
                foreach (var texture in new Texture[] { lightmap.lightmapColor, lightmap.lightmapDir, lightmap.shadowMask }.Where(texture => texture != null))
                    if (!assetUsers.ContainsKey(texture)) assetUsers[texture] = "a baked lightmap of the scene";
            var users = new Dictionary<Texture, string>();
            foreach (var pair in assetUsers)
                foreach (var texture in EditorUtility.CollectDependencies(new[] { pair.Key }).OfType<Texture>())
                    if (!users.ContainsKey(texture)) users[texture] = pair.Value;
            var oversized = new List<(string path, int size, string user)>();
            foreach (var pair in users)
            {
                var path = AssetDatabase.GetAssetPath(pair.Key);
                if (!(AssetImporter.GetAtPath(path) is TextureImporter importer)) continue;
                var android = importer.GetPlatformTextureSettings(AndroidPlatform);
                importer.GetSourceTextureWidthAndHeight(out var width, out var height);
                var size = Mathf.Min(android.overridden ? android.maxTextureSize : importer.maxTextureSize, Mathf.Max(width, height));
                if (size > QuestTextureSize) oversized.Add((path, size, pair.Value));
            }
            foreach (var (path, size, user) in oversized.OrderByDescending(entry => entry.size))
                section.Findings.Add($"{path} ({user}): {size} px on Quest, over the {QuestTextureSize} px the Builder's Android " +
                                     $"textures check warns about, so it takes memory and download the headset can't spare. Set its importer's Android Max Size to " +
                                     $"{QuestTextureSize} or less; {PlentyTextureSize} is plenty for most world textures. Skills: optimize-meshes-and-materials, build-for-each-device.");
            return section;
        }

        static bool IsWalkable(Collider collider) =>
            collider.enabled && !collider.isTrigger && collider.gameObject.layer != ColliderRoles.GrabbableLayer && ColliderRoles.Standable(collider.gameObject.layer);

        // what the world ships: active, and not under an EditorOnly object, which the Builder leaves out
        static IEnumerable<T> Shipped<T>(Scene scene) where T : Component =>
            scene.GetRootGameObjects().SelectMany(root => root.GetComponentsInChildren<T>(true))
                .Where(component => component.gameObject.activeInHierarchy && !UnderEditorOnly(component));

        static bool UnderEditorOnly(Component component) => component.GetComponentsInParent<Transform>(true).Any(step => step.CompareTag(EditorOnlyTag));

        // the Quest bundle holds inactive objects too, as a page or graph can switch them on
        static IEnumerable<Component> ShippedToQuestBundle(Scene scene) =>
            scene.GetRootGameObjects().SelectMany(root => root.GetComponentsInChildren<Component>(true))
                .Where(component => component != null && !UnderEditorOnly(component) && ShipsOnQuest(component));

        // assets only: a reference to a scene object would walk the hierarchy into objects the bundle leaves out
        static IEnumerable<UnityEngine.Object> ReferencedAssets(Component component)
        {
            using var serialized = new SerializedObject(component);
            var property = serialized.GetIterator();
            var assets = new List<UnityEngine.Object>();
            while (property.Next(true))
                if (property.propertyType == SerializedPropertyType.ObjectReference && property.name != "m_Script" &&
                    property.objectReferenceValue != null && EditorUtility.IsPersistent(property.objectReferenceValue))
                    assets.Add(property.objectReferenceValue);
            return assets;
        }

        // a Platform Filter without mobile anywhere above leaves the object out of the Quest bundle
        static bool ShipsOnQuest(Component component) =>
            component.GetComponentsInParent<BS.BSPlatformFilter>(true).All(filter => filter.includeOnMobile);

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
