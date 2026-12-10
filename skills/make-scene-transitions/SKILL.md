---
name: make-scene-transitions
description: "Use when players travel between areas or worlds: fades to black, loading covers and indicators, travel effects and walk-through portals."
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
- Any jump or hitch is covered: fade to black before the player is moved or anything heavy loads, keep the head tracked
  the whole time, play sound while the view is black, and fade back once the far side is ready
  ([maintain head tracking](https://developers.google.com/vr/develop/unity/guides/maintain-head-tracking)). The cover is
  an unlit black shell on the head (an inside-out sphere attached at `HEAD`,
  [player setup](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/player-setup.md)) faded by a clip
  the page starts, never by the page per frame. A wait longer than the fade shows a loading indicator fixed in the world
  in front of the player, not pinned to the view, so the room around it still answers their head; Meta lists blinks and
  environmental sound among the ways to soften a teleport
  ([locomotion comfort](https://developers.meta.com/horizon/design/locomotion-comfort-usability/)).
- How a thing in the world changes state (an Animator transition, a particle effect ending, a tint easing) is in
  [build-game-props-and-effects](../build-game-props-and-effects/SKILL.md), State changes.

## SDK docs

The SDK's own pages are the source of truth for component fields, limits and APIs; read the page before relying on an API fact here.

- [components/rendering.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/rendering.md)
- [building-in-unity/easy-prefabs.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/easy-prefabs.md)
- [components/audio.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/audio.md)
