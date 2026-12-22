---
name: show-the-outdoors-through-windows
description: "Use when an indoor world shows an outside view through windows (what players see out the window): skyboxes, backdrops, snow and keeping it cheap."
metadata:
  category: "world"
  sdk-checked: "4.0.48"
  sdk-checked-on: "2026-12-22"
---

# Show the outdoors through windows

## Outdoors seen only through windows

- If players never go outside, build the outside only for what the windows frame: 3D trees in the view wedge, 2D silhouette
  rings for the distance.
- Particles that must stay in a region (sparks inside a fireplace and over its hearth) die on collision kill planes
  (Planes mode, lifetime loss 1) at its edges; check the furthest particle after simulating.
- Snow: each emitter has a collision kill plane just outside the wall or roof it faces, so no flake drifts inside; the wind
  drifts away from any window close to its emitter, and a roof emitter over skylights dies on a plane along the roof slope.
  Verify by simulating with `Simulate(t, true, true, true)` from a restart, not by eye or incrementally. A small window needs
  a dense near strip, or it frames only a couple of flakes at a time.
- A seasonal coat (snow on upward faces) swaps materials on everything under the map root plus the movable pieces that
  stand in it (buildings, traps), never on a hand-kept list of roots: a list misses the next root someone adds. Every colour
  an outdoor flat surface uses gets the full coat, so a walkway or counter reads as snowed like the ground beside it;
  blades and stems, which never face up, get a lighter frost through their own mask flag.
- Something hung from a roof edge for the rooms to see (icicles) is sized from inside: measure which edges any room's eye
  points actually see, and how far the fascia under the drip edge hides the top from those eyes, then make it long enough
  to clear that. Icicles read as ice when their tops widen and fuse into one wavy sheet with a ragged bottom; a separate
  straight bead along the edge reads as a pipe.
- A sky effect seen only from one room (an aurora over skylights) sits where only that room's windows frame it, on a user layer
  reflection probes cull out ([layers](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/layers.md)), so they skip it.

## SDK docs

The SDK's own pages are the source of truth for component fields, limits and APIs; read the page before relying on an API fact here.

- [reference/performance.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/reference/performance.md)
- [components/rendering.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/rendering.md)
