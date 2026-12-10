---
name: build-for-each-device
description: "Use when a world must look right and fit on every device: the SDK's BS and Mobile shaders, mirrors, Gaussian splats, the Quest 2 and Quest 3 platform filter, the Builder's checks (leftover APV data, the Bundle Analyzer) and the bundle size limit."
metadata:
  category: "performance"
  sdk-checked: "4.0.44"
  sdk-checked-on: "2026-12-09"
---

# Build for each device

- **Shaders:** pick a world's shaders by cost on Quest; the SDK's own mobile set ([Mobile Shaders](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/shaders/overview.md))
  is built for it. Inventory objects and avatars other players see follow their safety level
  ([build-inventory-objects](../build-inventory-objects/SKILL.md)).
- **Mirrors** draw the scene again for each eye
  ([performance](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/reference/performance.md)). We recommend faking
  a mirror that only needs to show the room (a mirrored copy of the static room behind glass), because it costs its own
  draws and no camera; use the SDK's mirror only where players must see themselves and each other live, starting from
  its ready-made one with its view and quality choices
  ([rendering](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/rendering.md)), so each player can
  pick the cheap view. Keep a live one small and out of the way, and give a big one a way to switch off.
- **Gaussian splats** are a rendering component of their own; read their limits on Quest before using one.
- **Platform filter:** objects can be kept to Quest 2, Quest 3 or Windows, so one scene carries a lighter version for a
  weaker device.
- **The Builder's checks** catch leftovers such as APV data a bake left behind; fix what they list before a build.
- **Bundle size:** the built world has a size limit, stated with the other upload limits on the SDK's
  [publishing](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/publishing.md) page; the Builder's analysis shows what takes the space.

## SDK docs

The SDK's own pages are the source of truth for component fields, limits and APIs; read the page before relying on an API fact here.

- [components/rendering.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/rendering.md)
- [shaders/overview.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/shaders/overview.md)
- [building-in-unity/platform-filter.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/platform-filter.md)
- [building-in-unity/builder.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/builder.md)
- [building-in-unity/publishing.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/publishing.md)
- [reference/performance.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/reference/performance.md)
