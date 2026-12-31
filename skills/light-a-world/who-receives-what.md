# Who receives what

Contents: [What is baked and what casts a shadow](#what-is-baked-and-what-casts-a-shadow), [What takes light from probes, and how it goes wrong](#what-takes-light-from-probes-and-how-it-goes-wrong).

## What is baked and what casts a shadow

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
  objects and glass panes stay out of the bake; light fixtures follow their own setup ([lights.md](lights.md)). Small props'
  shadows show only on surfaces with a raised Scale In Lightmap. Outdoor props need outdoor probes to blend from
  (below).
- Taking an object out of the bake leaves its saved lightmap index and offset behind, including after a reload,
  which can give its parts patchy shading. Replace the object or rebake, then reload and check each renderer's
  `lightmapIndex` is -1; changing its static flags alone does not clear the saved mapping.
- What the page moves, scales or swaps (buildings players place, enemies) casts realtime shadows only and is never lightmap-static, so
  nothing it leaves in the bake goes stale when it moves. On Quest the app draws realtime shadows hard (the SDK's [performance](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/reference/performance.md) page has the
  settings), so one touching a soft baked shadow reads as a different light: a piece that stands in one pose while people
  watch (a gate leaf shut through every wave) bakes in that pose, as door leaves do ([lights.md](lights.md)), and casts no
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

## What takes light from probes, and how it goes wrong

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
  Changing the probe mode changes the guard's setting ([baking.md](baking.md)), so judge every probe-lit prop after it,
  not only the stone.
