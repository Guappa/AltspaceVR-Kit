---
name: make-scene-transitions
description: "Use when players travel between areas or worlds: fades, loading covers and travel effects."
metadata:
  sdk-checked: "4.0.44"
  sdk-checked-on: "2026-12-09"
---

# Make scene transitions

## Transitions

- A doorway between two areas can be a walk-through portal pair ([easy prefabs](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/easy-prefabs.md)): the player
  keeps walking through it with no stop or fade, so it needs no transition. Keep fades and loading covers for travel
  that jumps.
- Every visible change of state has a transition, like a walk blending into a run: an effect's particles, a tint, a
  shell, a health bar, a damage stage, a panel, a barricade going up. Nothing switches from one frame to the next; it
  reads as a bug.
- Use an Animator controller on the object for transitions (an emission ramp, a colour fade, a scale or alpha in),
  driven by page parameters with short blends and interruption paths. A fixed Legacy effect can also start by toggling;
  neither needs a page loop that sets animation values each frame. A particle effect ends by a clip that ramps
  its emission to zero so the particles already out live out their life; switching the object off kills them at once.
  Where the app has the SDK's `BS.Unity.ParticleSystem`, the page's `Stop()` does the same with no clip.
- Give the same object's Animator an exit state and keep it active until that state finishes. An enter/exit parameter
  with reversal transitions lets a closing object reopen without swapping meshes or snapping poses. A separate closing
  copy is only needed by an existing Legacy setup that switches objects, not by the page API. Keep any such copy under
  the same holder as the original so both share its pose.
- Something that keeps a pose the page set (a weapon's aim, a banner's sway) goes away with the original parts: the
  page moves them into an empty holder whose clip carries them off (a tower sinking into its pad) with
  `SetParent(holder, false)`, which keeps their local pose, then hides them and moves them back once the clip is
  done. The holder rests at the parts' own origin and its clip returns it there after the page has taken them
  back, so parts moved in later never jump.
- For independently controlled tints, the page can ease the active skinned renderer's colour without restarting its
  animation, about ten small steps a second, every character's steps
  sharing one bridge-call budget a tick (the furthest behind first), and snaps it for a character that arrives tinted.

## SDK docs

The SDK's own pages are the source of truth for component fields, limits and APIs; read the page before relying on an API fact here.

- [components/rendering.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/rendering.md)
- [building-in-unity/easy-prefabs.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/easy-prefabs.md)
- [components/audio.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/audio.md)
