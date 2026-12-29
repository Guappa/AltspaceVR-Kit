using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text.RegularExpressions;
using AltspaceVRKit.Environments;
using AltspaceVRKit.ScenePlacement;
using UnityEditor;
using UnityEngine;
using UnityEngine.Rendering;

namespace AltspaceVRKit.SceneChecks
{
    // Finds glass, metal and polished surfaces that mirror another place than the one they stand in, and the probes and
    // default picture that cause it.
    public static class RoomReflectionCheck
    {
        // rougher than this a surface that isn't metal shows no picture a player could recognise
        const float ShinySmoothness = 0.6f;
        const float MostlyMetal = 0.5f;
        // only pieces this long count as walls and roofs, so a cabinet round a glass pane doesn't make a room of its own
        const float ShortestWall = 2.4f;
        // a sky dome lies further off than any wall or roof
        const float FarthestWall = 30f;
        // one side may be open: a wide doorway, a shop front
        const int WallsOfARoom = 3;
        static readonly Vector3[] Sides = { Vector3.left, Vector3.right, Vector3.forward, Vector3.back };
        static readonly Regex ReadsReflections = new Regex(@"unity_SpecCube|GlossyEnvironmentReflection|_GlossyEnvironmentCubeMap");

        // each kind of finding is a rule of its own, so accepting one on a probe never hides another
        public static IEnumerable<(Component target, string detail)> Surfaces(IReadOnlyCollection<ReflectionProbe> probes, IReadOnlyCollection<Renderer> renderers)
        {
            // an editor in the background keeps the probes it had before
            ReflectionProbe.UpdateCachedState();
            var walls = Walls(renderers);
            var outdoors = new HashSet<ReflectionProbe>(probes.Where(probe => !IsIndoors(walls, probe.transform.position)));
            var shaders = new Dictionary<Shader, bool>();
            foreach (var renderer in renderers.Where(renderer => renderer.sharedMaterials.Any(material => Mirrors(material, shaders))))
            {
                var problem = WrongPicture(renderer, probes, outdoors, walls);
                if (problem != null) yield return (renderer, problem);
            }
        }

        public static IEnumerable<(Component target, string detail)> IndoorBoxes(IReadOnlyCollection<ReflectionProbe> probes, IReadOnlyCollection<Renderer> renderers)
        {
            var plain = probes.Where(probe => !probe.boxProjection).ToList();
            if (plain.Count == 0) yield break;
            var walls = Walls(renderers);
            foreach (var probe in plain.Where(probe => IsIndoors(walls, probe.transform.position)))
                yield return (probe, "stands indoors with Box Projection off, so reflections slide along with the player instead of staying on the walls. Turn it on and fit the box to the room.");
        }

        public static IEnumerable<(Component target, string detail)> MissingPictures(IEnumerable<ReflectionProbe> probes) =>
            probes.Where(probe => probe.mode != ReflectionProbeMode.Realtime && probe.texture == null)
                .Select(probe => ((Component)probe, "holds no picture, so everything in its box reflects black. Bake the scene."));

        static string WrongPicture(Renderer renderer, IReadOnlyCollection<ReflectionProbe> probes, HashSet<ReflectionProbe> outdoors, MeshSurfaces walls)
        {
            if (renderer.reflectionProbeUsage == ReflectionProbeUsage.Off)
                return "is shiny but has Reflection Probes off, so it mirrors the scene's default picture in every room. Set it to Blend Probes.";
            var closest = new List<ReflectionProbeBlendInfo>();
            renderer.GetClosestReflectionProbes(closest);
            var shown = closest.Where(info => info.probe != null).OrderByDescending(info => info.weight).Select(info => info.probe).FirstOrDefault();
            if (shown == null)
                return "is shiny and in no reflection probe's box, so it mirrors the scene's default picture. Add a box-projected probe fitted to its room and bake.";
            var spot = renderer.probeAnchor != null ? renderer.probeAnchor.position : renderer.bounds.center;
            var room = RoomReflections.RoomAt(probes, spot);
            if (room != null && room != shown)
                return $"stands in the box of {room.name} but mirrors {shown.name}. Give {room.name} the higher Importance, or set the renderer's Anchor Override to it.";
            if (outdoors.Contains(shown) && IsIndoors(walls, spot, renderer.transform))
                return $"stands indoors but mirrors {shown.name}, whose picture is taken outdoors. Give the room its own box-projected probe, of higher Importance, and bake.";
            return null;
        }

        public static IEnumerable<(Component target, string detail)> DefaultPicture(IEnumerable<ReflectionProbe> all)
        {
            var probes = all.Where(RoomReflections.CanFollow).ToList();
            if (probes.Count == 0) yield break;
            const string Remedy = "Run Tools/AltspaceVR-Kit/Lighting/Make reflections follow the player's room.";
            var follower = RoomReflections.Existing(probes[0].gameObject.scene);
            if (follower == null || !follower.isActiveAndEnabled)
            {
                yield return (RoomReflections.InOrder(probes).First(), "nothing keeps the scene's default reflection on the room a player stands in, so on PC the shaders that read " +
                                                                       $"only that default, players' own mirror items among them, show one place in every room. {Remedy}");
                yield break;
            }
            var listed = RoomReflections.ListedProbes(follower);
            var kept = listed.Where(probe => probe != null).ToList();
            if (probes.Except(kept).Any() || !kept.SequenceEqual(RoomReflections.InOrder(kept)))
                yield return (follower, $"was made before a probe was added, resized or given another Importance, so some rooms show another place. {Remedy}");
            if (RenderSettings.defaultReflectionMode != DefaultReflectionMode.Custom || RenderSettings.customReflectionTexture == null)
                yield return (follower, $"the scene's default reflection is no custom picture, so the sky or black shows outside every probe's box and until the page has loaded. {Remedy}");
        }

        static bool Mirrors(Material material, Dictionary<Shader, bool> shaders)
        {
            if (material == null || material.shader == null) return false;
            if (material.IsKeywordEnabled("_ENVIRONMENTREFLECTIONS_OFF") || (material.HasFloat("_EnvironmentReflections") && material.GetFloat("_EnvironmentReflections") < 0.5f)) return false;
            if (material.HasFloat("_Metallic") && material.HasFloat("_Smoothness"))
                return material.GetFloat("_Smoothness") >= ShinySmoothness || material.GetFloat("_Metallic") >= MostlyMetal || material.IsKeywordEnabled("_METALLICSPECGLOSSMAP");
            if (!shaders.TryGetValue(material.shader, out var reads)) shaders[material.shader] = reads = SourceReadsReflections(material.shader);
            return reads;
        }

        // a world's own glass names its settings as it likes, so its source tells
        static bool SourceReadsReflections(Shader shader)
        {
            var path = AssetDatabase.GetAssetPath(shader);
            return path.EndsWith(".shader") && File.Exists(path) && ReadsReflections.IsMatch(File.ReadAllText(path));
        }

        static MeshSurfaces Walls(IEnumerable<Renderer> renderers) =>
            new MeshSurfaces(renderers.OfType<MeshRenderer>()
                .Where(renderer => Mathf.Max(renderer.bounds.size.x, renderer.bounds.size.y, renderer.bounds.size.z) >= ShortestWall)
                .Select(renderer => renderer.GetComponent<MeshFilter>())
                .Where(filter => filter != null && filter.sharedMesh != null));

        static bool IsIndoors(MeshSurfaces walls, Vector3 spot, Transform item = null)
        {
            bool Meets(Vector3 direction) => walls.Along(spot, direction, item).Any(distance => distance <= FarthestWall);
            return Meets(Vector3.up) && Sides.Count(Meets) >= WallsOfARoom;
        }
    }
}
