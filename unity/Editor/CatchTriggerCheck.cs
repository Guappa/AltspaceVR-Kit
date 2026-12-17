using System.Collections.Generic;
using System.Linq;
using UnityEditor;
using UnityEngine;

namespace AltspaceVRKit.SceneChecks
{
    public static class CatchTriggerCheck
    {
        [MenuItem("Tools/AltspaceVR-Kit/Check selected catch triggers")]
        static void ShowReport() => Debug.Log(Check(Selection.gameObjects.SelectMany(item => item.GetComponentsInChildren<Collider>(true))).Text);

        public static string Report(IEnumerable<Collider> triggers) => Check(triggers).Text;

        public static SceneCheckReport Check(IEnumerable<Collider> triggers)
        {
            var report = new SceneCheckReport("Catch triggers: centre ray only; edge coverage and fast-body tunnelling need a Play test");
            Physics.SyncTransforms();
            var colliders = DrawCallScene.Components<Collider>();
            report.Scan(triggers, (trigger, label) =>
            {
                if (!trigger.isTrigger || !trigger.enabled || !trigger.gameObject.activeInHierarchy)
                { report.Skip(label, "not an active trigger collider"); return; }
                var bounds = trigger.bounds;
                var ray = new Ray(new Vector3(bounds.center.x, bounds.max.y + 0.001f, bounds.center.z), Vector3.down);
                var supported = colliders.Any(collider => collider != null && collider != trigger && collider.enabled &&
                    collider.gameObject.activeInHierarchy && !collider.isTrigger && collider.gameObject.scene == trigger.gameObject.scene &&
                    collider.Raycast(ray, out var hit, bounds.size.y + 0.001f) && hit.point.y <= bounds.max.y);
                if (!supported) report.Fail(label, "no non-trigger collider within the trigger's height; items can fall through uncounted. Put the catch floor inside its height and test a falling item.");
            });
            return report;
        }
    }
}
