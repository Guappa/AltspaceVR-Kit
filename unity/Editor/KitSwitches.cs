using System.IO;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using UnityEngine;

namespace AltspaceVRKit.SceneChecks
{
    // Every rule the kit enforces has a switch the creator sets in the page's package.json under "altspacevr-kit", or for
    // every world in ~/.altspacevr-kit.json, the same keys the kit's agent hooks and page build read; each is on unless
    // set to false, and the world's own setting wins.
    public static class KitSwitches
    {
        public const string PageFile = "page/package.json";
        public const string ComputerFile = ".altspacevr-kit.json";
        public const string BakerGuard = "bakerGuard";
        public const string CompileGuard = "compileGuard";
        public const string StaleBakeGuard = "staleBakeGuard";
        public const string WorldAssetGuard = "worldAssetGuard";
        public const string SpawnFloorGuard = "spawnFloorGuard";
        public const string UnbakedLightGuard = "unbakedLightGuard";
        public const string HandEditGuard = "handEditGuard";

        public static bool On(string name)
        {
            var world = Setting(PageFile, json => json["altspacevr-kit"]?[name]);
            if (world.HasValue) return world.Value;
            var computer = Path.Combine(System.Environment.GetFolderPath(System.Environment.SpecialFolder.UserProfile), ComputerFile);
            return Setting(computer, json => json[name]) ?? true;
        }

        static bool? Setting(string file, System.Func<JObject, JToken> pick)
        {
            if (!File.Exists(file)) return null;
            try { return pick(JObject.Parse(File.ReadAllText(file))) is JValue value && value.Type == JTokenType.Boolean ? (bool)value : null; }
            catch (JsonReaderException error)
            {
                Debug.LogError($"{file} is not valid JSON ({error.Message}), so every kit guard stays on. Fix the file, then save again.");
                return null;
            }
        }
    }
}
