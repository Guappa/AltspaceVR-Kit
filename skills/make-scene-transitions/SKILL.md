---
name: make-scene-transitions
description: "Use when players travel between areas or worlds: fades to black, loading covers and indicators, travel effects and walk-through portals. Asked as: fade to black when players teleport, a portal to another area."
metadata:
  category: "interaction"
  sdk-checked: "4.0.50"
  sdk-checked-on: "2026-12-25"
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
  the page starts, never by the page per frame. *Needs an app test:* a graph on On Player Teleported can start the
  same fade for every jump, the app's own included, with no page. A wait longer than the fade shows a loading indicator fixed in the world
  in front of the player, not pinned to the view, so the room around it still answers their head; Meta lists blinks and
  environmental sound among the ways to soften a teleport
  ([locomotion comfort](https://developers.meta.com/horizon/design/locomotion-comfort-usability/)).
- A world with several areas the room moves between together (a round that starts in another area, a reset back to
  the first one) uses the kit's `wireAreaTravel` (`altspacevr-kit/features`) rather than its own teleports: the host
  decides the room's area, every page moves its spawn point with it, and a player standing in another area is carried
  once per decision, after a joiner's room settles, behind the kit's `travelVeil` where the world has one. Decide with
  `carry` only when the moment needs everyone there; a decision without it just moves where a respawn lands. Its
  optional doorway is a walk-through zone that carries a player into the current area while the host holds it open.
  Carrying needs the world setting in [configure-world-settings](../configure-world-settings/SKILL.md) (Scripts may
  move players).
- Back at spawn unexpectedly? Compare a normal join, [fall recovery](../keep-players-in-bounds/SKILL.md) and
  deliberate travel. For each, note the last input or trigger, whether the room or session changed, and any host
  decision to carry the player. Compare the player's world position, facing and remaining motion just before and
  after arrival. The landing point alone doesn't tell you what moved them.
- How a thing in the world changes state (an Animator transition, a particle effect ending, a tint easing) is in
  [build-game-props-and-effects](../build-game-props-and-effects/SKILL.md), State changes.

## SDK docs

The SDK's own pages are the source of truth for component fields, limits and APIs; read the page before relying on an API fact here.

- [components/rendering.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/rendering.md)
- [building-in-unity/easy-prefabs.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/easy-prefabs.md)
- [components/audio.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/audio.md)
