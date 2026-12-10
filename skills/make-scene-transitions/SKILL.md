---
name: make-scene-transitions
description: "Use when players travel between areas or worlds: fades, loading covers, travel effects and walk-through portals."
metadata:
  category: "interaction"
  sdk-checked: "4.0.44"
  sdk-checked-on: "2026-12-09"
---

# Make scene transitions

## Transitions

- A doorway between two areas can be a walk-through portal pair ([easy prefabs](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/easy-prefabs.md)): the player
  keeps walking through it with no stop or fade, so it needs no transition. Keep fades and loading covers for travel
  that jumps.
- How a thing in the world changes state (an Animator transition, a particle effect ending, a tint easing) is in
  [build-game-props-and-effects](../build-game-props-and-effects/SKILL.md), State changes.

## SDK docs

The SDK's own pages are the source of truth for component fields, limits and APIs; read the page before relying on an API fact here.

- [components/rendering.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/rendering.md)
- [building-in-unity/easy-prefabs.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/easy-prefabs.md)
- [components/audio.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/audio.md)
