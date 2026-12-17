using System;
using System.IO;
using System.Text.RegularExpressions;
using UnityEditor;
using UnityEngine;

namespace AltspaceVRKit.SceneChecks
{
    public static class PageAttributeCheck
    {
        public const string PagePath = "Assets/WebRoot/index.html";

        [Serializable]
        public sealed class Rules
        {
            public string tokens;
            public string attributes;
            public string httpsUrl;
            public string missingTag;
            public string missingAttribute;
            public string valuedAttribute;
            public string missingFile;
            public string fix;
            public string docs;
        }

        public static Rules LoadRules()
        {
            var asset = AssetDatabase.LoadAssetAtPath<TextAsset>(
                "Packages/com.altspacevr-kit.creator-tools/Editor/PageAttributeRules.json");
            if (asset == null)
                throw new InvalidOperationException("The kit's PageAttributeRules.json is missing. Reinstall the kit's Unity package, then build again.");
            return JsonUtility.FromJson<Rules>(asset.text);
        }

        public static string Problem(string html, Rules rules, string file = PagePath)
        {
            foreach (Match tag in Regex.Matches(html, rules.tokens, RegexOptions.IgnoreCase | RegexOptions.CultureInvariant))
            {
                if (!string.Equals(tag.Groups[2].Value, "html", StringComparison.OrdinalIgnoreCase)) continue;
                var found = false;
                foreach (Match attribute in Regex.Matches(tag.Groups[3].Value, rules.attributes))
                {
                    if (!string.Equals(attribute.Groups[1].Value, "world-asset", StringComparison.OrdinalIgnoreCase)) continue;
                    var value = attribute.Groups[3].Success ? attribute.Groups[3].Value :
                        attribute.Groups[4].Success ? attribute.Groups[4].Value : attribute.Groups[5].Value;
                    if (attribute.Groups[2].Success && (!Regex.IsMatch(value, rules.httpsUrl, RegexOptions.IgnoreCase | RegexOptions.CultureInvariant) ||
                        !Uri.TryCreate(value, UriKind.Absolute, out var address) || address.Scheme != Uri.UriSchemeHttps))
                        return Message(file, rules.valuedAttribute, rules);
                    found = true;
                }
                return found ? null : Message(file, rules.missingAttribute, rules);
            }
            return Message(file, rules.missingTag, rules);
        }

        static string Message(string file, string reason, Rules rules) => $"{file}: {reason} {rules.fix} {rules.docs}";
    }
}
