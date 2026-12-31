# Baked and realtime lights

Contents: [Lights](#lights), [Realtime lights](#realtime-lights).

## Lights

- Judge baked brightness on a Quest as well as a PC: the same lightmaps measured darker on a Quest in one
  world, and the platform disputes how much, so check your own world on both. If a world brightens
  its bake for Quest, keep that as one shared factor on every baked light and the skylight, set where the lights are
  created, never per light.
- Before reaching for a brightness factor, check the Android Lightmap Encoding in the Player settings: Low Quality
  stores lightmaps as dLDR and clamps anything brighter than 2
  ([lightmap encoding](https://docs.unity.com/en-us/engine/current/manual/lighting-overview/direct-and-indirect-lighting/lightmap-data/lightmaps-technical-information)),
  which dims every bright pool on Quest alone. The kit keeps it Normal
  ([optimize-meshes-and-materials](../optimize-meshes-and-materials/textures-and-memory.md), Textures and memory); we recommend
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
  scene restarts it on every whole cycle of the shared clock ([write-the-page-script](../write-the-page-script/shared-time.md),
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
  A colour set from code on a material is an sRGB value, as Unity treats colour properties, so a
  soot black beside a fire may sit under that range on purpose; check any other dark material against the range before keeping it.

## Realtime lights

A realtime light without shadows lights every object whose bounds touch its range, through walls and floors, and each of
those objects pays for it per pixel. Merging props cuts how many objects a light touches. A ceiling light in a corridor
(a flickering one) is a spot aimed straight down whose cone meets the floor inside the corridor's walls, so it never
lights the rooms behind them.

A Baked light only stops drawing once a bake has marked it baked. A rebuild that recreates the lights leaves every one of
them drawn live, in the editor (a slow, doubly lit Scene view) and in any build made before the next bake, so a rebuild
that touched lights is baked before it ships.

Only the main directional light casts realtime shadows on Quest ([performance](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/reference/performance.md)), so
a light's shadows come from where it sits and what its cone covers. A fire in a recessed firebox is three lights under the object
the fire switch turns off:

- **The room:** a spot at flame height deep in the firebox, its cone spanning the opening, from the lintel's lower front edge to a
  little past the hearth's lip. A wide falloff fades the floor at the hearth's foot into a soft shadow; a cone that only grazes
  the lip leaves the hearth dark.
- **The hearth:** a spot straight down just in front of the opening, its range ending above the floor. A point light there lights
  the stone above the opening brighter than the fire.
- **The firebox:** a strong point light among the logs. Without shadows it also lights the chimney's outer faces through the stone,
  so its range stops short of them. Near-black walls barely respond: use a dark stone.

Quest lights only a few additional lights per object (the same page has the number), and a floor is often one mesh that candles
touch too: end the short fire lights above the floor, so they don't take its slots.

What doesn't work: one point light at the opening lights the walls beside the fireplace and the floor under the hearth; a wide spot
there darkens the firebox; a shadow decal on the floor has straight edges and can't follow the light. Flicker clips override
the inspector intensity in the app but not in the editor: keep the inspector value at the clip's mean, or every editor render shows
a different fire than the app. Find which light reaches a spot by switching them off one at a time, and judge by region brightness
in the game view, not the Scene view. GameObject layers can't be used to limit lights (the client owns them for physics); rendering
layers work in the app but add shader variants.

A room lit mostly by realtime lights in many colours (a lounge of colour-changing lamps) splits its floor, walls and
ceiling into pieces small enough that no lit piece's bounds is reached by more of them than Quest's per-object limit
(above), and a scene test counts it per lit renderer (a light reaches a renderer when the distance from its position to
the bounds is under its range; unlit glow shaders take no light slot and are skipped). Windows draws more lights per
object than Quest, so test the split on Quest; Forward+ also makes editor camera captures render black with a
render-graph error.
