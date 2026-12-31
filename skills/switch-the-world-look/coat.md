# The coat: snow, wet, tint and glow

Contents: [The shader coat](#the-shader-coat), [Moving URP Lit materials to Coat Lit](#moving-urp-lit-materials-to-coat-lit), [What takes the coat, and what can't](#what-takes-the-coat-and-what-cant).

## The shader coat

The Unity package ships `Shaders/KitCoat.hlsl`, an include for a world's own URP shaders, and `AltspaceVR-Kit/Coat Lit`,
a lit shader that uses it. A world may draw its scenery with its own shaders; a hand-written one passes the eye through
for single-pass VR, as Coat Lit does
([components/rendering.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/rendering.md), Custom
shaders in VR). The coat reads these global shader values, which presets set like any other:

| Global | Preset field | What it does |
| --- | --- | --- |
| `_KitSnowAmount` | `shaderFloats` | How far snow reaches down from surfaces facing straight up: 0 none, about 0.5 floors and gentle slopes, 1 down to walls. |
| `_KitSnowSoftness` | `shaderFloats` | How wide the snow's edge fades, in the same facing scale: 0.05 crisp, 0.3 soft. |
| `_KitSnowNoise` | `shaderFloats` | How much the material's noise map breaks the edge; needs Snow Noise on the material. |
| `_KitSnowColour` | `shaderColours` | The snow's colour; alpha is how much of it, so unset snow is white. |
| `_KitWetness` | `shaderFloats` | 0 dry to 1 soaked: darker albedo, glossier surface; none under snow. |
| `_KitTint` | `shaderColours` | Multiplies albedo by the colour; alpha is how much. |
| `_KitGlow` | `shaderFloats` | The material's own emission grows by this much: 0 as made, 2 three times as bright. |
| `_KitBakedTint` | `shaderColours` | Multiplies baked light (lightmaps and probes) by the colour; alpha is how much. |

A global no preset names stays zero, and zero is always no coat, so a world turns on only what it uses:

```ts
base: {
  shaderFloats: { _KitSnowAmount: 0, _KitSnowSoftness: 0.15, _KitWetness: 0, _KitGlow: 0 },
  shaderColours: { _KitTint: "#ffffff00", _KitBakedTint: "#ffffff00" },
  particles: { snowfall: false },
},
presets: {
  day: {},
  rain: { shaderFloats: { _KitWetness: 0.8 }, fadeSeconds: 30 },
  winter: { shaderFloats: { _KitSnowAmount: 0.55 }, particles: { snowfall: true }, fadeSeconds: 20 },
  party: { shaderColours: { _KitTint: "#ff9ad5ff" }, shaderFloats: { _KitGlow: 2 } },
},
```

- **Coat Lit** is a URP shader for light-mapped scenery that takes the coat and the night tint. The BS/Mobile shaders
  read a bake too from SDK 4.0.46, but no kit global
  ([shaders/overview.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/shaders/overview.md), Lighting). It
  takes BS/Mobile/PBR's property names and meanings
  ([shaders/pbr.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/shaders/pbr.md)): a material keeps its
  values moving between the two, which keeps a world's scenery and its moving props on one set of maps, and lets
  scenery that needs no coat or night tint move to BS/Mobile/PBR. Its keywords
  follow its values as BS/Mobile's do, so a map left empty costs nothing. It adds Weather Reach (0 under a roof: no
  snow or wet there, still tint, glow and night) and an optional Snow Noise map, sampled once in world space. Snow
  settles by the mesh's slope, not the normal map's. Switching to BS/Mobile/PBR in the Inspector runs the SDK's
  conversion, which takes a mask map only from a URP metallic map, so set Mask Map and Occlusion Strength again after
  it; setting the material's shader from a script keeps every value.
- **A hand-written shader** includes
  `Packages/com.altspacevr-kit.creator-tools/Shaders/KitCoat.hlsl` and, before lighting, calls
  `KitApplyCoat(normalWS, noise01, weather, albedo, smoothness, metallic, emission)` with the world normal, 0.5 when it
  has no noise, its own weather reach, and its surface values, which the call changes in place. For night, after it
  samples baked light: `bakedGI = KitTintBakedLight(bakedGI)`. Never declare a `_Kit` global in the material's
  properties or its `UnityPerMaterial` block: a material value hides the global.
- **A Shader Graph** takes the coat through a Custom Function node in File mode: Source `KitCoat.hlsl`, Name `KitCoat`,
  inputs `NormalWS` (Normal Vector, World), `Noise`, `Weather`, `Albedo`, `Smoothness`, `Metallic`, `Emission`, and its
  four outputs to the master stack. Leave the `_Kit` globals off the Blackboard. A Lit graph adds baked light itself, so
  `KitBakedTint` can't reach it; lightmapped scenery that must darken at night uses Coat Lit. The kit ships no
  subgraph: a `.shadersubgraph` is Shader Graph's own serialized file, tied to its version, while the node reads the
  include directly ([Unity's Custom Function node](https://docs.unity3d.com/Packages/com.unity.shadergraph@17.0/manual/Custom-Function-Node.html)).
- The coat is arithmetic only, no branches, and reads no texture but the optional noise.
- Flat-shaded scenery passes the face's true normal (its own flat normals, never smoothed ones, which tilt a wall's
  edges up) and keeps the snow a threshold (`_KitSnowAmount` at about 0.5 or less, a small softness), so a wall leaning
  a few degrees takes none. Roofs take their own even coat, a snowed variant of the roof material swapped as in the
  fallback below, since a slope mask leaves a pitched roof patchy.
- Glints (snow sparkle) are sized in screen space, a fixed 1-2 px each (measured on SDK 4.0.46), fading out with distance. Glints on world-space
  cells change size with distance: large blotches up close or none at all far off.

## Moving URP Lit materials to Coat Lit

Switching a material's shader from URP Lit to Coat Lit in the Inspector keeps every value the two share by name: base
map and colour, alpha clipping, Metallic, Smoothness, Occlusion Strength, normal map, emission and the reflection
toggles. The maps don't line up: URP Lit reads a Metallic Map (R metallic, A smoothness) and an Occlusion Map (G),
Coat Lit one Mask Map. Packing two textures into one is a choice of size, compression and colour space a shader switch
can't make safely, so Coat Lit leaves it to you and logs a warning naming each map the material had:

- Pack one texture: R from the Metallic Map's R, G from the Occlusion Map's G, A from the Metallic Map's A (or the
  Base Map's alpha where URP took smoothness from albedo). A channel with no map is white. Use an image editor's
  channel compose or the texturing tool the maps came from.
- Import it with sRGB off, set it as Mask Map, and set Metallic to 1 where URP had a Metallic Map: URP took metallic
  from the map alone and ignored the slider, while Coat Lit multiplies the two.
- A specular-workflow material has no metallic to pack; set Metallic and Smoothness by eye.
- The old map references stay in the material's saved properties, so switching back to URP Lit finds them again.

Emission bakes into lightmaps as URP's materials do: while a material's emission isn't black, the foot of its
Inspector shows the Global Illumination mode. A material set to None stays out of the bake whether its emission is on
or off.

## What takes the coat, and what can't

Which shaders moving things and scenery use is [build-for-each-device](../build-for-each-device/SKILL.md), Shaders;
the coat follows from it.

- **Takes the coat and the night tint:** a world's static, light-mapped scenery on Coat Lit, or on a creator's own URP
  shader or Shader Graph with the include, as above.
- **Can't:** anything on a BS/Mobile shader, so moving props, every Safe version and avatars. Those shaders come with
  the app and read no kit global: from SDK 4.0.46 they read a bake
  ([shaders/overview.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/shaders/overview.md), Lighting) but
  nothing tints it, so light-mapped scenery on them stays day-lit under a night preset. A third-party shader is the
  same. Players' own objects and avatars stay as they are.
- **Fallback, per material, for the world's own few:** a tint or a night glow sets the material's `_BaseColor` or
  `_EmissionColor` when the look changes; snow swaps in a snowed variant of the material. A world that is always
  winter swaps them at edit time ([show-the-outdoors-through-windows](../show-the-outdoors-through-windows/SKILL.md),
  the seasonal coat); one that switches keeps the variants and has the page apply the one `view().preset` calls for.
  Each is a write per object across the app's bridge, so keep it to a handful.
