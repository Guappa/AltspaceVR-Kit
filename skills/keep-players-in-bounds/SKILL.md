---
name: keep-players-in-bounds
description: "Use when players must not leave an area, walk out of the play area, fall off the map or teleport where they shouldn't: guards that send them back to the spawn."
metadata:
  category: "world"
  sdk-checked: "4.0.50"
  sdk-checked-on: "2026-12-25"
---

# Keep players in bounds

## Keeping players in bounds

Players teleport onto any collider the arc reaches on a
[layer that allows it](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/layers.md): roofs, hull tops, ledges outside the windows. Every world gets guards
that send anyone who lands outside back to the spawn. Cap the arc too with Scene Settings `TeleportMaxRange` (metres along the ground; 0 keeps each player's own range) where a short reach keeps it off roofs. The app's own safety net
([scene settings](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/scene-settings.md)) catches anyone who falls below `SafetyNetHeight`, unless the world switches it off.

A return point needs solid ground too: run the [spawn-floor check](../publish-a-world/SKILL.md) before upload.
Respawning onto a missing floor only repeats the fall.

- A guard is the SDK's `BSTeleporter` on a trigger box on a user layer (the SDK's [layers](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/layers.md) page): override destination the BS Spawn object, Stop
  Velocity on, cooldown 1 s, Show Runtime Visual and Destination Image off. Code sets them through the
  component's public properties, and Destination Image, which has none, through `SerializedObject`. A guard needs no mesh, but adding the teleporter in the editor gives it the
  SDK's portal mesh and renderer (its `Reset`), which the editor draws even with Show Runtime Visual off: delete both
  right after adding it, or every guard shows as a portal in the Scene view. It moves
  the player's whole rig onto the destination, so the landing is the spawn however big the guard is.
- Every guard takes an SDK object ID, even with no mesh or page script: the teleporter adds a BS Object Id
  ([BSObjectId](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/multiplayer/overview.md#bsobjectid)). Aim for a
  few dozen guards for a whole outdoor map. For any cell-based guards below, greedily merge adjacent cells with the
  same bottom and top heights into as few rectangles as the merge can make, one guard per rectangle, never one per
  grid cell. Merge only eligible cells, preserving every clearance and exclusion.
- An outdoor map keeps players inside the map, never off what stands in it: no guard catches a player on a roof, fence
  or wall inside the bounds; whether they can get up there at all is that surface's layer
  ([place-furniture-and-props](../place-furniture-and-props/SKILL.md), Hand-solid scenery). The solid scenery (cliffs,
  mesas) is what stops a player walking; guards only catch a teleport past it. The walkable area is everywhere a player
  gets to on foot, found by walking a 0.5 m grid out from the spawn and every open area (ground found from knee height
  over the last step, so the walk runs on under a leaning cliff; no step up over 0.45 m or across a face), so it runs to
  the foot of every cliff. A designed rectangle or a top-down ray stops short of it and puts guards on open ground in
  front of the rock. Build the large-slab out-of-bounds shell below first as the main guard. Columns fill only the band
  between the walkable edge and the shell where the shell can't reach: unwalkable cells joined to the grid's edge,
  with shell-covered cells left out, merged by the rule above. They run from below the ground to over the highest cliff;
  keep every outdoor guard 0.6 m off the nearest walkable spot so a player against a cliff stays put. A walk that gets
  past the ring means a gap to close. An unwalkable pocket ringed by walkable ground (a building's
  footprint, a fenced plot) is inside the map and gets no column: the app's fly-to-target teleport carries a player
  through the air, so a column there catches every flight that passes over it. A column's "nothing walkable near" test
  samples no coarser than the walk grid, or a one-cell walkway (a stair between rails) falls between samples and gets a
  column on it; the after-check tests every walked spot for a guard, not a sparse grid, run in slices as
  [drive-unity-with-mcp](../drive-unity-with-mcp/SKILL.md) (Keeping the editor responsive) says. The surface guards below are for
  a building's outside, where standing on the roof is out of bounds.
- Combine these guard volumes as needed:
  - **An out-of-bounds shell** is the main guard: large slabs outside the map's bounds, or from 0.5 m outside a
    building's bounds, to 1 km away on every side, above, and below where there is no ground. Keep the outdoor
    clearance above. Anyone through a wall, off an edge or flying away is caught, whatever the route.
  - **Walkable outside surfaces** (roofs, ledges): a box from 5 cm above the surface to 2.6 m over it. Drop rays on a
    0.25 m grid from above the building; a ray's first walkable hit (normal y at least 0.6) is outside. Skip any cell
    whose box would contain a wall, so no guard reaches through a wall into a room; a standing avatar's 0.25 m radius still
    reaches the next cell's guard.
  - **Wall slabs** where the shell sits far from a wall (an irregular building's inner walls): 1 m thick and 100 m tall,
    just outside the wall, so getting through it sends a player back at once.
  - **A roof slab** over the whole footprint, from just inside the roof's top surface up to the shell, so touching the roof
    anywhere sends a player back even where the cell grid leaves a gap. The roof itself must be solid: a visible roof
    plate without a collider lets a teleport land on the ceilings under it, with the player's head through the roof.
- A teleport aimed straight up lands on the ground found just above where the arc meets the ceiling: from under another
  deck that is its floor (fine), from under the top deck the roof, where only a guard catches it. Each ceiling leading
  out gets a 2 cm collider just under it on the Invisible layer (the SDK's [layers](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/layers.md) page), which stops the arc with the red cross; guards stay
  as the fallback. Place them by casting up from every floor cell, only where the ceiling is at least 2.1 m above
  anything an avatar can stand on within its radius, so no cap ever touches a standing player and stairwells stay open.
- Anything with a recess a teleport can reach gets it filled: a window set back in a deep reveal leaves a sill a player
  lands on and wedges in. A collision-only block fills the wall's hole up to the glass, flush with the wall face, so to the
  arc the wall is flat there.
- The walk and the guard check stand only on layers a player can stand on (the SDK's table): a roof, a rock top or a cliff
  cap on a layer that is solid but never ground ([layers](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/layers.md)) is solid to the walk but never ground, or the walk climbs onto it and the guards over it go.
- Generate the guards from the geometry with their own tool rather than placing them by hand, run it on its own (not
  inside a full rebuild) for the area whose geometry changed, and check them after each build: every outside spot where a standing avatar fits lies inside a guard, and no guard
  touches an avatar on any floor point indoors, on the spawn or at a seat's exit. Count only spots where the avatar's capsule
  (0.25 m radius, 1.9 m tall) fits; one pressed into the hull or standing on a high shelf under the ceiling is nowhere anyone
  stands.
  Report the guard count (shell slabs, merged columns and building guards, plus their total) and the whole scene's
  BS Object Id count, including inactive objects. Compare guards with the target above and scene IDs with the installed
  SDK's documented limit, read from its
  [BSObjectId docs](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/multiplayer/overview.md#bsobjectid).
  If that version states no numeric limit, report that gap and use the measured guidance in
  [start-a-world](../start-a-world/SKILL.md), not an invented SDK limit. If counts leave too little room, improve the
  shell coverage and rectangle merge, then rerun the full coverage and every-walked-spot checks; never save IDs by
  leaving escape gaps or moving guards onto walkable ground.

## SDK docs

The SDK's own pages are the source of truth for component fields, limits and APIs; read the page before relying on an API fact here.

- [building-in-unity/layers.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/layers.md)
- [javascript-api/scene-settings.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/scene-settings.md)
- [building-in-unity/large-worlds.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/large-worlds.md)
- [multiplayer/overview.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/multiplayer/overview.md)
