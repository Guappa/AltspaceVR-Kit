using System.Collections.Generic;
using System.Linq;
using System.Reflection;
using AltspaceVRKit.SceneColliders;
using UnityEditor;
using UnityEngine;
using UnityEngine.SceneManagement;

namespace AltspaceVRKit.SceneChecks
{
    public static class SpawnFloorCheck
    {
        // Arrival should settle onto nearby ground, not begin with a fall from height.
        public const float MaximumDrop = 0.5f;
        const float CastLift = 0.1f;
        const string Limits = "Checks authored spawn positions only; a Spawn radius and SpawnPoint set by page script cannot be verified here. Test those arrivals in the app.";

        public sealed class Result
        {
            public int Failures { get; }
            public string Text { get; }

            internal Result(int failures, string text)
            {
                Failures = failures;
                Text = text;
            }
        }

        [MenuItem("Tools/AltspaceVR-Kit/Check spawn floors")]
        static void ShowReport() => Debug.Log(Report());

        public static string Report() => Check(SceneManager.GetActiveScene()).Text;

        public static Result Check(Scene scene)
        {
            var components = scene.GetRootGameObjects().SelectMany(root => root.GetComponentsInChildren<Component>(true))
                .Where(component => component != null && component.gameObject.activeInHierarchy &&
                    !component.GetComponentsInParent<Transform>(true).Any(parent => parent.CompareTag("EditorOnly")))
                .ToArray();
            var colliders = components.OfType<Collider>().ToArray();
            var spawns = Spawns(components).ToArray();
            if (spawns.Length == 0) spawns = new[] { (name: "origin (no authored spawn)", position: Vector3.zero) };
            Physics.SyncTransforms();
            var failures = 0;
            var lines = new List<string> { $"Spawn floors in {scene.name} (maximum drop {MaximumDrop:F2} m):" };
            foreach (var spawn in spawns)
            {
                var ok = HasFloor(spawn.position, colliders);
                if (!ok) failures++;
                lines.Add(ok ? $"ok: spawn {spawn.name} at {spawn.position}" : $"no floor under spawn {spawn.name} at {spawn.position}; players fall");
            }
            if (failures > 0) lines.Add("Place each spawn above an enabled, non-trigger floor collider on a standable layer within the maximum drop, then run Check spawn floors again.");
            lines.Add(Limits);
            return new Result(failures, string.Join("\n", lines));
        }

        public static bool HasFloor(Vector3 position, IEnumerable<Collider> colliders)
        {
            var ray = new Ray(position + Vector3.up * CastLift, Vector3.down);
            return colliders.Any(collider => collider != null && collider.enabled && collider.gameObject.activeInHierarchy &&
                !collider.isTrigger && ColliderRoles.Standable(collider.gameObject.layer) &&
                collider.Raycast(ray, out var hit, MaximumDrop + CastLift) && hit.point.y <= position.y + 0.001f);
        }

        static IEnumerable<(string name, Vector3 position)> Spawns(IEnumerable<Component> components)
        {
            foreach (var component in components)
            {
                if (component is Behaviour behaviour && !behaviour.enabled) continue;
                var type = component.GetType();
                var name = ColliderRoles.PathOf(component.transform);
                if (type.FullName == "BS.BSSpawn") yield return (name, component.transform.position);
                if (type.FullName != "BS.BSSettings") continue;
                const BindingFlags flags = BindingFlags.Instance | BindingFlags.Public | BindingFlags.NonPublic;
                var value = type.GetProperty("SpawnPoint", flags)?.GetValue(component) ??
                    type.GetField("SpawnPoint", flags)?.GetValue(component) ?? type.GetField("spawnPoint", flags)?.GetValue(component);
                if (value is Vector4 point && point != Vector4.zero && point != new Vector4(0, 0, 0, 1))
                    yield return ($"{name}.SpawnPoint", new Vector3(point.x, point.y, point.z));
            }
        }
    }
}
