using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using UnityEngine;

namespace AltspaceVRKit.SceneChecks
{
    // the rule report's findings a world marked intentional, in a file the world commits so every checkout agrees
    static class AcceptedFindings
    {
        public const string FilePath = "ProjectSettings/AltspaceVRKitAcceptedFindings.json";

        [Serializable]
        sealed class Entry
        {
            public string rule;
            public string scene;
            public string id;
            public string path;
            public string reason;
        }

        [Serializable]
        sealed class Store
        {
            public List<Entry> accepted = new List<Entry>();
        }

        public static HashSet<(string rule, string id)> Load(string sceneGuid) =>
            new HashSet<(string rule, string id)>(Read().accepted.Where(entry => entry.scene == sceneGuid).Select(entry => (entry.rule, entry.id)));

        public static Dictionary<string, string> Reasons(string rule, string scene) => Read().accepted
            .Where(entry => entry.rule == rule && entry.scene == scene && !string.IsNullOrWhiteSpace(entry.reason))
            .GroupBy(entry => entry.id).ToDictionary(group => group.Key, group => group.Last().reason);

        // the path only helps a person reading the file; the scene and object ids are what match a finding
        public static void Add(string rule, string sceneGuid, string id, string path, string reason)
        {
            var store = Read();
            store.accepted.RemoveAll(entry => entry.rule == rule && entry.scene == sceneGuid && entry.id == id);
            store.accepted.Add(new Entry { rule = rule, scene = sceneGuid, id = id, path = path, reason = reason ?? "" });
            File.WriteAllText(FilePath, JsonUtility.ToJson(store, true).Replace("\r\n", "\n") + "\n");
        }

        static Store Read()
        {
            if (!File.Exists(FilePath)) return new Store();
            try
            {
                return JsonUtility.FromJson<Store>(File.ReadAllText(FilePath)) ?? new Store();
            }
            catch (ArgumentException error)
            {
                throw new InvalidOperationException($"{FilePath} is not valid JSON ({error.Message}), probably from a hand edit or a merge conflict. " +
                                                    "Fix the file, or delete it to start the accepted list over, then run the report again.", error);
            }
        }
    }
}
