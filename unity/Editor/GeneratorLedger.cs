using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Security.Cryptography;
using System.Text;
using AltspaceVRKit.SceneChecks;
using UnityEditor;
using UnityEngine;
using UnityEngine.SceneManagement;
using EditorUndo = UnityEditor.Undo;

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
            public string fingerprint;
            public string holderName;
            public string parentPath;
            public int siblingIndex;
        }

        [Serializable]
        sealed class PendingChoice
        {
            public string path;
            public string choice;
            public string fingerprint;
            public string seen;
        }

        [Serializable]
        sealed class ParentPlacement
        {
            public string path;
            public Vector3 position;
            public Quaternion rotation;
            public Vector3 scale;
            public int siblingIndex;
        }

        [Serializable]
        sealed class Store
        {
            public bool recorded;
            public string rootName;
            public string scenePath;
            public string rootPath;
            public List<Entry> objects = new List<Entry>();
            public List<Exclusion> exclusions = new List<Exclusion>();
            public List<PendingChoice> pending = new List<PendingChoice>();
            public List<ParentPlacement> heldParents = new List<ParentPlacement>();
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

            public string Describe(string rootName) => string.Join("\n", Edited.Select(path => "edited " + DisplayPath(rootName, path))
                .Concat(Deleted.Select(path => "deleted " + DisplayPath(rootName, path)))
                .Concat(Added.Select(path => "added " + DisplayPath(rootName, path))));
        }

        public static CheckResult Check(string generatorName, Transform root) => Check(Read(generatorName), root);

        static CheckResult Check(Store store, Transform root)
        {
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
            root = RestoreExclusions(generatorName, root, store);
            RememberRoot(root, store);
            store.objects = Capture(root, store);
            VerifyChoices(generatorName, store);
            VerifyExclusions(generatorName, root, store);
            store.pending.Clear();
            store.recorded = true;
            Write(generatorName, store);
        }

        public static void Undo(string generatorName, Transform root) => Choose(generatorName, root, "undo");

        public static void Adopt(string generatorName, Transform root) => Choose(generatorName, root, "adopt");

        static void Choose(string generatorName, Transform root, string choice)
        {
            var store = Read(generatorName);
            root = RestoreExclusions(generatorName, root, store);
            RememberRoot(root, store);
            Choose(store, root, Check(store, root), choice);
            Write(generatorName, store);
        }

        static void Choose(Store store, Transform root, CheckResult result, string choice)
        {
            var current = Capture(root, store);
            var changed = result.Edited.Concat(result.Added).Concat(result.Deleted).ToList();
            var expected = (choice == "undo" ? store.objects : current)
                .ToDictionary(entry => entry.path, entry => entry.fingerprint, StringComparer.Ordinal);
            // Destroying a parent also rebuilds its unchanged children, so verify those too.
            var paths = store.objects.Concat(current).Select(entry => entry.path).Distinct(StringComparer.Ordinal)
                .Where(path => !IsExcluded(store, path) && changed.Any(parent => ContainsPath(parent, path)));
            foreach (var path in paths)
            {
                store.pending.RemoveAll(entry => entry.path == path);
                expected.TryGetValue(path, out var fingerprint);
                store.pending.Add(new PendingChoice { path = path, choice = choice, fingerprint = fingerprint ?? "", seen = FingerprintAt(current, path) });
            }
        }

        static string FingerprintAt(List<Entry> entries, string path) => entries.Find(entry => entry.path == path)?.fingerprint ?? "";

        // a choice covers the object as the creator saw it, or as an interrupted run already rebuilt it, never a later edit
        static void DropOvertakenChoices(Store store, Transform root)
        {
            var current = Capture(root, store);
            store.pending.RemoveAll(entry =>
            {
                var fingerprint = FingerprintAt(current, entry.path);
                return fingerprint != entry.seen && fingerprint != entry.fingerprint;
            });
        }

        public static void Exclude(string generatorName, Transform root, string path, string reason = "")
        {
            ValidatePath(path);
            var store = Read(generatorName);
            root = RestoreExclusions(generatorName, root, store);
            RememberRoot(root, store);
            Exclude(root, store, path, reason);
            Write(generatorName, store);
        }

        static void Exclude(Transform root, Store store, string path, string reason)
        {
            if (store.exclusions.Any(entry => entry.path != path && ContainsPath(entry.path, path))) return;
            var target = Find(root, path);
            if (!target) throw new InvalidOperationException($"Cannot exclude '{DisplayPath(store.rootName, path)}': the object is missing. " +
                                                            "Restore it first, or choose Undo or Make it part of the generator for a deletion.");
            var fingerprint = SubtreeFingerprint(target, root);
            store.exclusions.RemoveAll(entry => ContainsPath(path, entry.path));
            store.pending.RemoveAll(entry => ContainsPath(path, entry.path));
            store.exclusions.Add(new Exclusion { path = path, reason = reason ?? "", fingerprint = fingerprint });
            store.exclusions.Sort((left, right) => StringComparer.Ordinal.Compare(left.path, right.path));
        }

        public static bool IsExcluded(string generatorName, string path) => IsExcluded(Read(generatorName), path);

        public static bool Guard(string generatorName, Transform root)
        {
            var rootName = root ? root.name : generatorName;
            try
            {
                var store = Read(generatorName);
                rootName = root ? root.name : store.rootName ?? generatorName;
                root = RestoreExclusions(generatorName, root, store);
                if (store.exclusions.Any(entry => !string.IsNullOrEmpty(entry.holderName))) return false;
                RememberRoot(root, store);
                DropOvertakenChoices(store, root);
                var result = Check(store, root);
                result.Edited.RemoveAll(path => store.pending.Any(entry => entry.path == path));
                result.Added.RemoveAll(path => store.pending.Any(entry => entry.path == path));
                result.Deleted.RemoveAll(path => store.pending.Any(entry => entry.path == path));
                if (!result.IsClean && !ResolveChanges(generatorName, root, store, result)) return false;
                Write(generatorName, store);
                if (IsExcluded(store, "."))
                {
                    VerifyExclusions(generatorName, root, store);
                    Debug.Log($"GENERATOR SKIPPED: {generatorName} ({store.rootName})\nThe whole root is excluded; there are no owned objects to rebuild.");
                    return false;
                }
                ProtectExclusions(generatorName, root, store);
                DestroyPending(root, store);
                Write(generatorName, store);
                return true;
            }
            catch (Exception error) when (error is IOException || error is UnauthorizedAccessException ||
                                          error is ArgumentException || error is InvalidOperationException || error is UnityException)
            {
                Debug.LogError($"GENERATOR STOPPED: {generatorName} ({rootName})\nCould not prepare generated objects: {error.Message}\n" +
                               "Repair the ledger or the named object, then run the guard again before writing anything.");
                return false;
            }
        }

        static bool ResolveChanges(string generatorName, Transform root, Store store, CheckResult result)
        {
            var description = $"{generatorName} ({store.rootName ?? generatorName})\n{result.Describe(store.rootName ?? generatorName)}";
            if (!KitSwitches.On(KitSwitches.HandEditGuard))
            {
                Debug.LogWarning($"GENERATOR REBUILDS OVER HAND EDITS: {description}\n" +
                                 "handEditGuard is off, so the run goes on and may replace these objects. " +
                                 "To get one back, restore the scene from the commit made before this run.");
                return true;
            }
            if (Application.isBatchMode || EditorPrefs.GetBool(AgentRunPreference, false))
            {
                Debug.LogError($"GENERATOR STOPPED: {description}\n" +
                               "Objects differ from the last recorded run. Ask the creator whether to undo the changes, " +
                               "make them part of the generator, or exclude them before rerunning.");
                return false;
            }
            var choice = EditorUtility.DisplayDialogComplex("Generator changes found", description +
                "\n\nUndo my changes rebuilds them and checks against the last run. Exclude them protects edited and added objects; " +
                "deleted objects may be recreated. To make a change part of the generator, cancel and ask the agent to capture it with Adopt, then update its inputs.",
                "Undo my changes", "Cancel", "Exclude them");
            if (choice == 0)
            {
                Choose(store, root, result, "undo");
                return true;
            }
            if (choice != 2) return false;
            foreach (var path in result.Edited.Concat(result.Added).OrderBy(path => path, StringComparer.Ordinal))
                Exclude(root, store, path, "Kept from an interactive generator run");
            return true;
        }

        static bool ContainsPath(string parent, string path) =>
            parent == "." || path == parent || path.StartsWith(parent + "/", StringComparison.Ordinal);

        static bool IsExcluded(Store store, string path) => store.exclusions.Any(entry => ContainsPath(entry.path, path));

        static string DisplayPath(string rootName, string path) => path == "." ? rootName : rootName + "/" + path;

        static Transform Find(Transform root, string path)
        {
            if (!root || path == ".") return root;
            var current = root;
            foreach (var name in path.Split('/'))
            {
                var matches = current.Cast<Transform>().Where(child => child.name == name).ToList();
                if (matches.Count > 1)
                    throw new InvalidOperationException($"More than one object has the path '{DisplayPath(root.name, path)}'. " +
                                                        "Give siblings unique names before rerunning the generator.");
                if (matches.Count == 0) return null;
                current = matches[0];
            }
            return current;
        }

        static void DestroyPending(Transform root, Store store)
        {
            var targets = store.pending.Where(entry => !IsExcluded(store, entry.path))
                .OrderBy(entry => entry.path, StringComparer.Ordinal).Select(entry => Find(root, entry.path)).ToList();
            foreach (var target in targets)
                if (target) EditorUndo.DestroyObjectImmediate(target.gameObject);
            foreach (var entry in store.pending) entry.seen = "";
        }

        static void VerifyChoices(string generatorName, Store store)
        {
            var current = store.objects.ToDictionary(entry => entry.path, entry => entry.fingerprint, StringComparer.Ordinal);
            foreach (var pending in store.pending)
            {
                current.TryGetValue(pending.path, out var fingerprint);
                if ((fingerprint ?? "") == pending.fingerprint) continue;
                var difference = string.IsNullOrEmpty(pending.fingerprint) ? "expected absence, but an object was generated" :
                    fingerprint == null ? "expected an object, but none was generated" : "the generated fingerprint differs from the expected fingerprint";
                var path = DisplayPath(store.rootName ?? generatorName, pending.path);
                var failure = pending.choice == "undo" ? $"undo failed at {path}" :
                    $"the generator's inputs do not yet reproduce the hand edit at {path}";
                Debug.LogError($"GENERATOR VERIFICATION FAILED: {generatorName} ({store.rootName ?? generatorName})\n{failure}: {difference}.\n" +
                               "The scene is recorded as the new baseline. Show this error to the creator and correct the generator's inputs before another run.");
            }
        }

        static void RememberRoot(Transform root, Store store)
        {
            if (!root) return;
            if (string.IsNullOrEmpty(root.gameObject.scene.path))
                throw new InvalidOperationException("The generator's scene is not saved. Save it before checking or recording generated objects.");
            var rootPath = HierarchyPath(root);
            ValidatePath(rootPath);
            if (FindInScene(root.gameObject.scene, rootPath) != root)
                throw new InvalidOperationException($"Cannot locate root '{root.name}' by its hierarchy path. " +
                                                    "Remove slashes from its ancestors' names, then retry.");
            store.rootName = root.name;
            store.scenePath = root.gameObject.scene.path;
            store.rootPath = rootPath;
        }

        static string HierarchyPath(Transform target) =>
            target.parent ? HierarchyPath(target.parent) + "/" + target.name : target.name;

        static Transform FindInScene(Scene scene, string path)
        {
            if (string.IsNullOrEmpty(path)) return null;
            var separator = path.IndexOf('/');
            var name = separator < 0 ? path : path.Substring(0, separator);
            var matches = scene.GetRootGameObjects().Where(candidate => candidate.name == name).ToList();
            if (matches.Count > 1)
                throw new InvalidOperationException($"More than one scene root is named '{name}'. Give roots unique names, then retry.");
            if (matches.Count == 0) return null;
            var root = matches[0].transform;
            return separator < 0 ? root : Find(root, path.Substring(separator + 1));
        }

        static void ProtectExclusions(string generatorName, Transform root, Store store)
        {
            if (store.exclusions.Count == 0) return;
            var targets = new List<Transform>();
            foreach (var exclusion in store.exclusions)
            {
                var target = Find(root, exclusion.path);
                if (!target) throw new InvalidOperationException($"Excluded object '{DisplayPath(store.rootName, exclusion.path)}' is missing. " +
                                                                "Restore it from scene Undo or git before rerunning.");
                targets.Add(target);
                exclusion.parentPath = target.parent ? HierarchyPath(target.parent) : "";
                exclusion.siblingIndex = target.GetSiblingIndex();
                exclusion.holderName = "AltspaceVRKit-Excluded-" + System.Guid.NewGuid().ToString("N");
                RememberParents(target.parent, store);
            }
            Write(generatorName, store);
            for (var index = 0; index < targets.Count; index++)
            {
                var holder = new GameObject(store.exclusions[index].holderName);
                holder.hideFlags = HideFlags.HideInHierarchy;
                holder.SetActive(false);
                SceneManager.MoveGameObjectToScene(holder, root.gameObject.scene);
                EditorUndo.RegisterCreatedObjectUndo(holder, "Protect excluded generator object");
                EditorUndo.SetTransformParent(targets[index], holder.transform, false, "Protect excluded generator object");
            }
        }

        static void RememberParents(Transform parent, Store store)
        {
            if (!parent) return;
            RememberParents(parent.parent, store);
            var path = HierarchyPath(parent);
            if (store.heldParents.Any(entry => entry.path == path)) return;
            store.heldParents.Add(new ParentPlacement
            {
                path = path, position = parent.localPosition, rotation = parent.localRotation,
                scale = parent.localScale, siblingIndex = parent.GetSiblingIndex()
            });
        }

        static Transform RestoreExclusions(string generatorName, Transform root, Store store)
        {
            var held = store.exclusions.Where(entry => !string.IsNullOrEmpty(entry.holderName))
                .OrderBy(entry => entry.parentPath, StringComparer.Ordinal).ThenBy(entry => entry.siblingIndex).ToList();
            if (held.Count == 0) return root;
            var scene = SceneManager.GetSceneByPath(store.scenePath);
            if (!scene.IsValid() || !scene.isLoaded)
                throw new InvalidOperationException($"Open scene '{store.scenePath}' to restore the excluded objects for '{store.rootName}', then retry.");
            foreach (var exclusion in held)
            {
                var holder = FindInScene(scene, exclusion.holderName);
                if (!holder || holder.childCount != 1)
                {
                    Debug.LogError($"GENERATOR EXCLUSION FAILED: {generatorName} ({store.rootName})\n" +
                                   $"The protected original at {DisplayPath(store.rootName, exclusion.path)} is missing from its holder. " +
                                   "Restore the original with scene Undo or git, then exclude it again before rerunning.");
                    continue;
                }
                RestoreParents(generatorName, scene, exclusion.parentPath, store);
                var target = holder.GetChild(0);
                var fullPath = exclusion.path == "." ? store.rootPath : store.rootPath + "/" + exclusion.path;
                var replacement = FindInScene(scene, fullPath);
                if (replacement && replacement != target) EditorUndo.DestroyObjectImmediate(replacement.gameObject);
                var parent = FindInScene(scene, exclusion.parentPath);
                EditorUndo.SetTransformParent(target, parent, false, "Restore excluded generator object");
                target.SetSiblingIndex(exclusion.siblingIndex);
                EditorUndo.DestroyObjectImmediate(holder.gameObject);
                exclusion.holderName = "";
                Write(generatorName, store);
            }
            if (store.exclusions.All(entry => string.IsNullOrEmpty(entry.holderName))) store.heldParents.Clear();
            Write(generatorName, store);
            return FindInScene(scene, store.rootPath);
        }

        static void RestoreParents(string generatorName, Scene scene, string parentPath, Store store)
        {
            foreach (var placement in store.heldParents.Where(entry => ContainsPath(entry.path, parentPath)))
            {
                if (FindInScene(scene, placement.path)) continue;
                var separator = placement.path.LastIndexOf('/');
                var name = separator < 0 ? placement.path : placement.path.Substring(separator + 1);
                var parent = separator < 0 ? null : FindInScene(scene, placement.path.Substring(0, separator));
                var container = new GameObject(name);
                SceneManager.MoveGameObjectToScene(container, scene);
                container.transform.SetParent(parent, false);
                container.transform.localPosition = placement.position;
                container.transform.localRotation = placement.rotation;
                container.transform.localScale = placement.scale;
                container.transform.SetSiblingIndex(placement.siblingIndex);
                EditorUndo.RegisterCreatedObjectUndo(container, "Restore excluded object's parent");
                Debug.LogWarning($"GENERATOR RECOVERY: {generatorName} ({store.rootName})\n" +
                                 $"Recreated missing parent '{placement.path}' as a transform container to restore excluded objects. " +
                                 "Rerun the generator to rebuild its components and review the result.");
            }
        }

        static void VerifyExclusions(string generatorName, Transform root, Store store)
        {
            foreach (var exclusion in store.exclusions)
            {
                var target = Find(root, exclusion.path);
                if (target && SubtreeFingerprint(target, root) == exclusion.fingerprint) continue;
                var difference = target ? "its fingerprint changed" : "it is missing";
                Debug.LogError($"GENERATOR EXCLUSION FAILED: {generatorName} ({store.rootName})\n" +
                               $"Excluded object {DisplayPath(store.rootName, exclusion.path)} was not preserved: {difference}. " +
                               "Show this error to the creator; restore the object or its referenced assets with Undo or git before rerunning.");
            }
        }

        static string SubtreeFingerprint(Transform target, Transform root) => Hash(writer =>
        {
            writer.Write(target.name);
            foreach (var entry in Capture(target, new Store(), root))
            {
                writer.Write(entry.path);
                writer.Write(entry.fingerprint);
            }
        });

        static List<Entry> Capture(Transform root, Store store, Transform referenceRoot = null)
        {
            var entries = new List<Entry>();
            if (!root) return entries;
            var paths = new HashSet<string>(StringComparer.Ordinal);
            var assetHashes = new Dictionary<UnityEngine.Object, string>();
            CaptureChildren(root, ".", store, paths, assetHashes, entries, referenceRoot ? referenceRoot : root);
            return entries.OrderBy(entry => entry.path, StringComparer.Ordinal).ToList();
        }

        static void CaptureChildren(Transform current, string path, Store store, HashSet<string> paths,
                                    Dictionary<UnityEngine.Object, string> assetHashes, List<Entry> entries, Transform root)
        {
            if (IsExcluded(store, path)) return;
            ValidatePath(path);
            if (!paths.Add(path)) throw new InvalidOperationException($"More than one object has the path '{DisplayPath(root.name, path)}'. " +
                                                                      "Give siblings unique names before recording the generator.");
            entries.Add(new Entry { path = path, fingerprint = Fingerprint(current.gameObject, assetHashes, root) });
            foreach (Transform child in current)
            {
                if (child.name.Contains("/") || child.name == "." || child.name == ".." || child.name.Length == 0)
                    throw new InvalidOperationException($"Object '{child.name}' has an ambiguous generator path. " +
                                                        "Use a nonempty name without slashes, other than '.' or '..'.");
                CaptureChildren(child, path == "." ? child.name : path + "/" + child.name, store, paths, assetHashes, entries, root);
            }
        }

        static string Fingerprint(GameObject gameObject, Dictionary<UnityEngine.Object, string> assetHashes, Transform root) => Hash(writer =>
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
                WriteProperties(writer, component, root);
                if (component is MeshFilter filter) WriteAsset(writer, filter.sharedMesh, assetHashes, root);
                if (component is Renderer renderer)
                    foreach (var material in renderer.sharedMaterials) WriteAsset(writer, material, assetHashes, root);
            }
        });

        static void WriteRounded(BinaryWriter writer, Vector4 value)
        {
            for (var index = 0; index < 4; index++) writer.Write(Math.Round(value[index], 4).ToString("F4", CultureInfo.InvariantCulture));
        }

        static void WriteRounded(BinaryWriter writer, Quaternion value) => WriteRounded(writer, new Vector4(value.x, value.y, value.z, value.w));

        static void WriteProperties(BinaryWriter writer, UnityEngine.Object target, Transform root)
        {
            using (var serialized = new SerializedObject(target))
            using (var property = serialized.GetIterator())
            {
                var enterChildren = true;
                var references = new Dictionary<long, int>();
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
                        enterChildren = !references.TryGetValue(property.managedReferenceId, out var referenceIndex);
                        if (enterChildren)
                        {
                            referenceIndex = references.Count;
                            references.Add(property.managedReferenceId, referenceIndex);
                        }
                        writer.Write(referenceIndex);
                    }
                    else writer.Write(PropertyValue(property, root));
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

        static string PropertyValue(SerializedProperty property, Transform root)
        {
            switch (property.propertyType)
            {
                case SerializedPropertyType.ObjectReference: return ObjectReference(property.objectReferenceValue, root);
                case SerializedPropertyType.ExposedReference: return ObjectReference(property.exposedReferenceValue, root);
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

        static string ObjectReference(UnityEngine.Object target, Transform root)
        {
            if (!target) return "null";
            var transform = target is GameObject gameObject ? gameObject.transform : (target as Component)?.transform;
            if (transform && (transform == root || transform.IsChildOf(root)))
            {
                var path = transform == root ? "." : HierarchyPath(transform).Substring(HierarchyPath(root).Length + 1);
                if (!(target is Component component)) return "object:" + path;
                var index = Array.IndexOf(transform.GetComponents(component.GetType()), component);
                return "component:" + path + ":" + component.GetType().AssemblyQualifiedName + ":" + index;
            }
            var identity = GlobalObjectId.GetGlobalObjectIdSlow(target);
            if (identity.identifierType == 0 || identity.assetGUID.Equals(default(GUID)))
                throw new InvalidOperationException($"Referenced object '{target.name}' has no persistent identifier. " +
                                                    "Save its scene or create its asset before checking or recording the generator.");
            return identity.ToString();
        }

        static void WriteAsset(BinaryWriter writer, UnityEngine.Object asset, Dictionary<UnityEngine.Object, string> hashes, Transform root)
        {
            if (!asset || !EditorUtility.IsPersistent(asset)) return;
            if (!hashes.TryGetValue(asset, out var fingerprint))
            {
                fingerprint = Hash(content =>
                {
                    if (asset is Mesh mesh) WriteMesh(content, mesh);
                    else WriteProperties(content, asset, root);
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
                if (store == null || store.objects == null || store.exclusions == null || store.pending == null || store.heldParents == null ||
                    store.objects.Any(entry => entry == null || string.IsNullOrEmpty(entry.fingerprint)) ||
                    store.exclusions.Any(entry => entry == null || string.IsNullOrEmpty(entry.fingerprint)) ||
                    store.pending.Any(entry => entry == null || entry.fingerprint == null || entry.choice != "undo" && entry.choice != "adopt") ||
                    store.heldParents.Any(entry => entry == null) ||
                    store.objects.Select(entry => entry.path).Distinct(StringComparer.Ordinal).Count() != store.objects.Count ||
                    store.exclusions.Select(entry => entry.path).Distinct(StringComparer.Ordinal).Count() != store.exclusions.Count ||
                    store.pending.Select(entry => entry.path).Distinct(StringComparer.Ordinal).Count() != store.pending.Count)
                    throw new ArgumentException("Missing or duplicate ledger entries");
                foreach (var path in store.objects.Select(entry => entry.path).Concat(store.exclusions.Select(entry => entry.path))
                             .Concat(store.pending.Select(entry => entry.path)).Concat(store.heldParents.Select(entry => entry.path))) ValidatePath(path);
                if (store.exclusions.Any(entry => !string.IsNullOrEmpty(entry.holderName) &&
                    (entry.parentPath == null || string.IsNullOrEmpty(store.scenePath) || string.IsNullOrEmpty(store.rootPath))))
                    throw new ArgumentException("Missing excluded-object recovery location");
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
