using System;
using System.IO;
using BS;
using UnityEditor;
using UnityEngine;

namespace AltspaceVRKit.Environments
{
    // Builds snowfall that falls around each player on their own device: the SDK's Attached Object carries the emitter on
    // the local player's body, and the flakes live in world space, so they stay where they fell as the player moves.
    public static class PlayerSnowfall
    {
        // a Quest budget: overdraw grows with count times on-screen size, and every flake is drawn once per eye
        public const int QuestFlakes = 300;
        public const float FlakeSizeMin = 0.02f;
        public const float FlakeSizeMax = 0.04f;
        // the largest share of the view one flake may cover, so a flake passing the eye never fills it
        public const float MaxScreenShare = 0.01f;
        // flakes start on a square this far each side of the player and this high above their hips, and fall past the feet
        public const float HalfWidth = 8f;
        public const float SpawnHeight = 5f;
        const float HipsAboveFeet = 1f;
        const float FallSpeedMin = 0.8f;
        const float FallSpeedMax = 1.2f;
        const float Drift = 0.25f;
        const float FadeShare = 0.1f;
        const int TextureSize = 32;
        const string ParticleShader = "BS/Mobile/Particles/Alpha Blended";
        const string MenuRoot = "Tools/AltspaceVR-Kit/";

        public sealed class Settings
        {
            public string name = "Snowfall";
            // where the flake's texture and material are kept, and found again on the next build
            public string folder = "Assets/Environment";
            public int flakes = QuestFlakes;
            public float halfWidth = HalfWidth;
            // above the tallest roof players walk under, so stopAtRoofs catches every flake born over it
            public float spawnHeight = SpawnHeight;
            // flakes die on the first collider they meet, so none falls through a roof; costs a little CPU per flake
            public bool stopAtRoofs = true;
        }

        [MenuItem(MenuRoot + "Add snowfall that follows each player")]
        static void AddToScene()
        {
            var system = Build(new Settings());
            Selection.activeGameObject = system.gameObject;
            Debug.Log($"Snowfall: added {system.name}. Add it to the environment graph's Particles list and name it in the page's particles option, then turn it on in the presets that snow.");
        }

        public static ParticleSystem Build(Settings settings)
        {
            if (settings.flakes <= 0 || settings.halfWidth <= 0 || settings.spawnHeight <= 0)
                throw new ArgumentException($"Snowfall needs flakes, a half width and a spawn height above zero (got {settings.flakes} flakes, {settings.halfWidth} m, {settings.spawnHeight} m). Start from the defaults, {QuestFlakes} flakes and {HalfWidth} m, the Quest budget, and {SpawnHeight} m above the hips, raised over the tallest roof players walk under.");
            var holder = new GameObject(settings.name);
            Undo.RegisterCreatedObjectUndo(holder, "Add snowfall");
            var system = holder.AddComponent<ParticleSystem>();
            Configure(system, settings);
            Draw(holder.GetComponent<ParticleSystemRenderer>(), FlakeMaterial(settings.folder));
            AttachToLocalPlayer(holder);
            return system;
        }

        static void Configure(ParticleSystem system, Settings settings)
        {
            var main = system.main;
            main.loop = true;
            main.playOnAwake = false;
            main.simulationSpace = ParticleSystemSimulationSpace.World;
            // long enough for the slowest flake to reach the feet
            var lifetime = (settings.spawnHeight + HipsAboveFeet) / FallSpeedMin;
            main.startLifetime = lifetime;
            main.startSpeed = 0f;
            main.startSize = new ParticleSystem.MinMaxCurve(FlakeSizeMin, FlakeSizeMax);
            main.maxParticles = settings.flakes;

            var emission = system.emission;
            emission.rateOverTime = settings.flakes / lifetime;

            // born above the head, not around it, so a flake never starts inside a room
            var shape = system.shape;
            shape.shapeType = ParticleSystemShapeType.Box;
            shape.position = new Vector3(0f, settings.spawnHeight, 0f);
            shape.scale = new Vector3(settings.halfWidth * 2f, 0f, settings.halfWidth * 2f);

            // world-space velocity, so a leaning body doesn't tilt the fall
            var velocity = system.velocityOverLifetime;
            velocity.enabled = true;
            velocity.space = ParticleSystemSimulationSpace.World;
            velocity.x = new ParticleSystem.MinMaxCurve(-Drift, Drift);
            velocity.y = new ParticleSystem.MinMaxCurve(-FallSpeedMax, -FallSpeedMin);
            velocity.z = new ParticleSystem.MinMaxCurve(-Drift, Drift);

            var collision = system.collision;
            collision.enabled = settings.stopAtRoofs;
            collision.type = ParticleSystemCollisionType.World;
            collision.quality = ParticleSystemCollisionQuality.Low;
            collision.lifetimeLoss = 1f;

            // each flake fades in and out rather than popping
            var colour = system.colorOverLifetime;
            colour.enabled = true;
            var fade = new Gradient();
            fade.SetKeys(
                new[] { new GradientColorKey(Color.white, 0f), new GradientColorKey(Color.white, 1f) },
                new[] { new GradientAlphaKey(0f, 0f), new GradientAlphaKey(1f, FadeShare), new GradientAlphaKey(1f, 1f - FadeShare), new GradientAlphaKey(0f, 1f) });
            colour.color = fade;
        }

        static void Draw(ParticleSystemRenderer renderer, Material material)
        {
            renderer.renderMode = ParticleSystemRenderMode.Billboard;
            renderer.sharedMaterial = material;
            renderer.minParticleSize = 0f;
            renderer.maxParticleSize = MaxScreenShare;
            renderer.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
            renderer.receiveShadows = false;
            renderer.lightProbeUsage = UnityEngine.Rendering.LightProbeUsage.Off;
            renderer.reflectionProbeUsage = UnityEngine.Rendering.ReflectionProbeUsage.Off;
        }

        // each page attaches its own copy to its own player, and only theirs, so no player sees another's snowfall
        static void AttachToLocalPlayer(GameObject holder)
        {
            var attached = new SerializedObject(holder.AddComponent<BSAttachedObject>());
            attached.FindProperty("avatarAttachmentPoint").intValue = (int)AvatarBoneName.HIPS;
            attached.FindProperty("autoAttach").boolValue = true;
            attached.FindProperty("autoSync").boolValue = false;
            attached.ApplyModifiedPropertiesWithoutUndo();
        }

        static Material FlakeMaterial(string folder)
        {
            var materialPath = folder + "/SnowFlake.mat";
            var existing = AssetDatabase.LoadAssetAtPath<Material>(materialPath);
            if (existing != null) return existing;
            var shader = Shader.Find(ParticleShader);
            if (shader == null)
                throw new InvalidOperationException($"Snowfall: the shader \"{ParticleShader}\" isn't in this project. It comes with the Creator SDK: install or update the SDK in the Package Manager and run this again.");
            Directory.CreateDirectory(folder);
            var material = new Material(shader) { name = "SnowFlake" };
            material.SetTexture("_BaseMap", FlakeTexture(folder + "/SnowFlake.png"));
            AssetDatabase.CreateAsset(material, materialPath);
            return material;
        }

        static Texture2D FlakeTexture(string path)
        {
            var existing = AssetDatabase.LoadAssetAtPath<Texture2D>(path);
            if (existing != null) return existing;
            var texture = new Texture2D(TextureSize, TextureSize, TextureFormat.RGBA32, false);
            var centre = (TextureSize - 1) / 2f;
            for (var y = 0; y < TextureSize; y++)
                for (var x = 0; x < TextureSize; x++)
                {
                    var distance = Mathf.Sqrt((x - centre) * (x - centre) + (y - centre) * (y - centre)) / centre;
                    var alpha = Mathf.Clamp01(1f - distance);
                    texture.SetPixel(x, y, new Color(1f, 1f, 1f, alpha * alpha));
                }
            File.WriteAllBytes(path, texture.EncodeToPNG());
            UnityEngine.Object.DestroyImmediate(texture);
            AssetDatabase.ImportAsset(path);
            var importer = (TextureImporter)AssetImporter.GetAtPath(path);
            importer.alphaIsTransparency = true;
            importer.wrapMode = TextureWrapMode.Clamp;
            importer.SaveAndReimport();
            return AssetDatabase.LoadAssetAtPath<Texture2D>(path);
        }
    }
}
