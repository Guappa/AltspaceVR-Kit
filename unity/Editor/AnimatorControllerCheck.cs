using System.Collections.Generic;
using System.Linq;
using UnityEditor;
using UnityEditor.Animations;
using UnityEngine;

namespace AltspaceVRKit.SceneChecks
{
    public static class AnimatorControllerCheck
    {
        [MenuItem("Tools/AltspaceVR-Kit/Check animator controllers")]
        static void ShowReport() => Debug.Log(Report());
        public static string Report() => Check(DrawCallScene.Components<Animator>()).Text;

        public static SceneCheckReport Check(IEnumerable<Animator> animators)
        {
            var report = new SceneCheckReport("Animator controllers in open scenes");
            report.Scan(animators, (animator, label) =>
            {
                var runtime = animator.runtimeAnimatorController;
                while (runtime is AnimatorOverrideController overrides) runtime = overrides.runtimeAnimatorController;
                if (runtime == null) { report.Skip(label, "no controller assigned"); return; }
                if (!(runtime is AnimatorController controller)) { report.Skip(label, $"unsupported controller type {runtime.GetType().Name}"); return; }
                if (controller.layers.Length == 0) report.Fail(label, "controller has no layers. Add a layer with a default state.");
                foreach (var layer in controller.layers)
                {
                    var stateMachine = layer.syncedLayerIndex >= 0 && layer.syncedLayerIndex < controller.layers.Length
                        ? controller.layers[layer.syncedLayerIndex].stateMachine : layer.stateMachine;
                    if (stateMachine == null || !HasStates(stateMachine) || stateMachine.defaultState == null)
                        report.Fail(label, $"layer '{layer.name}' has no states or no default state. Add a state and set its default before Play.");
                }
            });
            return report;
        }

        static bool HasStates(AnimatorStateMachine machine) => machine.states.Length > 0 ||
            machine.stateMachines.Any(child => child.stateMachine != null && HasStates(child.stateMachine));
    }
}
