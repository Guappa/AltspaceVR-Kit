---
name: build-for-each-device
description: "Use when a world must look right and fit on every device: a Quest version by default with an optional richer PC version from the same scene, the SDK's BS and Mobile shaders, mirrors, Gaussian splats, the platform filter and its lighter version for older headsets, the Builder's checks (leftover APV data, the Bundle Analyzer) and the bundle size limit. Also when it looks different on Quest and PC, or the bundle is too big to upload."
metadata:
  category: "performance"
  sdk-checked: "4.0.50"
  sdk-checked-on: "2026-12-25"
---

# Build for each device

## Quest first, PC optional

One build carries the scene twice, once for Android (Quest) and once for Windows, and each device downloads only its
own part ([publishing](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/publishing.md)). Every world is built for Quest by default; a richer PC
version is an extra the creator chooses, made from the same scene. That is about looks: controls that work on PC are the
default ([design-for-comfort-and-access](../design-for-comfort-and-access/SKILL.md), VR first, PC too).

1. **Build and judge the Quest version first.** Every object, texture and light is set up for Quest 3 and 3S, the lowest
   headsets to build for, as Meta is
   [ending updates for Quest 2 and Quest Pro](https://developers.meta.com/horizon/blog/meta-quest-2-quest-pro-end-of-feature-development-what-to-know/).
   The world passes its Quest budget ([measure-performance](../measure-performance/SKILL.md)) before anything is added for PC.
   Nothing about the PC version may make the Quest version heavier.
2. **Opt in per object.** A richer PC piece sits beside its Quest piece, each kept to its platform with the SDK's
   [Platform Filter](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/platform-filter.md); an object filtered from a platform is left out of that
   platform's build, so the Quest download never carries the PC piece. The same filter can give older headsets
   a lighter version of something heavy, for a world that still wants to serve them. Name each pair alike (`Fountain`, `Fountain PC`) so the pairing
   reads in the hierarchy.
3. **Opt in per asset.** A texture or model keeps its Quest settings on the importer's Android tab (size, ASTC,
   [optimize-meshes-and-materials](../optimize-meshes-and-materials/SKILL.md)) and may keep more on the PC side: a
   larger max size or a sharper lightmap for Windows. The asset stays one file.
4. **Check both halves.** Play mode, the build checklist and the budget run for Quest; a PC tier gets its own pass
   on Windows. Platform-filtered pairs are checked so neither half shows a gap or both pieces at once.
5. Scene report check for Quest texture and light budgets: [test-in-play-mode](../test-in-play-mode/SKILL.md).

## On every device

- **Shaders:** two families, by what the surface is, each picked by cost on Quest.
  - What moves (what the page shows, hides, moves or spawns, grabbables, players' objects) and every Safe version
    take the SDK's BS/Mobile set: made for Quest and for things that move, lit by probes, and what Safe players see
    anyway ([Mobile Shaders](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/shaders/overview.md),
    [Shaders for Safe](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/safety-levels/shaders.md)).
  - A world's static, light-mapped scenery may take either family. From SDK 4.0.46 the lit BS/Mobile shaders read a
    baked lightmap, within the bake modes the page names and without what it lists as not read
    ([Mobile Shaders](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/shaders/overview.md), Lighting). URP's
    own shaders, or a URP shader of the world's own, stay for scenery that needs what BS/Mobile leave out, and for the
    weather coat and night tint, which only URP scenery takes
    ([switch-the-world-look](../switch-the-world-look/SKILL.md)). Before moving a lightmapped material across, compare
    the two on a Quest after a bake ([measure-performance](../measure-performance/SKILL.md)); the cheapest URP shader
    for a material is [optimize-meshes-and-materials](../optimize-meshes-and-materials/cheaper-shaders.md), Cheaper shaders.
  - A shader looked up by name (a [BS Material](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/rendering.md#material)'s
    shader name, or `Shader.Find` at run time) resolves only the SDK's built-in shaders, so a world's own shader named
    there falls back in the app. Name a built-in one, or put the world's own on a normal material that references the
    shader asset, so it ships in the bundle. Run `BSMaterialShaderCheck.Report()`.
  - A stereo (3D) photo or video screen takes the Stereo shader, set by hand since no porting picks it
    ([Stereo](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/shaders/stereo.md)); shape the screen like one
    eye's picture.
  - Inventory objects and avatars other players see follow their safety level
    ([build-inventory-objects](../build-inventory-objects/SKILL.md)).
- **Mirrors** draw the scene again for each eye
  ([performance](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/reference/performance.md)). We recommend faking
  a mirror that only needs to show the room (a mirrored copy of the static room behind glass), because it costs its own
  draws and no camera; use the SDK's mirror only where players must see themselves and each other live, starting from
  its ready-made one with its view and quality choices
  ([rendering](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/rendering.md)), so each player can
  pick the cheap view. Keep a live one small and out of the way, and give a big one a way to switch off.
- **Gaussian splats** show through the SDK's BSSplat component from a `.rigs` file; splat files in the older formats
  no longer load, so convert them with the converter the SDK's page links and pick the new file in each component.
  A splat comes from the world's bundle (**File**, downloaded by everyone on joining) or streams from an https address
  (**URL**, which keeps the world small and fills in after it opens; a page script sets one with `BS.Splat`). Each
  switched-on splat draws its own share of blobs every frame, so keep few on at once on Quest, and a splat in a world
  is cached unencrypted on a player's PC while they're there
  ([Gaussian splats](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/gaussian-splats.md)).
  Worlds and snippet bundles only. Switch off splats that aren't needed, and test on a Quest before publishing.
- **The Builder's checks** catch leftovers such as APV data a bake left behind; fix what they list before a build.
- **Bundle size:** the built world has a size limit, stated with the other upload limits on the SDK's
  [publishing](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/publishing.md) page; the Builder's analysis shows what takes the space.

## SDK docs

The SDK's own pages are the source of truth for component fields, limits and APIs; read the page before relying on an API fact here.

- [components/rendering.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/rendering.md)
- [shaders/overview.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/shaders/overview.md)
- [safety-levels/shaders.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/safety-levels/shaders.md)
- [shaders/stereo.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/shaders/stereo.md)
- [building-in-unity/platform-filter.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/platform-filter.md)
- [building-in-unity/builder.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/builder.md)
- [building-in-unity/publishing.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/publishing.md)
- [reference/performance.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/reference/performance.md)
