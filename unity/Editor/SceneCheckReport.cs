using System;
using System.Collections.Generic;
using System.Text;
using UnityEngine;

namespace AltspaceVRKit.SceneChecks
{
    public sealed class SceneCheckReport
    {
        readonly StringBuilder text;
        public int Failures { get; private set; }
        public int Skipped { get; private set; }
        public string Text => text + $"\nFindings: {Failures}; skipped: {Skipped}. Optional report, never a build gate.";

        public SceneCheckReport(string title) => text = new StringBuilder(title + "\n");
        public void Note(string message) => text.AppendLine(message);
        public void Skip(string label, string reason) { Skipped++; text.AppendLine($"Skipped {label}: {reason}"); }
        public void Fail(string label, string reason) { Failures++; text.AppendLine($"- {label}: {reason}"); }

        public void Scan<T>(IEnumerable<T> components, Action<T, string> inspect) where T : Component
        {
            foreach (var component in components)
            {
                var label = component == null ? typeof(T).Name + " (destroyed or missing)" : DrawCallScene.Label(component);
                if (component == null) { Skip(label, "object no longer exists"); continue; }
                try { inspect(component, label); }
                catch (MissingReferenceException) { Skip(label, "object was destroyed during the scan"); }
            }
        }
    }
}
