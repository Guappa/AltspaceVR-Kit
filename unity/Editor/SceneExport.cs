using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Text;
using UnityEditor;
using UnityEngine;
using UnityEngine.SceneManagement;

namespace AltspaceVRKit.PageExport
{
    // Marks are EditorOnly children named "PageExport:<kind>[:<name>]": the Builder leaves EditorOnly objects out of the
    // world (the SDK's Docs/building-in-unity/tags.md), so marking ships nothing, no custom script included.
    public static class SceneExport
    {
        public const int FormatVersion = 1;
        public static readonly string[] Kinds = { "button", "seat", "spawn", "screen", "sound", "custom" };
        public const string MarkerPrefix = "PageExport:";
        const string EditorOnlyTag = "EditorOnly";
        const string MenuRoot = "Tools/AltspaceVR-Kit/";
        const string MarkMenu = "GameObject/AltspaceVR-Kit/Mark for the page as/";

        public sealed class Entry
        {
            public string name, kind, path;
            public float[] position, rotation;
        }

        // the world's page sits beside Assets in the world's repo
        public static string DefaultOutputPath =>
            Path.Combine(Directory.GetParent(Application.dataPath).FullName, "page", "src", "sceneExport.ts");

        public static Transform Mark(Transform target, string kind, string name = null)
        {
            if (!Kinds.Contains(kind))
                throw new ArgumentException($"No page kind \"{kind}\". Use one of {string.Join(", ", Kinds)}.");
            foreach (var old in MarkersOn(target).ToList()) Undo.DestroyObjectImmediate(old.gameObject);
            var marker = new GameObject(MarkerPrefix + kind + (string.IsNullOrEmpty(name) ? "" : ":" + name)) { tag = EditorOnlyTag };
            marker.transform.SetParent(target, false);
            Undo.RegisterCreatedObjectUndo(marker, "Mark for the page");
            return marker.transform;
        }

        public static string Export(string outputPath = null)
        {
            outputPath = outputPath ?? DefaultOutputPath;
            var scene = SceneManager.GetActiveScene();
            var entries = Collect(scene, out var problems);
            if (problems.Count > 0)
                throw new InvalidOperationException($"Scene export refused, nothing written ({problems.Count} problems):\n- " + string.Join("\n- ", problems));
            var text = Render(entries, scene.path);
            Directory.CreateDirectory(Path.GetDirectoryName(outputPath));
            if (!File.Exists(outputPath) || File.ReadAllText(outputPath) != text)
                File.WriteAllText(outputPath, text, new UTF8Encoding(false));
            return outputPath;
        }

        [MenuItem(MenuRoot + "Export scene objects to the page")]
        static void ExportFromMenu()
        {
            try
            {
                Debug.Log($"Scene export: wrote {Export()}.");
            }
            catch (InvalidOperationException refused)
            {
                Debug.LogError(refused.Message);
            }
        }

        [MenuItem(MarkMenu + "button")] static void MarkButton() => MarkSelection("button");
        [MenuItem(MarkMenu + "seat")] static void MarkSeat() => MarkSelection("seat");
        [MenuItem(MarkMenu + "spawn")] static void MarkSpawn() => MarkSelection("spawn");
        [MenuItem(MarkMenu + "screen")] static void MarkScreen() => MarkSelection("screen");
        [MenuItem(MarkMenu + "sound")] static void MarkSound() => MarkSelection("sound");
        [MenuItem(MarkMenu + "custom")] static void MarkCustom() => MarkSelection("custom");

        static void MarkSelection(string kind)
        {
            foreach (var selected in Selection.transforms) Mark(selected, kind);
        }

        static IEnumerable<Transform> MarkersOn(Transform target) =>
            target.Cast<Transform>().Where(child => child.name.StartsWith(MarkerPrefix, StringComparison.Ordinal));

        static bool CarriesId(Transform transform) => transform.GetComponent<BS.BSObjectId>() != null;

        // the page builds a path from objects with a BS Object Id alone, so every step of an exported path needs one
        static string PagePath(Transform transform) =>
            transform.parent == null ? transform.name : PagePath(transform.parent) + "/" + transform.name;

        static List<Entry> Collect(Scene scene, out List<string> problems)
        {
            problems = new List<string>();
            var everything = scene.GetRootGameObjects().SelectMany(root => root.GetComponentsInChildren<Transform>(true)).ToList();
            var pathCounts = everything.Where(CarriesId).GroupBy(PagePath).ToDictionary(group => group.Key, group => group.Count());
            var entries = new List<Entry>();
            foreach (var marker in everything.Where(item => item.name.StartsWith(MarkerPrefix, StringComparison.Ordinal)))
            {
                var entry = EntryFor(marker, pathCounts, problems);
                if (entry != null) entries.Add(entry);
            }
            foreach (var shared in entries.GroupBy(entry => entry.name).Where(group => group.Count() > 1))
                problems.Add($"\"{shared.Key}\" names {shared.Count()} objects ({string.Join(", ", shared.Select(entry => entry.path))}). Give each its own name in its marker (PageExport:<kind>:<name>).");
            return entries;
        }

        static Entry EntryFor(Transform marker, Dictionary<string, int> pathCounts, List<string> problems)
        {
            var parts = marker.name.Substring(MarkerPrefix.Length).Split(new[] { ':' }, 2);
            var target = marker.parent;
            if (target == null)
            {
                problems.Add($"Marker {marker.name} sits at the top of the scene. Put it under the object the page should find.");
                return null;
            }
            var path = PagePath(target);
            var before = problems.Count;
            if (!marker.CompareTag(EditorOnlyTag))
                problems.Add($"Marker under {path} isn't tagged EditorOnly, so it would ship in the world. Tag it EditorOnly or mark the object again.");
            if (!Kinds.Contains(parts[0]))
                problems.Add($"Marker under {path} has kind \"{parts[0]}\". Use one of {string.Join(", ", Kinds)}.");
            var missingId = target.GetComponentsInParent<Transform>(true).FirstOrDefault(step => !CarriesId(step));
            if (missingId != null)
                problems.Add($"{path}: {PagePath(missingId)} carries no BS Object Id, so the page can't reach {path} by its path. Add a BS Object Id to it, or move the object under one that has one.");
            else if (pathCounts[path] > 1)
                problems.Add($"{path} is the path of {pathCounts[path]} objects carrying a BS Object Id, so the page can't tell them apart. Rename one.");
            if (!target.gameObject.activeInHierarchy)
                problems.Add($"{path} is switched off in the scene, so its id never registers with the page. Leave it on and switch it off from the page as it boots.");
            if (problems.Count > before) return null;
            var rotation = target.rotation;
            // q and -q are one rotation; a positive w keeps an unchanged pose from flipping signs in the diff
            if (rotation.w < 0) rotation = new Quaternion(-rotation.x, -rotation.y, -rotation.z, -rotation.w);
            return new Entry
            {
                name = parts.Length > 1 && parts[1].Length > 0 ? parts[1] : target.name,
                kind = parts[0],
                path = path,
                position = new[] { target.position.x, target.position.y, target.position.z },
                rotation = new[] { rotation.x, rotation.y, rotation.z, rotation.w },
            };
        }

        // laid out as Biome formats it, so a world's lint passes the file untouched
        public static string Render(IEnumerable<Entry> entries, string sceneFile)
        {
            var text = new StringBuilder();
            text.Append("// Written by the kit's Unity scene export (Tools > AltspaceVR-Kit); rerun it rather than editing this file.\n");
            text.Append("// biome-ignore-all lint/suspicious/noApproximativeNumericConstant: rotations are measured, not the library's constants\n");
            text.Append("import type { SceneExport } from \"altspacevr-kit/sdk\";\n\n");
            text.Append("export const sceneExport = {\n");
            text.Append($"  format: {FormatVersion},\n");
            text.Append($"  scene: {Quoted(sceneFile)},\n");
            text.Append("  objects: [\n");
            foreach (var entry in entries.OrderBy(entry => entry.name, StringComparer.Ordinal))
            {
                text.Append("    {\n");
                text.Append($"      name: {Quoted(entry.name)},\n");
                text.Append($"      kind: {Quoted(entry.kind)},\n");
                text.Append($"      path: {Quoted(entry.path)},\n");
                text.Append($"      position: {{ x: {Number(entry.position[0])}, y: {Number(entry.position[1])}, z: {Number(entry.position[2])} }},\n");
                text.Append($"      rotation: {{ x: {Number(entry.rotation[0])}, y: {Number(entry.rotation[1])}, z: {Number(entry.rotation[2])}, w: {Number(entry.rotation[3])} }},\n");
                text.Append("    },\n");
            }
            text.Append("  ],\n");
            text.Append("} as const satisfies SceneExport;\n");
            return text.ToString();
        }

        // a tenth of a millimetre, and of a rotation component, is finer than anything a page places by
        static string Number(float value)
        {
            var rounded = Math.Round((double)value, 4, MidpointRounding.AwayFromZero);
            return rounded == 0 ? "0" : rounded.ToString("0.####", CultureInfo.InvariantCulture);
        }

        // double quotes unless single ones need fewer escapes, as Biome picks
        static string Quoted(string value)
        {
            var quote = value.Count(character => character == '"') > value.Count(character => character == '\'') ? '\'' : '"';
            var quoted = new StringBuilder().Append(quote);
            foreach (var character in value)
            {
                if (character == quote || character == '\\') quoted.Append('\\').Append(character);
                else if (character < ' ') quoted.Append("\\u").Append(((int)character).ToString("x4"));
                else quoted.Append(character);
            }
            return quoted.Append(quote).ToString();
        }
    }
}
