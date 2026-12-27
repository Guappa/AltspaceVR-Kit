using System;
using System.IO;
using BS;
using Unity.VisualScripting;
using UnityEditor;
using UnityEngine;

namespace AltspaceVRKit
{
    // Puts a written graph on a scene object: one shared asset however many objects carry it, and one machine per object.
    internal static class GraphHolder
    {
        public static ScriptMachine Attach(string path, Func<string, FlowGraph> write, GameObject holder)
        {
            var asset = AssetDatabase.LoadAssetAtPath<ScriptGraphAsset>(path);
            if (asset == null)
            {
                Directory.CreateDirectory(Path.GetDirectoryName(path));
                asset = ScriptableObject.CreateInstance<ScriptGraphAsset>();
                AssetDatabase.CreateAsset(asset, path);
            }
            asset.graph = write(path);
            EditorUtility.SetDirty(asset);
            foreach (var existing in holder.GetComponents<ScriptMachine>())
                if (existing.nest.macro == asset) Undo.DestroyObjectImmediate(existing);
            var machine = Undo.AddComponent<ScriptMachine>(holder);
            machine.nest.source = GraphSource.Macro;
            machine.nest.macro = asset;
            return machine;
        }

        public static T Need<T>(GameObject holder) where T : Component
        {
            var found = holder.GetComponent<T>();
            return found != null ? found : Undo.AddComponent<T>(holder);
        }

        // an id made here is saved with the scene, so every player's copy finds the same object
        public static void NeedStableId(GameObject holder)
        {
            if (holder.GetComponent<BSObjectId>() != null) return;
            Undo.AddComponent<BSObjectId>(holder).ForceGenerateId();
        }

        // a rebuild keeps what the creator set in the Inspector
        public static void SetIfNew(Variables variables, string name, object value)
        {
            if (!variables.declarations.IsDefined(name)) variables.declarations.Set(name, value);
        }

        public static void Changed(Component component)
        {
            EditorUtility.SetDirty(component);
            if (PrefabUtility.IsPartOfPrefabInstance(component)) PrefabUtility.RecordPrefabInstancePropertyModifications(component);
        }
    }
}
