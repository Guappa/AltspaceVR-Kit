---
name: build-for-each-device
description: "Use when a world must look right and fit on every device: a Quest version by default with an optional richer PC version from the same scene, the SDK's BS and Mobile shaders, mirrors, Gaussian splats, the Quest 2 and Quest 3 platform filter, the Builder's checks (leftover APV data, the Bundle Analyzer) and the bundle size limit."
metadata:
  category: "performance"
  sdk-checked: "4.0.45"
  sdk-checked-on: "2026-12-11"
---

# Build for each device

## Quest first, PC optional

One build carries the scene twice, once for Android (Quest) and once for Windows, and each device downloads only its
own part ([publishing](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/publishing.md)). Every world is built for Quest by default; a richer PC
version is an extra the creator chooses, made from the same scene:

1. **Build and judge the Quest version first.** Every object, texture and light is set up for Quest 2, and the world
   passes its Quest budget ([measure-performance](../measure-performance/SKILL.md)) before anything is added for PC.
   Nothing about the PC version may make the Quest version heavier.
2. **Opt in per object.** A richer PC piece sits beside its Quest piece, each kept to its platform with the SDK's
   [Platform Filter](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/platform-filter.md); an object filtered from a platform is left out of that
   platform's build, so the Quest download never carries the PC piece. The same filter gives Quest 3 and newer
   headsets their own version of something heavy. Name each pair alike (`Fountain`, `Fountain PC`) so the pairing
   reads in the hierarchy.
3. **Opt in per asset.** A texture or model keeps its Quest settings on the importer's Android tab (size, ASTC,
   [optimize-meshes-and-materials](../optimize-meshes-and-materials/SKILL.md)) and may keep more on the PC side: a
   larger max size or a sharper lightmap for Windows. The asset stays one file.
4. **Check both halves.** Play mode, the build checklist and the budget run for Quest; a PC tier gets its own pass
   on Windows. Platform-filtered pairs are checked so neither half shows a gap or both pieces at once.

## On every device

- **Shaders:** pick a world's shaders by cost on Quest; the SDK's own mobile set ([Mobile Shaders](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/shaders/overview.md))
  is built for it. A stereo (3D) photo or video screen takes its Stereo shader, set by hand since no porting picks it
  ([Stereo](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/shaders/stereo.md)); shape the screen like one eye's
  picture. Inventory objects and avatars other players see follow their safety level
  ([build-inventory-objects](../build-inventory-objects/SKILL.md)).
- **Mirrors** draw the scene again for each eye
  ([performance](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/reference/performance.md)). We recommend faking
  a mirror that only needs to show the room (a mirrored copy of the static room behind glass), because it costs its own
  draws and no camera; use the SDK's mirror only where players must see themselves and each other live, starting from
  its ready-made one with its view and quality choices
  ([rendering](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/rendering.md)), so each player can
  pick the cheap view. Keep a live one small and out of the way, and give a big one a way to switch off.
- **Gaussian splats** are a rendering component of their own; read their limits on Quest before using one.
- **The Builder's checks** catch leftovers such as APV data a bake left behind; fix what they list before a build.
- **Bundle size:** the built world has a size limit, stated with the other upload limits on the SDK's
  [publishing](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/publishing.md) page; the Builder's analysis shows what takes the space.

## SDK docs

The SDK's own pages are the source of truth for component fields, limits and APIs; read the page before relying on an API fact here.

- [components/rendering.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/rendering.md)
- [shaders/overview.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/shaders/overview.md)
- [shaders/stereo.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/shaders/stereo.md)
- [building-in-unity/platform-filter.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/platform-filter.md)
- [building-in-unity/builder.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/builder.md)
- [building-in-unity/publishing.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/publishing.md)
- [reference/performance.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/reference/performance.md)
