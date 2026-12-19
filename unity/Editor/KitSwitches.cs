using System.IO;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using UnityEngine;

namespace AltspaceVRKit.SceneChecks
{
    // Every rule the kit enforces has a switch the creator sets in the page's package.json under "altspacevr-kit", the
    // same keys the kit's agent hooks and page build read; each is on unless set to false.
    public static class KitSwitches
    {
        public const string PageFile = "page/package.json";
        public const string BakerGuard = "bakerGuard";
        public const string CompileGuard = "compileGuard";
        public const string StaleBakeGuard = "staleBakeGuard";
        public const string WorldAssetGuard = "worldAssetGuard";
        public const string SpawnFloorGuard = "spawnFloorGuard";
        public const string UnbakedLightGuard = "unbakedLightGuard";

        public static bool On(string name)
        {
            if (!File.Exists(PageFile)) return true;
            try { return !(JObject.Parse(File.ReadAllText(PageFile))["altspacevr-kit"]?[name] is JValue value && value.Type == JTokenType.Boolean && !(bool)value); }
            catch (JsonReaderException error)
            {
                Debug.LogError($"{PageFile} is not valid JSON ({error.Message}), so every kit guard stays on. Fix the file, then save again.");
                return true;
            }
        }
    }
}
