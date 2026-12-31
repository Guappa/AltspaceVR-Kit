---
name: light-a-world
description: "Use when lighting a world or a room is too dark after baking: baked and realtime lights, the per-object light limit on Quest, light probes for moving and small things, Bakery settings in code, baking, lightmap resolution, reflection probes (a box probe fitted to each room, outdoors with or without box projection; a shiny floor that reflects the sky indoors, glass or a mirror showing another room or the outdoors), light the page tints or dims per player (start colours in the scene, tint zones), and soft glows from lit or backlit objects or an object that glows itself (a TV that glows behind it, a fixed backlight, backlit signs and panels, LED strips and coves, glowing frames). Also shadows that don't match their objects or stay where something used to stand, probe layout, light leaks, checking a bake, albedo ranges, flicker or strobe limits for comfort, and patchy shading after taking an object out of the bake."
metadata:
  category: "lighting"
  sdk-checked: "4.0.46"
  sdk-checked-on: "2026-12-14"
---

# Light a world

## Files beside this one

Before you plan or build, open each file whose line matches the task.

- [baking.md](baking.md): open it when setting up a world's bake, when a bake fails or its programs won't start, and before starting a bake from code.
- [lights.md](lights.md): open it when adding or tuning a light: lamps, the sun, windows, fires, flicker and strobes, glowing objects and the soft glow round them, or a room of realtime lights.
- [who-receives-what.md](who-receives-what.md): open it when deciding what is lightmapped, what takes light probes and what casts a shadow, when a prop looks wrongly lit or a shadow is missing or left behind.
- [page-tinted-light.md](page-tinted-light.md): open it when the page tints or dims the world's light, for each player or by zone.
- [reflections.md](reflections.md): a probe for each room, shiny floors, glass and mirrors that show the wrong place.

Must hold every time: finish every move, then bake the whole scene once with the world's own baker, then check the bake
(Checking a bake). Lightmaps keep the shadows of where things stood when they were baked; a partial rebake after a move
leaves them behind.

Bakery - GPU Lightmapper is the kit's recommended baker and opt-in, since it is paid (`Assets/Bakery` and
`Assets/Editor/x64/Bakery`, git-ignored except `.meta`; restore from `%APPDATA%/Unity/Asset Store-5.x/Mr F/`, leaving out
`examples` and `docs`; manual: https://geom.io/bakery/wiki/index.php?title=Manual). A world chooses its baker under
`Tools/AltspaceVR-Kit/Lighting` (Bake with Bakery, or Bake with Unity's baker), which writes
`ProjectSettings/AltspaceVRKitLighting.json` to commit; a world that never chose expects Bakery where `Assets/Bakery` is
installed and Unity's baker otherwise. The Bakery steps in [baking.md](baking.md) and [lights.md](lights.md) apply to a world on Bakery; on Unity's baker the same
order holds (moves, one whole bake, the checks). The choice is the creator's: never switch it to get a bake through.

The lighting guards hold that order for every agent:

- A build stops when the scene's lightmaps came from the other baker, or when a baked object or light was moved, added,
  removed or changed since the last bake (each bake records them in `ProjectSettings/AltspaceVRKitBakes/`, to commit).
  The message names what changed. Bake the whole scene once; only when the creator has looked at the lighting and
  accepts it as it is, `Tools/AltspaceVR-Kit/Lighting/Accept the scene as baked` records the scene as it stands.
- The agent hooks refuse a bake with the other baker, or while scripts or packages changed since Unity last compiled (a
  reload mid-bake kills it; a pin bump compiles first), and a build while a guard reports a fault or the scene was saved
  after its last `KitRuleReport.Report()`.
- Each guard has its own switch, on by default, in `page/package.json` under `"altspacevr-kit"` (`bakerGuard`,
  `compileGuard`, `staleBakeGuard`, `checkedBuildGuard`): turn one off only on the creator's say.

## Light probes, in short

A light probe samples the baked light at a point in space, so anything that can't carry a lightmap of its own still
takes the room's light: whatever moves (players' items, grabbables, characters, doors, anything the page shows, hides
or moves) and small or soft things a lightmap would waste texels on. It is the cheap way to light them: no realtime
light, no per-pixel cost for every light in range, just the baked result read where the object stands. Reflection
probes do the same for shine, giving glossy things a reflection without rendering one live.

- Place probes where such objects go and where the light changes (doorways, under roofs, the edge of a shadow), not on
  an even grid through walls.
- Lay every group out in at least two layers (near the floor and above head height), so the probes form tetrahedra: a
  single flat layer gives Unity no volume to blend in
  ([Light Probe Group](https://docs.unity.com/en-us/engine/current/manual/lighting-overview/direct-and-indirect-lighting/light-probes/class-light-probe-group)).
  Place them densely where the light changes and sparsely where it doesn't, and put probes in the dark gaps between
  lamps as well as at the lamps: probes only in the pools blend their light straight across the dark stretch between
  them.
- Use them before reaching for a realtime light to make something moving look lit.
- The details (which objects take probes, probes baked black inside walls, outdoor groups, keeping probe colour
  neutral) are in [who-receives-what.md](who-receives-what.md) and under Reflection probes, below.

## Checking a bake

Run `AltspaceVRKit.SceneChecks.LightmapUvCheck.Report()`: it flags lightmapped ContributeGI meshes with no UV2 and
no importer lightmap-UV generation, and a lightmap-count drop against the last recorded bake. After inspecting a
successful bake, call `LightmapUvCheck.RecordBake()` and commit `ProjectSettings/AltspaceVRKitLightmapCounts.json`.
Do not record an unexplained drop to silence it. Presence alone does not prove UV charts are non-overlapping.
Run `DisabledLightCheck.Report()` too: delete unused disabled baked lights and disabled realtime lights in baked
scenes, or explain which graph enables them. `UnbakedLightGuard` names already-disabled baked lights once per light
per editor session, telling the agent to delete unused ones. These review reports never gate a build.

Look at the result before judging it, in this order:

- The Scene view's Baked Lightmap draw mode shows each surface's texels: a surface with far bigger or smaller texels
  than its neighbours has the wrong Scale In Lightmap. The UV Overlap draw mode marks charts that share texels, which
  bake as blotches ([who-receives-what.md](who-receives-what.md) has the fix).
- Light probe gizmos show the probes as baked: a black one sits inside geometry, and a group with one layer shows as a
  flat sheet.
- The Lighting window's baked lightmaps list says how many maps the bake wrote and how big; a count that changed with no
  change of content is a repack worth explaining.
- Charts that bleed at their edges get Bakery's Adjust UV padding, which re-pads auto-generated lightmap UVs per mesh
  from its area and the lightmap resolution ([Bakery manual](https://geom.io/bakery/wiki/index.php?title=Manual)).

## Lightmap resolution rules

- Lightmaps render at 4096 (kept at 2048 after supersampling) at the project's texel density, set once in the world's
  Bakery settings guard. A Bakery lightmap group made from code takes those same values (the guard's size, auto
  resolution) and never a size of its own: a whole map packed into one smaller atlas gives each texel tens of centimetres,
  and a grave's or a post's shadow vanishes.
- A light leak (light under a wall, a lit strip along a floor's edge) is fixed in the geometry before the resolution:
  walls with real thickness rather than single faces, no mesh poking through another, and the lightmap chart split along
  the seam between the lit and the dark side
  ([light leaks](https://docs.unity3d.com/6000.2/Documentation/Manual/troubleshooting-lightmapping-leaking.html)). Raise
  Scale In Lightmap only for what those leave.
- At 8 texels per metre a texel is wider than a scribed log's overlap, so lamp light on one side of a log wall bleeds onto the
  room behind it: logs between two lit rooms get Scale In Lightmap 3, and 8 beside a lamp.
- Small trim (window frames, door casings) bakes at Scale In Lightmap 5: at 1 a whole frame gets a handful of texels, and the
  ones touching a join see its back-to-back faces and bake dark.
- A sloped ceiling made of one mesh with a planar lightmap chart bakes without seams.

## Reflection probes

Every room mirrors itself, by default, in every world: its glass, metal and polish, and the mirror items players bring.
Two things make that so, and a world needs both ([reflections.md](reflections.md) has the whole method):

1. **A baked probe per room with Box Projection on**, its box fitted to the walls, floor and ceiling. Outdoors one plain
   probe usually does.
2. **The scene's default reflection kept on the player's room.** On PC some shaders never read a probe, only that one
   default picture for the whole world. `Tools/AltspaceVR-Kit/Lighting/Make reflections follow the player's room` builds the graph that
   switches it as the player walks. Run it after every bake.

Then run `KitRuleReport.Report()`: its `room-reflections` rule names glass, metal and polish that mirrors another place.

## SDK docs

The SDK's own pages are the source of truth for component fields, limits and APIs; read the page before relying on an API fact here.

- [shaders/overview.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/shaders/overview.md)
- [reference/performance.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/reference/performance.md)
- [components/player-setup.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/player-setup.md)
