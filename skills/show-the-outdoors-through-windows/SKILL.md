---
name: show-the-outdoors-through-windows
description: "Use when an indoor world shows an outside view through windows (what players see out the window): skyboxes, backdrops, snow and keeping it cheap. Also when a flat panel should look deep: a tunnel, shaft or room behind a thin arcade cabinet, screen, picture frame or floor hatch, with things moving inside (a depth shader, interior mapping, a fake 3D box, an infinity mirror)."
metadata:
  category: "world"
  sdk-checked: "4.0.50"
  sdk-checked-on: "2026-12-25"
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

## A deep box behind a flat panel

A cabinet a few centimetres thick can show a tunnel metres deep: each eye sees the box from its own place, so it has real
depth in a headset and shifts as the head moves. The look is proven in a live world, with panels in a cabinet, a wall and
a floor. *Not yet measured:* the frame time on a headset. The walls are worked out for every pixel the panel covers, so
the cost grows as a player comes close.

Pick the lightest route that gives what the panel needs:

| The panel shows | Use |
| --- | --- |
| Relief a few centimetres deep (tiles, vents, a carved front) | The SDK's Parallax shader ([parallax](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/shaders/parallax.md)) |
| A still or filmed 3D view, seen from about one place | The SDK's Stereo shader with a picture for each eye ([stereo](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/shaders/stereo.md)) |
| A real place in the world, walked into or not | The SDK's teleporter surface, live while a player is near ([easy prefabs](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/easy-prefabs.md)); it draws that place again for each eye |
| A box that needn't exist, with or without things moving in it | The kit's Deep Box shaders |

The Unity package ships two shaders. `AltspaceVR-Kit/Deep Box Panel` works out the box's walls on one quad and marks the
pixels it covers in the stencil buffer. `AltspaceVR-Kit/Deep Box Object` draws real meshes only on marked pixels, and brings
their depth to just in front of the panel, so the cabinet and the wall behind don't hide them.

1. **The panel is Unity's Quad**, a few millimetres in front of the cabinet's face, its blue axis pointing into the box.
   Its scale is the opening in metres, `_BoxDepth` the depth in metres. A frame that stands proud of it hides the edge and
   sells the depth. Leave Batching Static off: batching drops the quad's own axes, which the box is worked out from.
2. **The walls** take a colour or a tiling texture (`_WallMap`, its tiling in tiles per metre), a grid (`_GridSpacing`,
   `_GridWidth`; width 0 for none), a picture on the back wall (`_BackMap`) and a fade with depth (`_FarColor`,
   `_FarFade`). Lines on the walls and the fade carry most of the depth, so an empty dark box looks flat.
3. **Things inside are ordinary meshes** placed where they seem to be, behind the panel and through the wall if need be,
   on a Deep Box Object material. Give it the quad's world position (`_PanelPosition`) and blue axis (`_PanelForward`), and
   the panel's `_BoxDepth`. Without them the objects land in the wrong depth or vanish.
   They don't take the walls' fade, so a far piece looks brighter than the tunnel round it: give far pieces a darker
   `_BaseColor`, or lower the panel's `_FarFade`.
4. **Each box in a world has its own `_StencilRef`**, the same on its panel and its objects, or one box's objects show
   through another's panel. The shaders keep to the low four bits, clear of the one the SDK's passthrough windows use
   ([rendering](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/rendering.md)). Boxes never in view together can share a number.
5. **Keep everything inside the box**, the whole path of a moving piece included. What crosses the panel's front is cut off
   at the opening's edge instead of standing out of it.
6. **Turn off Dynamic Occlusion** on the renderers inside where the world bakes occlusion, or the wall they stand behind
   culls them ([cull-what-cannot-be-seen](../cull-what-cannot-be-seen/SKILL.md)). Leave them out of the light bake and
   of every shadow: the shader is unlit, with `_TopLight` for a soft shade from above.
7. **See-through pieces** (a beam, a glass plane) set Source and Destination blending, Depth Write off and a render queue
   above the solid ones. Keep them few: stacked see-through layers across a panel that fills the view are the dearest part
   on a Quest.
8. **Movement** is an Animator or a graph on the pieces, as anywhere else. A cabinet that moves or turns needs
   `_PanelPosition` and `_PanelForward` set again as it goes; a fixed one is set once in its materials.
9. **Presses land on the panel.** Colliders on the pieces would stand out behind the wall, so put one collider on the
   panel and take the hit point from its event ([GameObject events](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/gameobject-api.md)). The piece the
   player means lies on the line from their eye or hand through that point.

It holds up from the side and from close up. It stops at the panel: a head or hand pushed through sees the cabinet's
inside, so put the panel behind a rail or solid glass where players can reach it. Ordinary shaders, particles included,
don't read the mark and stay hidden behind the cabinet. It is for worlds: an inventory item can meet a safety level that
swaps its shaders ([safety levels](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/safety-levels/shaders.md)).

Look at it in a headset, one eye at a time, from the front, from the side and from very close, with a second player's hand in
front of it, then measure the frame with the panel filling the view
([measure-performance](../measure-performance/SKILL.md)).

## SDK docs

The SDK's own pages are the source of truth for component fields, limits and APIs; read the page before relying on an API fact here.

- [reference/performance.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/reference/performance.md)
- [components/rendering.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/rendering.md)
- [building-in-unity/easy-prefabs.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/easy-prefabs.md)
- [javascript-api/gameobject-api.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/gameobject-api.md)
- [safety-levels/shaders.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/safety-levels/shaders.md)
- [shaders/parallax.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/shaders/parallax.md)
- [shaders/stereo.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/shaders/stereo.md)
