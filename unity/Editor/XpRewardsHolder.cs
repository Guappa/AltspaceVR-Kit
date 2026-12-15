using BS;
using UnityEditor;
using UnityEngine;

namespace AltspaceVRKit
{
    // The object a page sends every XP reward through: a BS Object Id so the page can reach it, and one Grant XP for all keys.
    public static class XpRewardsHolder
    {
        // the name the page package's wireXpRewards looks for (XP_HOLDER_NAME)
        public const string DefaultName = "XpRewards";
        const string MenuRoot = "Tools/AltspaceVR-Kit/";

        [MenuItem(MenuRoot + "Add the XP rewards holder")]
        static void AddToScene()
        {
            var holder = Add();
            Selection.activeGameObject = holder;
            Debug.Log($"XP rewards: {holder.name} carries a BS Object Id and a Grant XP with Minimum Seconds 0, as the page throttles each key itself. Write a rule for each key on altvr.app, and save the scene.");
        }

        // Adds the holder at the scene root, or under `parent`, or brings an existing one of that name up to date; callable from MCP.
        public static GameObject Add(string name = DefaultName, Transform parent = null)
        {
            var holder = Existing(name, parent);
            if (holder == null)
            {
                holder = new GameObject(name);
                Undo.RegisterCreatedObjectUndo(holder, "Add the XP rewards holder");
                if (parent != null) Undo.SetTransformParent(holder.transform, parent, "Add the XP rewards holder");
            }
            if (holder.GetComponent<BSObjectId>() == null) Undo.AddComponent<BSObjectId>(holder);
            var grant = holder.GetComponent<BSGrantXP>();
            if (grant == null) grant = Undo.AddComponent<BSGrantXP>(holder);
            var fields = new SerializedObject(grant);
            // Minimum Seconds counts every key the component sends together, so a second key at the same moment would be dropped
            fields.FindProperty("minimumSeconds").floatValue = 0f;
            fields.ApplyModifiedProperties();
            return holder;
        }

        static GameObject Existing(string name, Transform parent)
        {
            if (parent != null)
            {
                var child = parent.Find(name);
                return child != null ? child.gameObject : null;
            }
            foreach (var root in UnityEngine.SceneManagement.SceneManager.GetActiveScene().GetRootGameObjects())
                if (root.name == name) return root;
            return null;
        }
    }
}
