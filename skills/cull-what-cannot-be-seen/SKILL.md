---
name: cull-what-cannot-be-seen
description: "Use when a world has rooms or areas hidden from each other: occlusion culling (and Unity deprecating its baked form), occluder settings outdoors, and drawing only what can be seen from where the player stands. Also when rooms the player can't see still cost frames."
metadata:
  category: "performance"
  sdk-checked: "4.0.45"
  sdk-checked-on: "2026-12-11"
---

# Cull what cannot be seen

## Occlusion culling

- Unity marks baked occlusion culling deprecated, to be removed in a future release, and hides its window in new
  projects
  ([occlusion culling troubleshooting](https://docs.unity.com/en-us/engine/6000.7/manual/cameras/occlusion-culling/troubleshooting)).
  Use it while the SDK still rebakes it, but treat the page's own view switching (below) as the half that lasts: a world
  whose zones and views already keep its frame on Quest loses little when the baked data goes.
- Occluder Static goes on closed solid shell: floors, ceilings, roofs, foundations, the chimney stone **and the walls**.
  Never on railings, glass, stairs, trusses or props: the SDK rebakes occlusion on every build, with the scene's own
  Occlusion Culling bake settings (smallest hole included), so anything porous can hide what stands behind it and make
  it pop. Walls are the biggest culling win in a
  building of rooms.
- Add an Occlusion Area around where players can stand, or Unity spreads view cells over all static geometry (the forest
  48 m out). Doors move, so they can't occlude; the page script hides what can't be seen from the player's room instead
  (below).
- With walls occluding, exterior objects behind walls cull themselves: no need to delete things nobody sees from inside.
- A LOD Group whose last level is Culled is a per-object distance cull with no script (camera cull distances are set from
  C# on the player's camera, which we don't own). Use hard switches at distances that hide the pop: cross-fade draws both
  levels and its dithering is alpha clip.
- Outdoors, occlusion culling costs CPU and pays only against overdraw: mark only big solid shapes (cliffs, walls,
  buildings) Occluder Static, and raise Smallest Occluder toward the size of those shapes, and Smallest Hole with it,
  which also shrinks the data and the bake
  ([Occlusion Culling window](https://docs.unity.com/en-us/engine/current/manual/cameras/occlusion-culling/window)).
  Keep each occluder watertight (a closed mesh, no gaps between the pieces of a cliff ring): the bake sees through a gap
  and culls nothing behind it.

## Drawing only what can be seen from where you stand

For rooms and views near each other. Areas a player only reaches by a jump can switch off whole, graphs and colliders too:
[switched-areas.md](../make-scene-transitions/switched-areas.md).

Occlusion culling can't use doors, open archways or long sightlines, so the page also switches off, on the local client,
whatever can't be seen from where the local player stands. It is measured, never guessed. The kit has no tool for this: the
world writes its own editor tool that measures, and its own page table. A world uses one of two systems: merged view groups
(this section) for a house of a few rooms whose static props are merged anyway and whose doors are solid, so a shut door hides
the room behind it; or render-only room views (next section) for a building of rooms off corridors, where doors stand open for
long stretches or have windows, so door states never count.

- **Zones**: box triggers (a user layer from the SDK's [layers](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/layers.md) page, BS Object Id, BS Collider Events) covering everywhere a player can stand, one per room
  and two for a big room. Zone tops sit under the ceiling, a little below the floor above, so a player upstairs doesn't
  also count as in the room underneath.
- **Measuring**: with the props unmerged, the tool renders the six cube views from a grid of eye points under a metre apart in
  each zone, seated and standing, with every object in its own flat colour (blended glass left out, cut-outs keep their
  holes), once with the doors shut and once open. An object covering more than a few pixels from some eye counts as seen.
  Seen only with doors open, the view needs the door of the room the viewer stands in, or else of the room looked into:
  always a necessary door, so the page can only show too much.
- **Groups**: props with the same set of zones (and doors) merge together, subject to
  [optimize-meshes-and-materials](../optimize-meshes-and-materials/SKILL.md), Fewer renderers. Near-identical
  sets are combined, or a tiny set released to draw everywhere, by comparing the views with
  [measure-performance](../measure-performance/SKILL.md), not a fixed weight per draw. Merge only within one part of the
  building, or a ceiling seen from both floors drags a whole floor's props along. Props seen from every zone stay ungrouped.
- **Page**: the tool writes the zones and groups into a data file the page imports. A group is shown while the local player is
  in a zone that sees it, through any door it names being open; in no zone, everything shows; if a zone object is missing,
  nothing is hidden.
- Rerun the tool once after a batch of moved props, walls or zones, not after each move; it re-merges, so lightmaps and
  occlusion need one rebake after it.
- Check it from the avatar, not a free camera: hiding follows the local player, so a Scene-view camera elsewhere sees holes.
- Never hide synced or grabbable objects (they aren't merged, so they never are).

## Render-only room views (for a building of rooms off corridors)

The one rule: nobody ever sees a room that isn't drawn. Everything below either serves it or errs toward drawing more.

- **Where the player stands is the only condition.** Each zone's list is measured with every door open, the most anyone can
  see from it, so it holds whatever the doors do. Glass never blocks a view.
- **What is always drawn**: anything outside every room, the door leaves, anything the page finds by BS Object Id (it may move
  or switch it), and anything a clip moves. A clip that only changes its own renderer (blinking, scrolling) travels with the copy.
- **Each floor's corridor** is a view like a room, drawn from every zone whose height it shares (a stairwell reaching two floors
  takes both) and from other floors only where measured. The corridor rules below work per floor, never across them.
- **Hiding only stops drawing.** The page can switch only whole objects, which would take colliders, seats and triggers
  with them. So each room's renderers are copied, render-only, under one view object per room: the mesh,
  `EditorUtility.CopySerialized` of the MeshRenderer (materials, lightmap settings, probes, shadows) and the static flags.
  The originals stop drawing and keep everything else. A clip that only switches its own renderer (a blinking lamp) is copied
  too and the original's switched off, or it would turn the original back on. Before each run every original draws again, and
  afterwards any original not drawing without a copy is turned back on and reported.
- **Colliders and seats stay on.** Static colliders cost almost nothing per frame, while switching them makes physics rebuild;
  a seat switched off under someone sitting in it can lose its state. Check a room has no looping sound, particles or realtime
  light before assuming drawing is its only cost.
- **Props follow where they stand, not their group**: a prop switches with the one room whose zone, grown a little, holds its
  whole bounds; one reaching outside every room, or fitting two, is never hidden, so hang a prop on a wall only one room owns.
  The copy stays where the prop stood at the last rebuild, so rebuild the views once after a batch of moves.
- **A space reaching below its own floor** (a pit, a hall open to the floor below) has a second zone down there. It shares views
  only with zones level with it and below it, never from one above, or the rooms off the lower floor draw the floors above.
- **Zones**: rooms are inset from their walls, so a doorway is in no zone and everything draws there. A long corridor is cut into
  short zones, each also drawing what its neighbours see. A room's strip along its door's wall is a zone of its own, as it
  looks out along the corridor at angles too shallow to catch by sampling: it draws whatever the corridor zones by its door
  draw. A room whose door faces down the corridor takes that list everywhere inside.
- **Measuring**: eye points include both edges of each zone (a corner by a door sees furthest) and heights from seated to a tall
  player standing on a table; a single pixel counts as seen. Each doorway is drawn as a solid panel in its room's colour, except
  from inside that room, so seeing any of a doorway counts as seeing the room. A panel also hides what lies behind it, so each
  eye renders a second time without panels and both count.
- **Archways** (open, doorless openings between rooms) join two rooms' lists: each takes what the other was measured to
  see, one step only, or a whole open-plan floor ends up in one list.
- Sampling alone missed thin sightlines every time it was tried (room corners beside a door, a long look down a corridor into a
  side room): make the rule conservative where geometry says views reach far, then prove it.
- **The page** draws the union of the lists of every zone the player is in; in none, everything. Presence counts only
  `event.detail.user?.isLocal` contacts, and every few seconds all zones forget their counts and report again, so a missed enter
  or exit can't stick (while they recount, everything draws).
- **Prove it** with a second editor tool after any change that could alter what's visible (geometry, doors, props): from eye
  points the measurement never used it renders the six directions as flat colours with glass counted too and no doorway panels,
  with every door shut and again open, and any view seen that the table hides there is a failure. Both tools take minutes, so slice
  their work as [drive-unity-with-mcp](../drive-unity-with-mcp/SKILL.md) says.
- Rebuilding a floor or its props rebuilds the views (unmeasured, every zone draws everything); measure, check, then
  bake, so the copies carry the lightmaps.

**Stale occlusion data culls the wrong objects.** Umbra's data refers to the renderers it was baked with; after a re-merge
they are new objects, and walls and books flicker out as you cross its view cells. Clear it (`StaticOcclusionCulling.Clear()`)
after any merge and rebake at the end; the SDK rebakes it on every build anyway.

## SDK docs

The SDK's own pages are the source of truth for component fields, limits and APIs; read the page before relying on an API fact here.

- [reference/performance.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/reference/performance.md)
- [building-in-unity/layers.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/layers.md)
