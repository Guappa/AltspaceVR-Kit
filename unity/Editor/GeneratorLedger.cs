using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Security.Cryptography;
using System.Text;
using UnityEditor;
using UnityEngine;

namespace AltspaceVRKit.Generators
{
    public static class GeneratorLedger
    {
        public const string AgentRunPreference = "AltspaceVRKit.Generators.AgentRun";
        const string DirectoryPath = "ProjectSettings/AltspaceVRKitGenerators";

        [Serializable]
        sealed class Entry
        {
            public string path;
            public string fingerprint;
        }

        [Serializable]
        sealed class Exclusion
        {
            public string path;
            public string reason;
        }

        [Serializable]
        sealed class Store
        {
            public bool recorded;
            public List<Entry> objects = new List<Entry>();
            public List<Exclusion> exclusions = new List<Exclusion>();
        }

        [Serializable]
        sealed class SerializedValue<T>
        {
            public T value;
        }

        public sealed class CheckResult
        {
            public List<string> Edited { get; } = new List<string>();
            public List<string> Added { get; } = new List<string>();
            public List<string> Deleted { get; } = new List<string>();
            public bool IsClean => Edited.Count + Added.Count + Deleted.Count == 0;

            public string Describe() => string.Join("\n", Edited.Select(path => "edited " + path)
                .Concat(Deleted.Select(path => "deleted " + path)).Concat(Added.Select(path => "added " + path)));
        }

        public static CheckResult Check(string generatorName, Transform root)
        {
            var store = Read(generatorName);
            var result = new CheckResult();
            if (!store.recorded) return result;
            var current = Capture(root, store);
            var previous = store.objects.Where(entry => !IsExcluded(store, entry.path))
                .ToDictionary(entry => entry.path, entry => entry.fingerprint, StringComparer.Ordinal);
            foreach (var entry in current)
            {
                if (!previous.TryGetValue(entry.path, out var fingerprint)) result.Added.Add(entry.path);
                else if (fingerprint != entry.fingerprint) result.Edited.Add(entry.path);
                previous.Remove(entry.path);
            }
            result.Deleted.AddRange(previous.Keys.OrderBy(path => path, StringComparer.Ordinal));
            return result;
        }

        public static void Record(string generatorName, Transform root)
        {
            var store = Read(generatorName);
            store.objects = Capture(root, store);
            store.recorded = true;
            Write(generatorName, store);
        }

        public static void Exclude(string generatorName, string path, string reason = "")
        {
            ValidatePath(path);
            var store = Read(generatorName);
            store.exclusions.RemoveAll(entry => entry.path == path);
            store.exclusions.Add(new Exclusion { path = path, reason = reason ?? "" });
            store.exclusions.Sort((left, right) => StringComparer.Ordinal.Compare(left.path, right.path));
            Write(generatorName, store);
        }

        public static bool IsExcluded(string generatorName, string path) => IsExcluded(Read(generatorName), path);

        public static bool Guard(string generatorName, Transform root, bool acceptOverwrite = false)
        {
            CheckResult result;
            try
            {
                result = Check(generatorName, root);
            }
            catch (Exception error) when (error is IOException || error is UnauthorizedAccessException ||
                                          error is ArgumentException || error is InvalidOperationException || error is UnityException)
            {
                Debug.LogError($"GENERATOR STOPPED: {generatorName}\nCould not check generated objects: {error.Message}\n" +
                               "Repair the ledger or the named object, then run the guard again before writing anything.");
                return false;
            }
            if (result.IsClean || acceptOverwrite) return true;
            if (Application.isBatchMode || EditorPrefs.GetBool(AgentRunPreference, false))
            {
                Debug.LogError($"GENERATOR STOPPED: {generatorName}\n{result.Describe()}\n" +
                               "Objects differ from the last recorded run. Ask the creator whether to undo the changes, " +
                               "make them part of the generator, or exclude them before rerunning.");
                return false;
            }
            var choice = EditorUtility.DisplayDialogComplex("Generator changes found", result.Describe() +
                "\n\nUndo my changes lets the generator replace them. Exclude them preserves edited and added objects; " +
                "deleted objects may be recreated. To make a change part of the generator, cancel and ask the agent to update its inputs.",
                "Undo my changes", "Cancel", "Exclude them");
            if (choice == 0) return true;
            if (choice != 2) return false;
            foreach (var path in result.Edited.Concat(result.Added)) Exclude(generatorName, path, "Kept from an interactive generator run");
            return true;
        }

        static bool IsExcluded(Store store, string path) => store.exclusions.Any(entry =>
            entry.path == "." || path == entry.path || path.StartsWith(entry.path + "/", StringComparison.Ordinal));

        static List<Entry> Capture(Transform root, Store store)
        {
            var entries = new List<Entry>();
            if (!root) return entries;
            var paths = new HashSet<string>(StringComparer.Ordinal);
            var assetHashes = new Dictionary<UnityEngine.Object, string>();
            CaptureChildren(root, ".", store, paths, assetHashes, entries);
            return entries.OrderBy(entry => entry.path, StringComparer.Ordinal).ToList();
        }

        static void CaptureChildren(Transform current, string path, Store store, HashSet<string> paths,
                                    Dictionary<UnityEngine.Object, string> assetHashes, List<Entry> entries)
        {
            if (IsExcluded(store, path)) return;
            ValidatePath(path);
            if (!paths.Add(path)) throw new InvalidOperationException($"More than one object has the path '{path}'. " +
                                                                      "Give siblings unique names before recording the generator.");
            entries.Add(new Entry { path = path, fingerprint = Fingerprint(current.gameObject, assetHashes) });
            foreach (Transform child in current)
            {
                if (child.name.Contains("/") || child.name == "." || child.name == ".." || child.name.Length == 0)
                    throw new InvalidOperationException($"Object '{child.name}' has an ambiguous generator path. " +
                                                        "Use a nonempty name without slashes, other than '.' or '..'.");
                CaptureChildren(child, path == "." ? child.name : path + "/" + child.name, store, paths, assetHashes, entries);
            }
        }

        static string Fingerprint(GameObject gameObject, Dictionary<UnityEngine.Object, string> assetHashes) => Hash(writer =>
        {
            writer.Write(gameObject.activeSelf);
            writer.Write(gameObject.layer);
            writer.Write(gameObject.tag);
            writer.Write((int)GameObjectUtility.GetStaticEditorFlags(gameObject));
            var transform = gameObject.transform;
            WriteRounded(writer, transform.localPosition);
            WriteRounded(writer, transform.localRotation);
            WriteRounded(writer, transform.localScale);
            foreach (var component in gameObject.GetComponents<Component>())
            {
                writer.Write(component ? component.GetType().AssemblyQualifiedName : "missing script");
                if (!component) continue;
                WriteProperties(writer, component);
                if (component is MeshFilter filter) WriteAsset(writer, filter.sharedMesh, assetHashes);
                if (component is Renderer renderer)
                    foreach (var material in renderer.sharedMaterials) WriteAsset(writer, material, assetHashes);
            }
        });

        static void WriteRounded(BinaryWriter writer, Vector4 value)
        {
            for (var index = 0; index < 4; index++) writer.Write(Math.Round(value[index], 4).ToString("F4", CultureInfo.InvariantCulture));
        }

        static void WriteRounded(BinaryWriter writer, Quaternion value) => WriteRounded(writer, new Vector4(value.x, value.y, value.z, value.w));

        static void WriteProperties(BinaryWriter writer, UnityEngine.Object target)
        {
            using (var serialized = new SerializedObject(target))
            using (var property = serialized.GetIterator())
            {
                var enterChildren = true;
                var references = new HashSet<long>();
                while (property.NextVisible(enterChildren))
                {
                    enterChildren = false;
                    if (SkipProperty(property.propertyPath, target is Transform)) continue;
                    writer.Write(property.propertyPath);
                    writer.Write((int)property.propertyType);
                    if (property.propertyType == SerializedPropertyType.Generic) enterChildren = true;
                    else if (property.propertyType == SerializedPropertyType.ManagedReference)
                    {
                        writer.Write(property.managedReferenceFullTypename);
                        writer.Write(property.managedReferenceId);
                        enterChildren = references.Add(property.managedReferenceId);
                    }
                    else writer.Write(PropertyValue(property));
                }
            }
        }

        static bool SkipProperty(string path, bool transform)
        {
            switch (path)
            {
                case "m_ObjectHideFlags":
                case "m_GameObject":
                case "m_CorrespondingSourceObject":
                case "m_PrefabInstance":
                case "m_PrefabAsset": return true;
            }
            if (!transform) return false;
            switch (path)
            {
                case "m_LocalPosition":
                case "m_LocalRotation":
                case "m_LocalScale":
                case "m_LocalEulerAnglesHint":
                case "m_Children":
                case "m_Father":
                case "m_RootOrder": return true;
                default: return false;
            }
        }

        static string PropertyValue(SerializedProperty property)
        {
            switch (property.propertyType)
            {
                case SerializedPropertyType.ObjectReference: return ObjectReference(property.objectReferenceValue);
                case SerializedPropertyType.ExposedReference: return ObjectReference(property.exposedReferenceValue);
                case SerializedPropertyType.AnimationCurve: return JsonUtility.ToJson(new SerializedValue<AnimationCurve> { value = property.animationCurveValue });
                case SerializedPropertyType.Gradient: return JsonUtility.ToJson(new SerializedValue<Gradient> { value = property.gradientValue });
                case SerializedPropertyType.LayerMask:
                case SerializedPropertyType.Enum:
                case SerializedPropertyType.ArraySize:
                case SerializedPropertyType.Character: return property.intValue.ToString(CultureInfo.InvariantCulture);
                case SerializedPropertyType.FixedBufferSize: return property.fixedBufferSize.ToString(CultureInfo.InvariantCulture);
                case SerializedPropertyType.Hash128: return property.hash128Value.ToString();
            }
            var value = property.boxedValue;
            if (value is float single) return single.ToString("R", CultureInfo.InvariantCulture);
            if (value is double number) return number.ToString("R", CultureInfo.InvariantCulture);
            if (value is IConvertible) return Convert.ToString(value, CultureInfo.InvariantCulture);
            return JsonUtility.ToJson(value);
        }

        static string ObjectReference(UnityEngine.Object target)
        {
            if (!target) return "null";
            var identity = GlobalObjectId.GetGlobalObjectIdSlow(target);
            if (identity.identifierType == 0 || identity.assetGUID.Equals(default(GUID)))
                throw new InvalidOperationException($"Referenced object '{target.name}' has no persistent identifier. " +
                                                    "Save its scene or create its asset before checking or recording the generator.");
            return identity.ToString();
        }

        static void WriteAsset(BinaryWriter writer, UnityEngine.Object asset, Dictionary<UnityEngine.Object, string> hashes)
        {
            if (!asset || !EditorUtility.IsPersistent(asset)) return;
            if (!hashes.TryGetValue(asset, out var fingerprint))
            {
                fingerprint = Hash(content =>
                {
                    if (asset is Mesh mesh) WriteMesh(content, mesh);
                    else WriteProperties(content, asset);
                });
                hashes.Add(asset, fingerprint);
            }
            writer.Write(fingerprint);
        }

        static void WriteMesh(BinaryWriter writer, Mesh mesh)
        {
            var vertices = mesh.vertices;
            writer.Write(vertices.Length);
            foreach (var vertex in vertices) WriteVector(writer, vertex);
            var triangles = mesh.triangles;
            writer.Write(triangles.Length);
            foreach (var triangle in triangles) writer.Write(triangle);
            var coordinates = new List<Vector4>();
            for (var channel = 0; channel < 8; channel++)
            {
                mesh.GetUVs(channel, coordinates);
                writer.Write(coordinates.Count);
                foreach (var coordinate in coordinates) WriteVector(writer, coordinate);
            }
        }

        static void WriteVector(BinaryWriter writer, Vector4 value)
        {
            for (var index = 0; index < 4; index++) writer.Write(value[index]);
        }

        static string Hash(Action<BinaryWriter> write)
        {
            using (var stream = new MemoryStream())
            using (var writer = new BinaryWriter(stream, Encoding.UTF8, true))
            using (var algorithm = SHA256.Create())
            {
                write(writer);
                writer.Flush();
                stream.Position = 0;
                return BitConverter.ToString(algorithm.ComputeHash(stream)).Replace("-", "").ToLowerInvariant();
            }
        }

        static void ValidatePath(string path)
        {
            if (path == ".") return;
            if (string.IsNullOrEmpty(path) || path.Contains("\\") || path.Any(char.IsControl) ||
                path.Split('/').Any(part => part.Length == 0 || part == "." || part == ".."))
                throw new ArgumentException("Generator paths must be relative to the root, using '/' between names or '.' for the root. " +
                                            "Remove empty, '.' or '..' segments and control characters, then retry.", nameof(path));
        }

        static string FilePath(string generatorName)
        {
            if (string.IsNullOrEmpty(generatorName) || generatorName.Any(character =>
                !(character >= 'a' && character <= 'z' || character >= 'A' && character <= 'Z' ||
                  character >= '0' && character <= '9' || character == '-' || character == '_')))
                throw new ArgumentException("A generator name must contain only letters, digits, '-' or '_'. " +
                                            "Choose a name such as 'RoomShell' and retry.", nameof(generatorName));
            return Path.Combine(DirectoryPath, generatorName + ".json");
        }

        static Store Read(string generatorName)
        {
            var file = FilePath(generatorName);
            string json;
            try { json = File.ReadAllText(file); }
            catch (FileNotFoundException) { return new Store(); }
            catch (DirectoryNotFoundException) { return new Store(); }
            try
            {
                var store = JsonUtility.FromJson<Store>(json);
                if (store == null || store.objects == null || store.exclusions == null ||
                    store.objects.Any(entry => entry == null || string.IsNullOrEmpty(entry.fingerprint)) ||
                    store.exclusions.Any(entry => entry == null) ||
                    store.objects.Select(entry => entry.path).Distinct(StringComparer.Ordinal).Count() != store.objects.Count)
                    throw new ArgumentException("Missing or duplicate ledger entries");
                foreach (var path in store.objects.Select(entry => entry.path).Concat(store.exclusions.Select(entry => entry.path))) ValidatePath(path);
                return store;
            }
            catch (ArgumentException error)
            {
                throw new InvalidOperationException($"{file} is not a valid generator ledger ({error.Message}). " +
                                                    "Fix the hand edit or merge conflict, or restore the file from git, then retry.", error);
            }
        }

        static void Write(string generatorName, Store store)
        {
            var file = FilePath(generatorName);
            Directory.CreateDirectory(DirectoryPath);
            File.WriteAllText(file, JsonUtility.ToJson(store, true).Replace("\r\n", "\n") + "\n", new UTF8Encoding(false));
        }
    }
}
