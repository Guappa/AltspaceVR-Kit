---
name: light-a-world
description: "Use when lighting a world or a room is too dark after baking: baked and realtime lights, the per-object light limit on Quest, light probes for moving and small things, Bakery settings in code, baking, lightmap resolution, reflection probes (a box probe fitted to each room, outdoors with or without box projection; a shiny floor that reflects the sky indoors), light the page tints or dims per player (start colours in the scene, tint zones), and soft glows from lit or backlit objects or an object that glows itself (a TV that glows behind it, a fixed backlight, backlit signs and panels, LED strips and coves, glowing frames). Also shadows that don't match their objects or stay where something used to stand, probe layout, light leaks, checking a bake, albedo ranges, flicker or strobe limits for comfort, and patchy shading after taking an object out of the bake."
metadata:
  category: "lighting"
  sdk-checked: "4.0.46"
  sdk-checked-on: "2026-12-14"
---

# Light a world

Must hold every time: finish every move, then bake the whole scene once with the world's own baker, then check the bake
(Checking a bake). Lightmaps keep the shadows of where things stood when they were baked; a partial rebake after a move
leaves them behind.

Bakery - GPU Lightmapper is the kit's recommended baker and opt-in, since it is paid (`Assets/Bakery` and
`Assets/Editor/x64/Bakery`, git-ignored except `.meta`; restore from `%APPDATA%/Unity/Asset Store-5.x/Mr F/`, leaving out
`examples` and `docs`; manual: https://geom.io/bakery/wiki/index.php?title=Manual). A world chooses its baker under
`Tools/AltspaceVR-Kit/Lighting` (Bake with Bakery, or Bake with Unity's baker), which writes
`ProjectSettings/AltspaceVRKitLighting.json` to commit; a world that never chose expects Bakery where `Assets/Bakery` is
installed and Unity's baker otherwise. The Bakery sections below apply to a world on Bakery; on Unity's baker the same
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
  neutral) are under Who receives what and Reflection probes below.

## Settings live in code

- A world's bake settings live in its `Assets/<World>/Editor/BakerySettingsGuard.cs`, which restores them after every script
  reload (Bakery's window otherwise writes its defaults over them), on opening the scene and before every bake. Change them
  there, not in the window.
- The app has no Bakery scripts or shaders ([Bakery manual](https://geom.io/bakery/wiki/index.php?title=Manual)), so: Project Settings > Bakery > **Use LightingDataAsset map/renderer link** stays
  on (Unity's LightingDataAsset carries the maps); directional mode only None / Baked Normal Maps / Dominant Direction (RNM, SH/MonoSH and Bakery Volumes need Bakery shaders, and the LightingDataAsset link doesn't work with RNM or SH); light probes L2.
- The kit's worlds bake with directional mode None, the cheapest of those. A normal map on a lightmapped surface then
  shows only where something other than the lightmap lights it: reflection probes, light probes on a probe-lit object,
  and realtime lights (a spill light on a curtain). Keep a normal map where those reach the surface and drop it on
  matte baked scenery, modelling a bevel you can see instead
  ([optimize-meshes-and-materials](../optimize-meshes-and-materials/SKILL.md)).
- **Always render reflection probes** stays on: each bake makes a new LightingDataAsset and only Bakery's probe render puts
  the reflection cubemaps back into it. The scene's default reflection is a custom cubemap; we recommend the neutral
  gradient under Reflection probes below.
- On a new PC ([Bakery manual](https://geom.io/bakery/wiki/index.php?title=Manual)) run Bakery > Utilities > Detect optimal settings once and pick "Set recommended as default": the legacy CUDA
  and OptiX 6 bakers fail on current GPUs. RTX mode is required on RTX 30-series and newer GPUs and is bake-time only; the baked maps work for every player.
- The detected hardware flags live per project in `Assets/Bakery/ftGlobalStorage.asset`, so a new world starts with
  defaults that claim every baker runs and picks one that crashes ("Failed to load OptiX library"). Run the detection in
  the new project, or copy the `runs*` and `foundCompatibleSetup` values from a world that bakes.
- "<program> launch failed" (`ftraceRTX9 launch failed`) and nothing baked has two causes. Bakery launches its programs
  with their output going to `.ftracelog.txt` and `.denoiserlog.txt` in `Assets/Editor/x64/Bakery`, and an install
  without them (extracted from the package rather than imported) fails every launch: create the two empty files. An
  editor launched from an agent's shell inherits the shell's process job and fails every launch too: the creator
  restarts Unity from Hub or a shortcut ([drive-unity-with-mcp](../drive-unity-with-mcp/SKILL.md)). Either way the bake
  still changes the scene's atlas layout without writing a single lightmap (below).
- **Supersampling**: render at twice the kept density and let Bakery scale the colour maps down on import ("Scale per map
  type"). Bakery's divisor is `2^(int)((1 - value) * 6)`; float rounding can land one power short (2/3 gives a half, not a
  quarter), so the guard adds half a step. The atlas padding counts rendered texels, so it grows with the supersampling.

## Baking from code

`EditorWindow.GetWindow<ftRenderLightmap>()`, `LoadRenderSettings()`, `RenderButton(false)`, then wait (in a background
shell loop, not on Unity's thread) until `<Scene>_LM0_final.hdr` is newer than a marker file, `Assets/Bakery/_tempScene.unity`
is gone and, where the scene has reflection probes, a `ReflectionProbe-*.exr` is newer too (a scene without them never writes
one, so a loop waiting for it never ends); a bake takes a couple of minutes. Scene objects can't be found while a bake runs, and a
script recompile mid-bake can kill it: don't refresh Unity until it finishes. The probe pass saves `_tempScene.unity`, which
the Builder counts as a second scene; the guard deletes it when the bake finishes. Bake once per batch of changes, once
the creator agrees (or `askBeforeBake` is off), not per request.

A bake whose programs fail still repacks the atlases and links renderers to maps that were never written: the scene then
renders stale maps on the wrong objects and an unwritten atlas as a null entry, which reads as flat bright colour. A bake
counts as done only when the console has no "launch failed", every `<Scene>_LM*_final.hdr` is newer than the bake's
start, and every `LightmapSettings.lightmaps` entry has a colour map. A watcher that never fired means the bake failed, not
that it was slow.

The bake is the last scene change before the stamp; run only the hook-up whose input changed, before the bake, never
all of them out of habit. A hook-up run after it rebuilds renderers the bake stored in
`ftLightmapsStorage.bakedRenderers`; their slots go empty and the app draws them with no lightmap, lit by ambient alone:
bright and shadowless, while every map file still looks right. Comparing map files or probes never shows it; count the
empty slots. The stamp step refuses a scene with any (an editor check such as `BakeIntegrity.CheckIntact` in the stamp step), and a CI
test reads the committed scene for the same (for example `page/test/sceneBake.test.ts`).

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
  bake as blotches (Who receives what, below, has the fix).
- Light probe gizmos show the probes as baked: a black one sits inside geometry, and a group with one layer shows as a
  flat sheet.
- The Lighting window's baked lightmaps list says how many maps the bake wrote and how big; a count that changed with no
  change of content is a repack worth explaining.
- Charts that bleed at their edges get Bakery's Adjust UV padding, which re-pads auto-generated lightmap UVs per mesh
  from its area and the lightmap resolution ([Bakery manual](https://geom.io/bakery/wiki/index.php?title=Manual)).

## Lights

- Judge baked brightness on a Quest as well as a PC: the same lightmaps measured darker on a Quest in one
  world, and the platform disputes how much, so check your own world on both. If a world brightens
  its bake for Quest, keep that as one shared factor on every baked light and the skylight, set where the lights are
  created, never per light.
- Before reaching for a brightness factor, check the Android Lightmap Encoding in the Player settings: Low Quality
  stores lightmaps as dLDR and clamps anything brighter than 2
  ([lightmap encoding](https://docs.unity.com/en-us/engine/current/manual/lighting-overview/direct-and-indirect-lighting/lightmap-data/lightmaps-technical-information)),
  which dims every bright pool on Quest alone. The kit keeps it Normal
  ([optimize-meshes-and-materials](../optimize-meshes-and-materials/SKILL.md), Textures and memory); we recommend
  confirming that before any factor, because a factor on top of a clamp brightens the shade and leaves the pools flat.
- Every baked Unity light has a Bakery light on the same object, matched as the inspector's "Match lightmapped to real-time"
  does; the trilight ambient is a `BakerySkylight`; emissive materials bake on their own.
- A Bakery sun with its shadowmask off bakes as Unity's Subtractive mode: static things cast no live shadows, so a
  moving thing's live shadow passes through a table top onto the baked shade under it, and darkens a lightmap down to
  the realtime shadow colour (`RenderSettings.subtractiveShadowColor`). Left at its default, that colour is far darker
  than baked shade, and every held or dropped prop draws a black outline through what it rests on. Set it in the
  lighting generator to the baked shade's light on open ground, read off the lightmaps (the sky-lit shade on
  open ground), so live and baked shadows match. Moving props keep
  their shadows: one held by a player would look wrong without one beside everyone else's.
- A Bakery cone light aims along its `directionMode` axis (NegativeY by default); set PositiveZ when it sits on a Unity spot
  light, which aims along +Z.
- Emissive materials made from code need GI flags `BakedEmissive`; with `None`, URP drops `_EMISSION` on save. Keep a lamp
  shade's emission realtime when its colour would otherwise bake onto nearby wood, and a held or moving prop's
  `RealtimeEmissive`, which bakes nothing and survives URP's check.
- Every light needs a visible fixture, and a light inside a bulb, shade or housing that casts bakes nothing. We
  recommend lightmapping a fixture with the wall it hangs on (Contribute GI, a raised Scale In Lightmap) with Cast
  Shadows off, so it bakes lit like its surroundings without blocking its own light; probe-lit, a small fixture takes the dark average of
  probes metres away and reads as a black lump on a lit wall. The kit's bake hook (Who receives what) turns casting on
  for every static renderer during a bake, fixtures included, so with the hook check after each bake that every
  fixture's light still reaches past its housing. A lamp that stands out from a wall or
  ceiling is a prop carrying its own light: its prefab holds the light beside the housing, so moving or copying the
  lamp moves its light too (rebake after).
- The bake sees doors shut; a door can name a realtime spill light its Animator or graph fades in as it opens.
- A light that flickers stays out of the bake entirely: a realtime light with no shadows, and its fixture's glowing faces
  exported as their own part with no static flags, so neither the light nor the glow bakes into the walls. One Legacy clip
  drives the light's intensity and the part's `material._EmissionColor`, keyed from the sound's loudness (off in the
  silences, flashing on the crackles within the flash limit below), and the sound's loop is cut to exactly the clip's length. A Sync Loop in the
  scene restarts it on every whole cycle of the shared clock ([write-the-page-script](../write-the-page-script/SKILL.md),
  Shared time), which keeps sound and light locked and every player in step.
- A flicker or strobe flashes no more than three times a second, counting each bright and dark pair as one flash, above
  all where it lights a large part of the view (a corridor, a whole room): WCAG sets that threshold for photosensitive
  viewers ([three flashes](https://www.w3.org/WAI/WCAG22/Understanding/three-flashes-or-below-threshold.html)), and Meta
  warns that sudden changes in brightness cause discomfort
  ([lighting and effects](https://developers.meta.com/horizon/design/lighting-and-effects/)). When keying a flicker clip
  from a sound, merge crackles closer than a third of a second into one flash and ease the rest, so the light follows
  the sound's rhythm without strobing; a small lamp seen from afar may flicker faster, since it fills little of the
  view. The comfort pass in [design-for-comfort-and-access](../design-for-comfort-and-access/SKILL.md) checks it.
- We recommend lightmapping a door or gate leaf as it stands shut (Contribute GI only, never batching static, so the
  page can still move it) with no realtime shadow: it spends nearly all its time closed and each face then takes its
  own side's light. Lit from probes instead, a leaf's one sample point sits inside the wall between two rooms, and
  neighbouring doors come out very differently lit; probes suit a leaf that stands open as often as shut. What rides (a lift car) lights from probes, since a lightmap holds one position.
- Light through a window onto the snow outside is a small cone light inside the room, near the ceiling about a metre back
  from the glass and aimed at it, baking direct light only (light bouncing off the lit snow tints the window frames). Give it
  a Bakery bitmask bit that only the snow carries, through a `BakeryLightmapGroupSelector` pointing at a Pack Atlas lightmap
  group with that bit. Everything else still casts shadows, so the frame and muntins shape the pool, and nothing indoors or
  on the window lights up. A Bakery tag override on a LightmapParameters asset doesn't split renderers into their own atlas,
  so it can't carry the bit.
- A window light needs a light size (`shadowSpread`) of 0.25 m or more: light leaving a lit room comes from a broad glow, and
  a small source draws hard, blocky panes. The snow it falls on needs about 16 texels/m to hold the pool's shape; split a
  big ground mesh so only the strip along the walls gets that density.
- An area light the size of the glass doesn't work behind a log wall: the reveal is as deep as the wall and blocks most of
  its light, the bars' shadows blur away within a metre, and the frame right in front of it bakes glowing.
- Simulate a light pool before baking: cast rays from the light to a ground grid through Contribute GI geometry.
- A light meant to be seen from tens of metres away is a glow, not a real-time light: its cast on its surroundings is
  smaller than a pixel at that distance, yet it still costs per-pixel lighting on everything in range. Use an unlit object
  and an additive halo on a shader without fog (a small unlit glow shader); night fog thick enough to hide the far forest hides
  any fogged light too.
- **An object that reads as glowing itself** on Quest needs two parts together: an emissive material on the object (the
  SDK's mobile standard lit shader, its emission map set to the base texture and a warm emission colour) and a soft
  radial-gradient quad behind the object's centre on the SDK's additive particle shader, on a billboard pivot
  ([shaders](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/shaders/overview.md)). An additive shell (a scaled
  copy of the mesh) reads as a ghost outline, a ring on the floor reads as a ring, and an additive material left
  culling front faces draws nothing on a quad.
- **A soft glow from a lit or backlit object onto the surfaces around it** (a TV's backlight, a screen's glow, a backlit
  sign or panel, an LED strip or cove, a glowing frame, a picture light) is baked from real lights, not drawn (a glow that
  follows a video's colours: [light-a-wall-from-a-video](../light-a-wall-from-a-video/SKILL.md)): a see-through glow
  sheet or card over the surface shows streaks and a hard edge. Place small baked lights along the object's edge, give
  the object an emissive edge, and scale the lights' offset and spacing to the object's size so the falloff stays
  even. Behind a TV-sized panel, lights about 15 to 20 cm in from its edge fall off evenly over about 30 to 50 cm from
  the frame, at no runtime cost. Distance from the lit surface decides the look: a light strip about 3 cm from a wall
  burns a white line into it, about 20 cm out it washes the wall softly.
  Alternative: a Bakery Light Mesh on the emissive edge, which bakes the edge's own shape as the light source
  ([Bakery manual](https://geom.io/bakery/wiki/index.php?title=Manual)); we recommend trying it on one object beside the
  hand-spaced lights, because it removes the spacing work but its falloff close to the surface differs, and keeping
  whichever reads evener. Keep its Self Shadow on: with it off, the samples nearest the mesh leave it out, and the
  surface right beside the glow bakes a dark band.
- Bakery converts light colours to linear before baking, so a colour picked in sRGB bakes more saturated than it looks.
- Something near-black beside a strong realtime light (a fire grate) is a dark metal: Metallic 1 with a dark base colour.
  A non-metal reflects at least 4 % specular however dark its colour, which next to a fire reads as bronze.
- Keep a non-metal's base colour inside the albedo range Unity validates, which its Material Validator page gives in
  sRGB
  ([Material Validator](https://docs.unity.com/en-us/engine/current/manual/materials-and-shaders/materials/troubleshooting/material-validator-validate)):
  darker than that bakes as a hole that returns no bounce, brighter glows under a strong light. The validator is a
  Built-in pipeline view; in URP check the same with the Rendering Debugger's material validation
  ([Rendering Debugger](https://docs.unity.com/en-us/engine/6000.0/manual/analysis/graphics-performance-profiling/in-urp/understand-performance/rendering-debugger)).
  A colour set from code on a material is an sRGB value, as Unity treats colour properties, so the kit's soot (0.05) and
  dark stone (0.09) above sit under that range on purpose, judged beside a fire; check any other dark material against
  the range before keeping it.

## Realtime lights

A realtime light without shadows lights every object whose bounds touch its range, through walls and floors, and each of
those objects pays for it per pixel. Merging props cuts how many objects a light touches. A ceiling light in a corridor
(a flickering one) is a spot aimed straight down whose cone meets the floor inside the corridor's walls, so it never
lights the rooms behind them.

A Baked light only stops drawing once a bake has marked it baked. A rebuild that recreates the lights leaves every one of
them drawn live, in the editor (a slow, doubly lit Scene view) and in any build made before the next bake, so a rebuild
that touched lights is baked before it ships.

Only the main directional light casts realtime shadows on Quest, so a light's shadows come from where it sits and what its
cone covers. A fire in a recessed firebox is three lights under the object the fire switch turns off (`FireOn`):
- `FireLight`, the room: a spot at flame height deep in the firebox, its cone spanning the opening: the upper edge through
  the lintel's lower front edge, the lower edge a little past the hearth lip, with a wide falloff (92 degrees outer, 56
  inner) so the floor at the hearth's foot fades into a soft shadow instead of a hard cut, as under a real fire's tall
  flames. A cone whose lower edge only grazes the lip leaves the floor in front on its faded rim and the hearth top outside
  it: both stay dark. The floor and walls beside the fireplace stay dark, the room in front is lit.
- `HearthLight`: a spot pointing straight down just in front of the opening, 0.75 m range, for the hearth top. The range
  ends before the floor below the lip. A point light in front of the lintel instead lit the stone above the opening
  brighter than the fire itself.
- `FireboxGlow`: a strong point light at flame height among the logs (around 9 on its own flicker clip) for the firebox walls.
  A near-black soot material (base colour 0.05) barely responds; 0.09 reads as stone. Without shadows it also lights the
  chimney's outer faces through 0.6 m of stone, so its range (0.85 m) stops short of them, the wall logs and the floor.
- Quest lights a few additional lights per object (the SDK's [performance](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/reference/performance.md) page gives the number), and the hall floor is one mesh several candles also touch: give the
  short fire lights ranges that stop above the floor, so they don't take the floor's slots from `FireLight`.

What doesn't work: one point light at the opening lights the walls behind the fireplace's plane and the floor under the hearth lip;
a wide spot at the opening darkens the firebox; a shadow decal on the floor has straight edges that read as a painted
rectangle, since it can't follow the light. Flicker clips override the inspector intensity in the app but not in the
editor: keep the inspector value at the clip's mean, or every editor render shows a different fire than the app. Find which
light reaches a spot by switching them off one at a time and measuring the region against a fire-off shot; judge every change
by region brightness and by looking at the game view, not the Scene view (its 1 m grid sits at floor height). GameObject
layers can't be used to limit lights (the client owns them for physics); rendering layers work in the app but add shader
variants.

A room lit mostly by realtime lights in many colours (a lounge of colour-changing lamps) splits its floor, walls and
ceiling into pieces small enough that no lit piece's bounds is reached by more of them than Quest's per-object limit
(above), and a scene test counts it per lit renderer (a light reaches a renderer when the distance from its position to
the bounds is under its range; unlit glow shaders take no light slot and are skipped). Windows draws more lights per
object than Quest, so test the split on Quest; Forward+ also makes editor camera captures render black with a
render-graph error.

## Light the page recolours

A world whose page tints or dims baked light per player (a colour each corner of a room takes from a control) draws the
choice in a surface shader over the baked maps; the page itself writes only lights, colours and graph messages
([write-the-page-script](../write-the-page-script/SKILL.md)).

- Every glow, fill light and shader global the page recolours is saved in the scene in the colour the page starts it
  in, so the editor shows what a player first sees and a bake lights the room as the game starts it. A scene left in
  another colour misleads every lighting judgement made in the editor, and a baked light bakes that colour for good. A
  test reads the saved scene against the page's start colours.
- A tint zone reaches past the walls, floor and ceiling that bound it, and feathers only toward open space (another
  zone, the middle of the room). A feather that ends inside the room leaves the walls at half strength, which shows as
  a stripe of the baked colour along every inside corner.
- A hue or dim scales the zone's whole light by one factor, the same for every texel. A tint whose amount comes from
  each texel's own colour (a coloured share estimated texel by texel) multiplies the lightmap's block compression
  error into coloured blocks and halos. Judge a tint with the lightmaps compressed as the build ships them: an editor
  view of uncompressed maps shows neither.

## Who receives what

- A Baked light is lightmap-only in a build only while its bake holds: Bakery keeps its baked lights by object reference
  and marks them baked when the scene loads, so a builder that destroys and recreates lights leaves them live, with
  their shadows, until the next bake. On Quest a live point light casts no shadows but lights every object in range per
  pixel and takes one of its extra-light slots; on Windows it also renders shadows, the costliest light the app draws.
  The kit's `UnbakedLightGuard` (Unity package, `AltspaceVRKit.SceneChecks`) ships such lights switched off and warns;
  bake after every rebuild that touches lights, before a build.
- Scene report check for unbaked lights, lights per object: [test-in-play-mode](../test-in-play-mode/SKILL.md).
- Static scenery's shadows are baked only, never realtime; the sun stays fixed, so the bake is the whole answer and the
  shadow map is left to what moves (every caster within the realtime shadow distance draws a second time into it).
  Bakery bakes a shadow only from a renderer whose Cast Shadows is on (`ftBuildGraphics` checks `shadowCastingMode`), so
  static renderers sit at Cast Shadows Off and an editor hook on `ftRenderLightmap.OnPreFullRender` /
  `OnFinishedFullRender` turns them on for the bake and off after it. Unbaked, the editor then shows static scenery with
  no shadows at all; that is expected until the bake. The after-bake hook can fail to run and leave every static
  renderer casting, so a build step (`IProcessSceneWithReport`) also forces static casting off in what ships and warns
  which renderers it caught.

- Every prop that never moves casts baked shadows (Contribute GI). We recommend lightmapping architecture, large fixed
  furniture and props from about 0.5 m across, and giving smaller props Receive GI = Light Probes; move the threshold
  to taste, as long as each lightmapped prop gets enough texels to show its shading (Bakery takes them as occluders
  without giving them lightmap space, and a 2 cm bauble would get no useful texels). Props with baked emission (candles,
  tree bulbs) stay lightmapped so their glow keeps baking, and merged outdoor dressing is lightmapped with its ground
  ([build-a-landscape](../build-a-landscape/SKILL.md)). Interactables, animated or script-moved
  objects and glass panes stay out of the bake; light fixtures follow their own setup (Lights, above). Small props'
  shadows show only on surfaces with a raised Scale In Lightmap. Outdoor props need outdoor probes to blend from
  (below).
- Taking an object out of the bake leaves its saved lightmap index and offset behind, including after a reload,
  which can give its parts patchy shading. Replace the object or rebake, then reload and check each renderer's
  `lightmapIndex` is -1; changing its static flags alone does not clear the saved mapping.
- What the page moves, scales or swaps (buildings players place, enemies) casts realtime shadows only and is never lightmap-static, so
  nothing it leaves in the bake goes stale when it moves. On Quest the app draws realtime shadows hard (the SDK's [performance](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/reference/performance.md) page has the
  settings), so one touching a soft baked shadow reads as a different light: a piece that stands in one pose while people
  watch (a gate leaf shut through every wave) bakes in that pose, as door leaves do (Lights, above), and casts no
  realtime one. Anything moving that sits high on baked geometry (a health bar on a sign board, a
  weapon on a watchtower) casts none: its realtime shadow lands far out as a stray hard shape beside the baked ones. Set
  the sun's realtime shadows to Soft: Windows draws them soft, Quest stays hard whatever the light says.
- A custom lit shader carries ShadowCaster, DepthOnly and DepthNormals passes, each displaced exactly as its forward
  pass: without a caster its objects cast no realtime shadow, and without depth passes the ground under them is missing
  from the depth texture that screen-space shadows resolve against, so a tower's shadow comes out partial. A vertex
  displacement depends on world position alone, never on a per-face value (normal, palette cell): coincident vertices
  of neighbouring faces then move apart and open slits to the sky.
- Anything resting or moving that no shadow-casting light reaches (a prop, an animal, a vehicle, an enemy, a loose
  object players throw) gets a soft shadow card as it is built: one quad, a child of the piece, one transparent draw that
  multiplies the ground, a few millimetres proud of it. Without it the piece looks pasted on; a realtime shadow light for
  it costs far more on Quest. Outdoors it stays a mesh quad, never a URP decal projector: the app has no decals on
  Quest, and on Windows they need a renderer feature the host controls.
  - Make its texture from the piece's own outline, once at build time: cast rays up from the ground under the piece and
    record how much of the air above it fills (the soft shade) and where it nearly touches down (the contact), softened
    and clear at the card's edges. A box or blob round the whole piece fits only a compact one: under separate wheels,
    a narrow body or a tool on its side it shows as a dark rectangle in the gaps and beside it.
  - Its shader lays the card on the floor, a slope or a water level under the piece, wider, softer and paler the higher
    the piece is. The outline holds only upright, so the card fades as the piece tips; something that tumbles gets a
    shape that holds in any pose (a few boxes cut from it, or an egg for a round one).
  - Where live shadows draw (Windows), the card keeps only the contact and the live shadow does the rest; everywhere
    else, Quest included, it shows the full shade. A platform filter on the live shadow's root is that switch.
  - Rebuild the card after any model change, and compare its shape as well as its size. Check it with the piece hidden,
    three ways: live shadows on, off (as on Quest), and in the open scene outside Play mode, which shows what Play mode
    on a PC hides. *Needs an app test:* a vehicle's card while driven, on a headset, and its frame cost.
- A see-through overlay laid on a surface (rust, blood, signs) is lightmapped like the surface under it and casts no
  shadow. Lit from probes, a room's merged stains take one sample at the middle of their bounds, so a stain in a dark
  corner glows as bright as the room's centre.
- Architecture and large fixed furniture are lightmapped and need a second UV set (Generate Lightmap UVs on FBX,
  `generateSecondaryUVSet` on glTF). A pack's own second UV set can overlap (a toilet seat's top and underside shared
  texels, so the shadow under the lid showed on top as a dark blotch): rasterise each lightmapped mesh's UV2 per facing and
  turn on Generate Lightmap UVs for any model where faces facing different ways claim the same texels. glTFast skips that setting for a mesh that already carries a UV2: strip the pack's UV2 first (re-export, or clear `mesh.uv2` and call `Unwrapping.GenerateSecondaryUVSet` in a postprocessor). A generated mesh's UV2 follows
  [generate-geometry](../generate-geometry/SKILL.md).
- Layered cloth (bedding: duvet over sheet, pillows into a bolster) takes light from probes, not lightmaps: its surfaces
  lie on and through each other, the texels inside the other layers bake as shadow, and the bed shows torn dark patches
  with stair-step edges. Check a lightmapped change after the bake, from the player's view, not with a work light.
- Outdoor objects never take light from interior probes: a probe-lit object samples once at the centre of its bounds, so a
  big outdoor mesh near the building takes the colour of the nearest indoor probe. The outdoors gets its own probe group: a
  ring just outside the walls, so nothing beyond it blends across a wall with an interior probe, and a coarse grid at a
  few heights out to the tree line. Outdoor props keep Light Probes on and then take the moon only where it reaches them;
  with probes off they get only the ambient probe, which is near black at night. An object whose bounds centre falls
  inside the building (a backdrop ring around it) gets a probe anchor out in the grid. Large ground is lightmapped at low
  density instead (2 texels/m or less).
- Diagnose a colour complaint from the rendered pixel, not from the probe data: render through the user's own Scene view
  camera, read the pixel on the part in question, and switch one input off at a time (emission, light probes,
  reflection probes) to see which one carries the colour. `SphericalHarmonicsL2.Evaluate` reads about 1/π of the light
  URP shades with, so probe numbers alone make a lit part look dark.
- Judge seams between shell pieces only after a bake. Unbaked, each piece takes one flat ambient value from the old light
  probes and the Baked lights render live past the per-object limit, so every split line shows as a step however clean
  the geometry is. To see the geometry alone, render with light probes off on every renderer: steps that remain are real.
- A probe-lit outdoor decoration shows its albedo once moonlight reaches it: the pack's light tree has gold wire, which
  reads as a yellow tree at night. Its unlit parts get a dark tint on a world-owned copy of the material; emission (the
  bulbs) is untouched by the tint.
- Ice outside a window at night takes almost nothing from the moonlit outdoor probes and disappears against the sky, and
  lit from the room's probes it reads as tan wood. A faint cool emission (about 0.05) on the ice keeps it reading as pale
  ice from inside.
- A light probe inside solid geometry (a chimney, a rafter, a door header, a sofa) bakes black, and every probe-lit prop
  near it blends toward black; a ring of identical parts (wreath boughs) shows it as some parts lit and the rest dark. A
  regular probe grid always lands some probes inside things: after each bake, list the probes whose L0 is near zero and
  move each into open air beside the surface (about 12 cm out), or delete it where a neighbour already covers the space.
- Outdoor probes over bright grass take far more of its green than the lightmaps do (their low-order spread carries the
  ground's bounce onto every side), so probe-lit grey stone (a placed building) reads olive on its shaded side beside
  lightmapped rocks that stay grey. After each bake, shrink each probe coefficient's colour toward its own grey to a few
  percent of the probe's brightness (an editor menu item that a second run leaves as it is), and judge it by
  the rendered pixel of the shaded stone, probes on and off.
  Before that script, try the bake's own fixes: Bakery's L1 probe mode, which Bakery bakes to match its lightmaps, or L2
  with its ringing removal raised ([Bakery manual](https://geom.io/bakery/wiki/index.php?title=Manual)), and Unity's
  Remove Ringing on the Light Probe Group
  ([Light Probe Group](https://docs.unity.com/en-us/engine/current/manual/lighting-overview/direct-and-indirect-lighting/light-probes/class-light-probe-group)).
  Changing the probe mode changes the guard's setting (Settings live in code), so judge every probe-lit prop after it,
  not only the stone.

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

A Lit metal surface shows only what it reflects. In a world baked with Bakery and drawn with Simple Lit, the default
reflection stays Unity's black cube until something sets it, so generated PBR props (Tripo's metal maps) render black;
a capture of the sky or the landscape tints them blue or green instead. We recommend the neutral gradient they were judged
against (dark below, warm white above) as the scene's default reflection, which only Lit materials read, at about
0.6 of a viewer's strength for props seen in shade. Simple Lit ignores metal and only shines under realtime or mixed
lights, so metal on it reads flat. A prop that comes out white, washed out or see-through has a geometry or material
fault, not a lighting one (see Generated models in [generate-models](../generate-models/SKILL.md)).

Reflection probes are the cheapest way to make a world look finished: a baked probe is a cubemap captured once at bake
time, so every glossy floor, tabletop, window, metal fitting and polished prop shows the room around it for one texture
read, with no live camera. Without a probe in range a surface reflects the scene's default reflection (the sky, or the
gradient above), so an indoor floor glows with sky colour and metal looks pasted on; with one, the shine matches the
room, objects look grounded and the baked light reads as real.

### A box probe for each room

Lay out reflection probes by room, one baked box-projected probe per room:

- Put the probe in the centre of the room, and size its box so each face just touches the walls, the floor and the
  ceiling: the box is the room. Box projection treats the captured cubemap as lying on that box rather than infinitely
  far away, so a wall's reflection grows as a player walks up to it and a floor reflects the doorway where it really is
  ([box projection](https://docs.unity3d.com/6000.2/Documentation/Manual/AdvancedRefProbe.html)). A box smaller than the
  room bends reflections inward and leaves the edges in the next probe; a larger one makes them slide as players move.
- Turn on Box Projection on the probe (the URP asset already has it on; see
  [start-a-world](../start-a-world/SKILL.md)). Box Size and Box Offset set the box; the probe's own position is where the
  cubemap is captured
  ([Reflection Probe inspector](https://docs.unity3d.com/6000.2/Documentation/Manual/class-ReflectionProbe.html)). In a
  tall room keep the box on the walls and move the capture point down toward a standing player's eye height with Box
  Offset, so reflections are seen from where players look.
- An L-shaped or open-plan room takes one box per rectangular part, each fitted to its own walls and meeting the next at
  the opening. A corridor gets its own long box.
- Type Baked, so the probe costs nothing at run time. Realtime probes re-render the scene six times per refresh and are
  for nothing a Quest world needs; a reflection that must show something moving belongs on a cheap trick (an animated
  texture), not a live probe.
- Resolution 128 for most rooms, 256 where a large mirror-like surface (a polished floor, a glossy bar top, a still pool)
  shows it sharply, 64 for rough surfaces and small side rooms. Higher costs memory and download for detail a rough or
  normal-mapped surface blurs away; judge each room by what its shiniest large surface shows.
- Keep HDR on where bright lamps or windows should glint; a room lit softly loses little without it.
- Shadow Distance and Clipping Planes: the near plane low enough that furniture beside the probe isn't clipped, the far
  plane past the box's farthest corner. Clear Flags Skybox where windows show sky.
- Culling Mask: the room's static geometry and props, without players, page panels, sky effects or anything that moves.
  Only objects marked Reflection Probe Static are captured by a baked probe; mark the walls, floor, ceiling and fixed
  furniture.
- Intensity 1 in a room whose baked light is right; a probe that reads too bright is a lighting fault to fix in the bake,
  not with Intensity.
- Importance above any larger outer probe the box sits inside, because where boxes overlap Unity takes the
  higher-Importance probe alone instead of a blend of the two; keep the Blend Distance short (well under half the box),
  or no surface gets the room's full reflection
  ([reflection probes](https://docs.unity.com/en-us/engine/6000.0/manual/lighting-overview/lighting/reflection-probes/introduction)).
- Keep boxes from overlapping beyond a doorway: Meta finds probe blending too costly for Quest's frame budget
  ([Forward+ on Quest](https://developers.meta.com/horizon/documentation/unity/unity-forward-plus-rendering/)), and the
  app keeps blending on, so each overlap costs every pixel inside it.
- A renderer takes its probe from where its bounds' centre sits, so a floor or wall mesh running through several rooms
  shows one room's reflection everywhere: split it at the doorways.
- Check what the probes hold with a ball on URP Lit at Metallic 1 and Smoothness 1, moved from room to room: it shows only
  what it reflects, so a room where it shows the sky most likely has no probe over it.
- Rebake after moving anything a probe sees: the cubemap keeps the old room (Bakery renders the probes as part of its
  bake, under Settings live in code above).

### Outdoors

Outdoors there are no walls to fit, so choose by the look:

- Without box projection the cubemap sits at infinity: right for sky, distant hills and water, and for shiny props in
  open ground, where reflections should not shift as players move. One probe at eye height in the middle of the play
  area, its box covering the area, is usually enough.
- With box projection, fit the box to what encloses the space: a courtyard's facades, a street's buildings, a clearing's
  tree line. Nearby walls then reflect where they stand on wet paving or glass; a box larger than the enclosure makes
  them drift, smaller bends them.
- Try both, look at the shiniest ground and the biggest glass from where players walk, and keep the one where
  reflections stay put. A large open world mixes both: plain probes over open ground, box probes in its plazas, each
  plaza's Importance above the open one.

Every window pane shares one glass material: a light tint at low alpha with plain alpha blending. Preserve Specular
Lighting (premultiplied alpha) adds reflections at full strength, and a pane outside every probe box takes whichever
probe's blend zone reaches it, so such panes read milky and brown beside clear ones.

Reflection probes capture everything their culling mask includes. Sky effects (the aurora) sit on a user layer every probe culls out (the SDK's
[layers](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/layers.md) page); a probe that sees them paints their colours into glossy surfaces all over the interior, and the old colours stay
in the live build until a rebuild.

## SDK docs

The SDK's own pages are the source of truth for component fields, limits and APIs; read the page before relying on an API fact here.

- [reference/performance.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/reference/performance.md)
- [components/player-setup.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/player-setup.md)
