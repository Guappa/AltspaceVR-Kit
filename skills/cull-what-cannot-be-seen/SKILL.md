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
whatever can't be seen from where the local player stands. It is measured, never guessed. A world uses one of two
systems: merged view groups (this section) for a house of a few rooms whose static props are merged anyway and whose
doors are solid, so a shut door hides the room behind it; or render-only room views (next section) for a building of
rooms off corridors, where doors stand open for long stretches and have portholes, so door states never count there.

- **Zones**: box triggers (a user layer from the SDK's [layers](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/layers.md) page, BS Object Id, BS Collider Events) covering everywhere a player can stand, one per room
  and two for a big room (a `ViewZones` group, plus an `UpperFloorZone`). Zone tops sit under the ceiling, a little below the
  floor above, so a player upstairs doesn't also count as in the room underneath.
- **Measuring**: A `Measure Room Visibility` editor tool (`RoomVisibility.cs`) unmerges, then from a
  0.9 m grid of eye points in each zone (seated 1.1 m and standing 1.75 m, never above the zone's top) renders the six cube
  views with every object in its own flat colour (`ViewIdCapture.shader`; blended glass left out, cut-outs keep their
  holes), once with the doors shut and once open. An object covering at least 6 pixels from some eye counts as seen.
  Seen only with doors open, the view needs the door of the room the viewer stands in, or else of the room looked into:
  always a necessary door, so the page can only show too much. It takes about 25 s.
- **Groups**: props with the same set of zones (and doors) merge together, under `MergedProps/MergedViewNN`, subject to
  [optimize-meshes-and-materials](../optimize-meshes-and-materials/SKILL.md), Fewer renderers. Near-identical
  sets are combined, or a tiny set released to draw everywhere, by comparing the views with
  [measure-performance](../measure-performance/SKILL.md), not a fixed weight per draw. Merge only within one part of the building (hall, wing, upper floor, outside), or a
  ceiling seen from both floors drags a whole floor's props along. Props seen from every zone stay ungrouped.
- **Page**: the tool writes `VIEW_ZONES`/`VIEW_GROUPS` into `script.js` between marker comments (only `index.html` and
  `script.js` are uploaded). A group is shown while the local player is in a zone that sees it, through any door it names
  being open; in no zone, everything shows; if a zone object is missing, nothing is hidden.
- Rerun the tool once after a batch of moved props, walls or zones, not after each move; it re-merges, so lightmaps and
  occlusion need one rebake after it.
- Check it from the avatar, not a free camera: hiding follows the local player, so a Scene-view camera elsewhere sees holes.
  The report lists, per zone, renderers drawn against renderers seen; the check that matters is which room's props each
  zone draws.
- Never hide synced or grabbable objects (they aren't merged, so they never are).

## Render-only room views (for a building of rooms off corridors)

The one rule: nobody ever sees a room that isn't drawn. Everything below either serves it or errs toward drawing more.
Tools: `Editor/RoomViews.cs` (zones, copies, measuring, the page table), `ViewMeasure.cs` (ID renders),
`RoomViewCheck.cs` (the proof), `DoorLeaves.cs`; the generator's views script writes each space's parts and zone box.

- **Where the player stands is the only condition.** Never door states: doors stand open for long stretches, people walk
  through rooms in seconds, and a door with a porthole is a window even shut. Each zone's list is measured with every door
  open, the most anyone can see from it, so it holds whatever the doors do. Glass never blocks a view.
- **What is always drawn**: anything outside every room, the door leaves, anything the page finds by BS Object Id (it may move or switch it), and anything a clip moves (a specimen
  drifting in its tube). A clip that only changes its own renderer (blinking, scrolling bubbles) travels with the copy.
- **Each deck's hub** (its corridor, seen from every room on the deck through the portholes) is a view like a room, drawn
  from every zone whose height span it shares (a stairwell reaching two decks takes both hubs) and from other decks only
  where measured. Neighbour dilation, doorstep lists and the door-down-the-corridor rule work per hub, never across them.
- **Hiding only stops drawing.** The page can switch only whole objects, which would take colliders, seats and triggers
  with them. So each room's renderers are copied, render-only, under one view object per room (`Ship/Views/<Room>View`):
  the mesh, `EditorUtility.CopySerialized` of the MeshRenderer (materials, lightmap settings, probes, shadows) and the
  static flags. The originals stop drawing and keep everything else. A clip that only switches its own renderer (a blinking
  lamp) is copied too and the original's switched off, or it would turn the original back on. Before each run every
  original draws again, and afterwards any original not drawing without a copy is turned back on and reported.
- **Colliders and seats stay on.** Static colliders cost almost nothing per frame (PhysX only keeps them in its broad
  phase), while switching them forces broad-phase rebuilds; a seat switched off under someone sitting in it can lose its
  state. Rendering is the cost worth switching; check a room has no looping sound, particles or realtime light before
  assuming the same.
- **Props follow where they stand, not their group**: a prop switches with the one room whose zone, grown by 0.3 m, holds its
  whole bounds; one reaching outside every room, or fitting two, is never hidden. The user can move props freely, but the
  copy stays where the prop stood at the last views rebuild, so rebuild them once after a batch of moves. A
  prop on a wall two rooms share fits both and is never hidden: hang it on a wall only one room owns.
- **A space reaching below its own floor** (a hold open down to the deck below, a reactor's pit) has a second zone down
  there: standing on the hold's floor counts as the lower deck, and whatever rises out of the pit stays the room's. Such a
  space shares through an archway from the zones level with it and below it (the floor looks up and out through the
  catwalk's archways; the check caught it seeing 50 m down the deck above), never from a zone above it, and a doorstep's
  list spreads only to zones level with its door, or the rooms off the lower floor would draw the decks above.
- **Zones**: rooms are inset from their walls (so a doorway is in no zone, where everything draws), up to just under the
  ceiling. A long corridor is cut into 4 m zones; each also draws what its neighbours two zones away see. A room with a
  door is cut into its doorstep (the 1.5 m strip along the door's wall) and the rest: the doorstep's corners look out
  along the corridor at the shallowest angles, too fine to catch by sampling, so the doorstep draws whatever the corridor
  zones within 1.5 m of its door draw. A room whose door faces down the corridor (the bridge, the airlock) sees along it
  from everywhere inside, so all of it takes its doorstep's list.
- **Measuring**: from eye points every 0.5 m, both edges of each zone included (a corner by a door sees furthest), at 1.0,
  1.45, 1.9 and 2.35 m (a tall player standing on a table), the six cube faces are rendered at 160 px (measured on SDK 4.0.37) with every opaque
  object in a flat colour naming its view (anything else one occluder colour); a single pixel counts as seen. Each doorway
  is drawn as a solid panel in its room's colour (left out when measuring from that room), so seeing any of a doorway counts
  as seeing the room: a whole doorway is a far bigger target than the sliver of room glimpsed through it. A panel also hides
  everything behind its doorway, which matters once rooms open into rooms, so each eye renders a second time without
  panels and both count. Glass lets views through. About 10 minutes for decks A and B.
- **Archways** (open, doorless openings between rooms) join two rooms' lists: each takes what the other was measured to
  see, one step only, since any sightline out through an archway runs on through the room beyond. Chaining the rule
  would merge a whole open-plan deck into one list. A doorway's depth hides the room behind it at grazing angles, so single doors are
  seen into from about 10 m along the corridor and wide double doors from 20 m and more. Deck A: deep in a room, 3.6 of 22
  views draw on average (2 at least); in the corridor and on doorsteps about 14.
- Sampling alone missed thin sightlines every time it was tried (room corners beside a door, the bridge looking 23 m down
  the corridor into a side room): make the rule conservative where geometry says views reach far, then prove it.
- **The page** (`showVisibleViews`, table between marker comments in `script.js`): the union of the lists of every zone the
  player is in; in none, everything. Presence counts only `event.detail.user?.isLocal` contacts, and every 10 s all zones
  forget their counts and report again, so a missed enter or exit can't stick (while they recount, everything draws).
- **Prove it** with a `Check Room Views` editor tool after any change that could alter what's visible (geometry, doors,
  props): from eye points the measurement never used (0.6 m grid, heights shifted 15 cm) it renders the six directions as
  flat colours with glass counted too and no doorway panels, with every door shut and again open, and any view seen that
  the table hides there is a failure. Deck A: 39,016 eye points, about 3 minutes, 0 failures. It found the portholes on its
  first run. Comparing lit renders with everything drawn against only what the table draws works too, but is ten times
  slower. Either takes longer than an editor bridge call waits: start the menu item on the editor's next tick
  (`EditorApplication.delayCall`) and wait for its report in `Captures/room_view_check.txt`.
- Rebuilding the deck or the props rebuilds the views (unmeasured: every zone draws everything); measure, check, then
  bake, so the copies carry the lightmaps.
- A new deck is measured on its own (a `Measure Room Views On Deck` tool given the deck): its zones and those of the spaces above
  whose floor opens down into it; every other zone keeps the list the page already has, so put the measured lists back
  first if a rebuild reset them. Check the same zones by name (`RoomViewCheck.Check(scene, prefixes)`).

**Stale occlusion data culls the wrong objects.** Umbra's data refers to the renderers it was baked with; after a re-merge
they are new objects, and walls and books flicker out as you cross its view cells. Clear it (`StaticOcclusionCulling.Clear()`)
after any merge and rebake at the end; the SDK rebakes it on every build anyway.

## SDK docs

The SDK's own pages are the source of truth for component fields, limits and APIs; read the page before relying on an API fact here.

- [reference/performance.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/reference/performance.md)
- [building-in-unity/layers.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/layers.md)
