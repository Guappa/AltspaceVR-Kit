---
name: optimize-meshes-and-materials
description: "Use when a world adds props or materials, or the Builder warns about its budget: merging, colliders, probes for tiny props, decimation, cheap shaders, vertex channels, texture compression, texel density and Read/Write, and lightmaps. Also when there are too many draw calls or batches, SetPass calls are high, textures are too big, or sunlit colours wash out pale."
metadata:
  category: "performance"
  sdk-checked: "4.0.50"
  sdk-checked-on: "2026-12-25"
---

# Optimize meshes and materials

## Draw calls: the URP order

Draw cost is mostly render-state switches; the measurements behind this and the host-owned settings are in
[measure-performance](../measure-performance/SKILL.md#what-limits-a-frame). Keep its before/after Batches and SetPass
evidence with each change, following [Unity's method selection](https://docs.unity.com/en-us/engine/6000.0/manual/analysis/graphics-performance-profiling/reduce-draw-calls/optimizing-draw-calls-choose-method):

1. Check each shader's SRP Batcher compatibility with `MaterialBatchingCheck` below; keep compatible shaders and few
   keyword variants. MaterialPropertyBlocks and per-renderer animated material properties break SRP batching.
2. Share materials before planning an atlas: generators often produce byte-identical materials that can become one
   shared material with no visual cost. Compare their properties with the audit; use Material Variants when only one
   value differs, and atlas genuinely different textures when useful.
3. Set **Batching Static** on meshes that never move; this flag alone needs no GI flag or rebake.
4. Merge geometry sharing a material, following Fewer renderers below.

Leave **Enable GPU Instancing** off for SRP-batched draws: the batcher takes priority and the checkbox adds variants;
the SDK's [instancing tip](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/shaders/overview.md#tips) applies to
repeated mesh/material draws on a supported non-SRP-batched path, verified in Frame Debugger.
*Needs an app test:* static batching stays unless SDK docs confirm the host uses GPU Resident Drawer, which conflicts
with it according to Unity's method table; neither the SDK performance page nor shader overview settles that setting.
Content moved by a floating origin has **Batching Static** off ([SDK limits](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/large-worlds.md#limits)).
Unity no longer recommends dynamic batching.

## Fewer renderers: merge static props

- Share mesh assets before decimating: the Builder counts each stored mesh copy, so identical generated meshes cost
  extra without changing the view (`DuplicateMeshCheck` below). Stacked shapes such as mist sheets use one mesh with
  different transforms and shared materials from the order above.
- Manual combining is a separate content change ([Unity: combining meshes](https://docs.unity.com/en-us/engine/6000.0/manual/analysis/graphics-performance-profiling/reduce-draw-calls/draw-call-batching/combining-meshes)).
  One renderer still has draws for its material/submesh passes and shadows; sharing a shader makes them cheaper,
  while sharing a material and combining its geometry can remove draws.
- We recommend merging in the scene with an editor tool that owns only its own root, as the last step before the bake,
  so the bake, occlusion and the room views all see the merged meshes; merging at build time instead keeps the scene
  as authored but needs the merge to carry each piece's lightmap UVs and lightmap index. A `Merge Static
  Props` tool (`StaticPropMerger.cs`) merges static renderers that share a material, a zone (hall, loft, wing ground
  floor, upper floor, outside) and a cell into one mesh under `MergedProps/Merged<Zone>`, and `Unmerge Static Props`
  restores the originals for editing ([place-furniture-and-props](../place-furniture-and-props/SKILL.md) moves props
  unmerged). Merge after props are final, then bake: merged objects replace the originals in the lightmaps.
- The originals' renderers are switched off, never removed: they keep their colliders and seats, and occlusion data
  baked on the saved scene still names them. Pieces merge only with others under the same nearest page-driven ancestor
  (the first with a BS component), and the merged mesh sits under it, so the page's toggles and moves of a map or a
  prop still carry its scenery.
- Left alone: anything under an SDK component (grabbables, seats, doors, anything the page finds by BS Object Id),
  animated objects, LOD groups, transparent materials, non-URP shaders, non-Default layers, non-static objects.
  Local-only visuals shown per player cannot merge with other players' copies.
- A renderer retires only if every submesh found a merge partner, or a multi-material prop loses a part.
- Lightmapped pieces keep their own lightmap unwraps: each piece's UV bounds move into a rectangle sized by its world area,
  with 3 kept texels of padding, and the merged object's Scale In Lightmap is divided by the packing coverage, since Bakery
  sizes an object's map from world area times scale over its UV bounds.
- A cell's size follows what a merged mesh loses: one light-probe sample at its centre and one culling box. Probe-lit
  pieces merge in 1.5 m cells (6 m outside), and only where the baked probe light at each piece matches the centre;
  lightmapped outdoor dressing, which takes no probe sample, merges in squares of about 30 m
  ([build-a-landscape](../build-a-landscape/SKILL.md)).
- Merging costs memory: a merged mesh stores every copy's vertices again, where one mesh drawn many times stores them
  once. We recommend merging small repeated dressing (few vertices, many copies, many draws saved) and leaving a
  detailed mesh placed a handful of times (a statue, a carved door) unmerged, because merging it multiplies its memory
  for few draws saved; alternative: merge it too where the draw count, not memory, is what the headset shows to be short.
- For N repeated moving copies that move and show together, one merged mesh with one material/pass costs one draw and
  N times the stored triangles; a shared mesh costs N draws and stores the triangles once. Both draw N copies' triangles.
  Draws usually cost more, so merge where those copies can stay together and control N and per-copy detail; independently
  moving or visible copies keep separate renderers. Never decimate detail players look at: cut invisible micro-detail
  first (`TinyDetailCheck` below), then use the decimation workflow only where the view survives unchanged.

## Colliders: a few primitive shapes per prop

Physics tests primitives far more cheaply than meshes, and a collider only has to stop people walking through something:
- Props collide as boxes and upright cylinders declared by the generator (`fixtures.solid`, `solid_cylinder`), never as their
  mesh. Which shape fits which prop (round tables, tables, benches, trunks) is in
  [place-furniture-and-props](../place-furniture-and-props/SKILL.md), Hand-solid scenery.
- Every collider is a primitive (box, capsule, sphere): the headset works out collisions constantly (teleport arcs,
  footing, hands, bodies), and a primitive is the cheapest shape to test. Room shells collide as boxes for walls,
  floors and ceilings, never as a mesh. The one exception is an outdoor map's walkable ground (below): no set of
  primitives follows a slope without steps and gaps, so it stays one coarse mesh, kept as small as holding it within
  about 0.2 m of the drawn ground where players stand allows (around a thousand triangles for a landscape with knolls).
- Outdoors, scenery a player can reach (trees, fences, rocks, stalls) gets one primitive collider on the wall/prop layer
  (a capsule on a trunk, a thin box per fence run, a rough box on a rock), so hands and bodies stop at it and nobody
  climbs or teleports onto it; never a mesh collider, never one per post or branch. Bushes, flowers, grass and small
  dressing get none: anything up to a gravestone's size (headstones, grave kerbs, markers, candles, bones) goes without,
  and anything larger (a tomb chest, a monument, a mausoleum) gets one simple box or a few. Scenery the bounds keep out of
  reach (far cliffs, trees beyond the palisade) gets none: after the walk, dressing more than an arm's reach (1 m) from
  every walkable spot loses its collider, and so does a cliff box more than a player's default teleport range (8 m along
  the ground; a world that sets no TeleportMaxRange leaves each player's own) from one. Ground collides as the coarse walkable-only mesh above, never as the
  render terrain: the app raycasts against it constantly for teleport arcs and avatar footing.
- A moving collider is the one kind that costs physics every frame, so simulated crowds (enemies, projectiles, corpses)
  get none at all: a script works out their hits by distance. The few moving things players touch keep primitives:
  door and gate leaves, a lift's rider trigger, a grabbable's grip, and a creature players pet or hold, which carries a
  sphere on each moving bone ([build-characters](../build-characters/SKILL.md)).

## Tiny props take light from probes

Which props take light from probes instead of lightmaps, by size, is in [light-a-world](../light-a-world/SKILL.md), Who
receives what: a probe-lit prop costs no lightmap space.

## Decimate heavy props

- Pipeline (scripts in the session scratchpad; recreate if lost): export each chosen mesh to OBJ in raw Unity coordinates
  with one `usemtl` group per submesh; Blender `-b` decimate (collapse, triangulate) with identity axes both ways; import,
  rebuild submeshes in order, give each new vertex the normal of the nearest original vertex facing the same way, generate
  lightmap UVs, save under `Meshes/Lite`, swap into every renderer and mesh collider, and log the swap in
  `Meshes/Lite/lite_map.txt` so any piece can go back.
- Typical keepers: upholstered furniture at 50 %, carved tables at 40 %, organic candles at 25 %, terrain-like snow at 30 %.
  Check every one up close against the original. What doesn't survive: label edges on bottles (they step), thin flat panels
  (holes), chains below a half (dashes), bedding below a half (pillows and folds turn jagged, with holes and dark specks
  along the creases; keep bedding whole). A mesh with a reduced copy already in use elsewhere just takes that copy.
- Thin bars and rods (a cage, a railing) break up under decimation: rebuild each as a six-sided prism instead, and take its
  UVs from the nearest triangle of the original, so the same texture still fits. A barred cage went from 15,400 triangles
  to 6,400 that way with its look kept.

## Cheaper shaders

- These are URP's shaders, for a world's static, light-mapped scenery; what moves takes the SDK's BS/Mobile set
  ([build-for-each-device](../build-for-each-device/SKILL.md), Shaders).
- Specular highlights respond only to realtime lights, and a normal map shows only where
  [light-a-world](../light-a-world/SKILL.md) says (directional mode).
- Matte opaque materials (smoothness at most 0.35 and metallic at most 0.15 (measured on SDK 4.0.37)) move from URP Lit to Simple Lit with
  specular off. Measure from the maps, not the sliders: smoothness is the metallic map's alpha times the slider, and an
  average hides metal regions, so a material with over 1 % metal texels or 5 % glossy texels stays Lit (a lamp whose pole
  shares a texture sheet with its shade turned cream when converted).
- Strip keywords the new shader doesn't declare; packs carry HDRP and other pipelines' keywords. Follow the variant
  rule in Draw calls: the URP order above when converting a material family.
- In Simple Lit `_SpecularHighlights` 1 means no specular (the enum is SpecularTextureAndColor = 0, NoSpecular = 1).
  Its keywords follow its properties: URP derives them again on import, so set the properties and call the editor's
  `SimpleLitShader.ValidateMaterial` (by reflection from `execute_code`) rather than enabling keywords by hand.
  Switching specular off also sets `_SpecColor` black and `_Smoothness` 0: a material made from code keeps
  `_SPECULAR_COLOR` and its mid-grey `_SpecColor` until it is validated, and sunlit faces wash out pale. Check a sunlit
  face against its palette colour after the change.
- A see-through copy of the palette material (a glow, a halo) inherits the palette's emission map, and URP switches
  `_EMISSION` back on from it, which adds the full colour whatever the alpha: the halo reads as a solid ball. Clear
  `_EmissionMap` and `_EmissionColor` along with the keyword.
- Shine that differs across one textured material (brass and steel on a wooden stock) goes in Simple Lit's specular map
  (RGB the highlight's colour, alpha its smoothness), one texture more and no extra draw. Simple Lit sharpens a highlight
  to 2^(10 × alpha + 1), so metal reads as a sheen at about 0.5 and as a pinpoint at 0.7.
- A world drawn from one shared palette or atlas material starts on Simple Lit with specular off. A black face meant to
  read as depth (a cave mouth, a dark doorway) only stays black without specular and environment reflections; on Lit it
  shows a faint sky sheen.
- Alpha clip only where the texture has holes: count texels under the cutoff. A clip at cutoff 0 cuts nothing and still
  costs. Blended glass and frost need blending; a rug lying on the floor gains little from clip and loses its soft edge.
- Foliage follows the world's style ([build-a-landscape](../build-a-landscape/SKILL.md), Pick the style first). Opaque
  modelled silhouettes (a solid canopy, a few triangles per tuft) suit low-poly and cost least: alpha clip turns off
  optimisations the GPU makes for opaque surfaces
  ([transparencies](https://learn.unity.com/tutorial/transparencies-3263)) and dense cards stack it many layers deep;
  leaf cards with clip suit a style or a silhouette that needs holes (a leafy tree, a fern, a hedge seen up close).
  Measure the two on a Quest from the same viewpoint ([measure-performance](../measure-performance/SKILL.md)) before
  making cards a world's default.
- Leave reflection-probe blending and box projection on (the app has them on).
- Scenery that only ever shows baked light (far cliffs, a skyline) can use Baked Lit, the cheapest lit shader, but no
  realtime light or shadow lands on it, and a second shader costs every draw that switches to it. Worth it only for
  heavy, far-off draws; ground that enemy and tower shadows fall on stays Simple Lit.
- Nothing may depend on the depth or opaque texture (soft particles, Shader Graph Scene Color or Scene Depth, refraction,
  depth-fade water): either it breaks on Quest or it pushes the host off its fast on-tile path.
- Normal maps read flat in stereo: model a bevel you can see, and drop the normal map wherever it wouldn't show anyway.
- A mesh carries only the vertex channels its shader reads
  ([Meta's guidance](https://developers.meta.com/horizon/documentation/unity/unity-perf/)): tangents off (the model
  importer's Tangents set to None) where its material has no normal map, and no stray extra UV sets or vertex colours a
  pack or an exporter left in. A lightmapped mesh keeps its second UV set, a swaying mesh the channel its sway reads
  ([build-a-landscape](../build-a-landscape/SKILL.md)), and a shader that animates through a channel
  keeps that one ([import-assets](../import-assets/SKILL.md)).
- No geometry or tessellation shaders: on Quest's tiled GPU a geometry shader stops the binning step and forces a slower
  mode
  ([PC rendering techniques to avoid](https://developers.meta.com/horizon/blog/pc-rendering-techniques-to-avoid-when-developing-for-mobile-vr/));
  build the vertices at edit time instead. No full-screen effects either (bloom, a grading pass): a glow is an additive
  sprite or card with a soft blob texture, as Meta suggests, and a grade goes into the material colours.
- The stock URP shaders ignore vertex colours; baking light or AO into vertex colours needs a custom shader. (The SDK's AOBaking component bakes AO into vertex colours on each player's device at load; a palette shade costs nothing.) In a palette
  world a darker shade on a crevice face does the same for free.
- Depth inside a thin glowing object (bubbles in a tube) is traced per pixel against a fixed handful of procedural
  spheres (a bubble-water shader: at most 8 rows of 2 (measured on SDK 4.0.37)), which stays cheap because the object covers few pixels.
  Bubbles painted on the surface read as dots stuck to the glass.
- Light glowing through many soft pieces at once (a cotton ceiling with lights in it) is one world-space overlay mesh
  per colour, built from every piece's triangles that colour reaches past a cutoff and carrying its falloff in vertex
  colours: submissions then grow with colours instead of pieces times colours (a cotton-glow overlay builder).
  Material passes still count as described in Fewer renderers; check the resulting overdraw on the headset.
- Per-pixel randomness that must agree across pixels (which bubble a cell holds) gets identical inputs everywhere: pass
  a per-object seed `nointerpolation` (interpolating even a constant drifts its last bits), hash integers rather than
  floats (a float hash blows those bits up into a different answer per pixel), and never mark an empty slot with a zero
  size, because rounding lets near misses through as hits. Take `fwidth` and other derivatives before any branch or
  early return: a 2x2 pixel block that splits on the branch reads them as garbage, which shows as speckle.
- When to fake a mirror and when to use the SDK's: [build-for-each-device](../build-for-each-device/SKILL.md).
- **No loops over scene data in a shader.** Anything that depends only on where a point sits (distance to a road, a path,
  a shore) is baked once into a world-space map and read with one sample. Measured (measured on SDK 4.0.37): a snow shader walking 50 road
  segments per vertex and 12 footway segments per ground pixel took a Quest 2 standing idle from about 56 to 23 FPS while
  a PC ran unchanged; a 680 × 745 RGHalf distance map (10 cm texels, about 2 MB, non-readable) brought it back with
  pixel-identical snow (a `SnowTrackMap.cs` built from the path segments).
- A value sampled per vertex is blended across the triangle, so a distance there keeps its sign: a ground triangle
  spanning a road reads +0.9 and -0.9 at its corners, and only the signed blend crosses the rut lines. Drop the sign where
  paths branch (footways meeting at a square): each segment's side disagrees there, and a blend across the flip passes
  through zero.
- A cost that grows with resolution (Quest 2 worst, PC VR Link down, the desktop window fine) is per-vertex or per-pixel
  work. Editor timing measures the CPU preparing draws and can't see it; decide with an A/B build on the headset or OVR
  Metrics.

## Textures and memory

- ASTC, starting at 6x6 (3.56 bits a pixel; 4x4 is 8, 8x8 is 2) and bigger blocks for small or far textures; 1024 px is plenty for most world textures (measured on SDK 4.0.37); the SDK's [performance](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/reference/performance.md) page gives the texture limits the Builder warns about. Crunch only shrinks the download, not memory.
- Scene report check for oversized Quest textures: [test-in-play-mode](../test-in-play-mode/SKILL.md).
- We recommend 4x4 or 5x5 blocks for normal maps and textures that carry text, because block artefacts show most in fine
  detail and surface direction, and 6x6 for the rest (Unity calls 5x5 or 6x6 a good starting point,
  [texture compression](https://learn.unity.com/tutorial/texture-size-color-space-and-compression-6266)). Set it in an
  Android override beside the PC settings, so Windows keeps its own format; alternative: one block size everywhere,
  checked up close on a Quest.
- Read/Write stays off on textures: Unity then keeps a second copy of the texture's data for scripts
  ([texture import settings](https://docs.unity3d.com/2022.3/Documentation/Manual/texture-type-default.html)), and
  nothing in a world reads a texture's pixels at runtime. Model files are the exception (below).
- One texel density for the whole project (texels per metre, picked once from how close players stand to the busiest
  surfaces) keeps neighbouring surfaces equally sharp. Check it with a checker texture swapped onto every material for
  one pass: a surface whose squares read bigger or smaller than its neighbours' gets its UV scale or its texture size
  changed. Generated meshes carry metre-based UVs for this ([generate-geometry](../generate-geometry/SKILL.md)).
- Mipmaps on (a third more memory, much less bandwidth) except for textures always seen at one fixed distance; filtering
  trilinear, or bilinear with low anisotropy only on large ground surfaces.
- A point-filtered palette texture (one cell per colour) can't carry gradients: smooth ramps need bilinear filtering and
  padded strips, so a gradient gets its own small texture.
- Lightmap encoding stays Normal: on Android with ASTC every encoding costs the same bits, and Low Quality clips anything
  brighter than 2.
- Meta closes an app past a memory limit per headset, avatars and the app included
  ([Meta's memory guidance](https://developers.meta.com/horizon/documentation/unity/po-memory-ram/)).

## The Builder's budget warning and mesh memory

- The checklist's "heavy for Quest" triangle count isn't what draws: it opens every model file the scene depends on and
  adds up every mesh inside it, used or not, plus merged meshes and the switched-off originals they replace. What draws is
  far less, so measure what a camera draws before cutting anything.
- Model files that carry big unused meshes (a pack's extra variants, a bed's unused headboard): copy the meshes the scene
  uses into standalone assets under `Assets/<World>/Meshes/Extracted` (exact copies, lightmap UVs included, so the lighting
  stays valid) and point the scene at them; `extracted_map.txt` records each copy's source. That clears the warning with no
  visible change.
- Read/Write: the Builder turns it on for every model file the scene uses. The Basis SDK's metadata step
  (`BasisBundleBuild.EnsureReadWriteEnabled`, run on each build to count triangles) reimports any model with it off, so
  commit model metas with it on; turning it off only gets undone at the next build. Mesh assets (merged, extracted,
  Lite) aren't model files, so they keep the setting they're saved with: the merge tool marks merged meshes non-readable,
  and they ship without a CPU copy. The Builder's Mesh memory warning lists both kinds and offers to turn Read/Write
  off: take that for mesh assets nothing reads at runtime, and copy the big model-file meshes out as above first, since
  the next build turns theirs back on.
- Prove an optimization changed nothing with a visual baseline
  ([find-visual-glitches](../find-visual-glitches/SKILL.md), Visual baselines).

## Lightmaps

Supersampling and the rest of the bake settings are in [light-a-world](../light-a-world/SKILL.md).
Lightmap memory is small next to the texture budget (the SDK's [performance](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/reference/performance.md) page), so sharper lightmaps are cheap at runtime.

## Optional editor audits

Before and after an optimization, the Unity package offers these read-only reports under
`Tools/AltspaceVR-Kit/Draw calls`, also callable in `AltspaceVRKit.SceneChecks`. They never run from a build hook or
block a build. They include inactive and disabled components across open scenes, excluding EditorOnly hierarchies;
they do not predict which platform filters, LODs or cameras will draw them.

- `MaterialBatchingCheck.Report()`: materials grouped by shader, distinct material keyword sets, property-block users
  and groups with identical shaders, keywords and property values (including texture references, scale and offset).
  It calls the internal [ShaderUtil.GetSRPBatcherCompatibilityCode](https://github.com/Unity-Technologies/UnityCsReference/blob/6000.3/Editor/Mono/ShaderUtil.bindings.cs)
  by reflection for each subshader: code 0 is compatible, other codes are incompatible and included in the report;
  only a missing method falls back to unknown. Confirm the active draw in Frame Debugger
  ([Unity's SRP Batcher guide](https://docs.unity.com/en-us/engine/6000.0/manual/analysis/graphics-performance-profiling/in-urp/reduce-draw-calls-urp/srpbatcher/srpbatcher)). The keyword count excludes
  engine/global keywords and passes; matching material groups are candidates to review before sharing, not an automatic edit.
- `DuplicateMeshCheck.Report()`: distinct assets or generated meshes with identical vertex/index buffers (positions,
  normals and every UV included), submeshes and bounds; lists users and potential buffer bytes saved by sharing an
  asset. Different layouts/order are not matched, and skinning/blend shapes are reported as unchecked. This saves
  geometry storage, not draws; other references may retain a duplicate. It reads non-readable meshes through
  [MeshUtility.AcquireReadOnlyMeshData](https://docs.unity3d.com/6000.3/Documentation/ScriptReference/MeshUtility.AcquireReadOnlyMeshData.html)
  without changing import settings.
- `TinyDetailCheck.Report(distanceMetres, thresholdPixels, viewHeightPixels, verticalFieldOfView)`: per mesh/renderer,
  triangles below a projected equivalent-square side and bounds area per triangle, worst offenders first. All faces
  are estimated face-on at the supplied distance with renderer scale applied; visibility and animated skin poses are
  not measured. The menu's sample inputs are illustrative, so pass the world's viewing conditions before deciding
  what to decimate.
- `EmbeddedGraphCheck.Report()`: groups exact serialized copies of embedded Script/State graphs and counts machines
  using graph assets, for the [shared-system rule](../../rules/WORLD.md#rules); accepts a machine list and `Accept(machine, reason)`.

The renderer audits also accept an explicit renderer list as their first argument. A saved scene can mark a finding intentional
with that check's `Accept(renderer, reason)`; only that explicit call writes the existing accepted-findings file in
ProjectSettings. Unsaved scenes still report but cannot retain acceptances. Counts and raw estimates remain visible.
Frame captures, report diffs and running the package's tests: [measure-performance](../measure-performance/SKILL.md),
Measuring in the editor.

## SDK docs

The SDK's own pages are the source of truth for component fields, limits and APIs; read the page before relying on an API fact here.

- [reference/performance.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/reference/performance.md)
- [building-in-unity/builder.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/builder.md)
- [components/special.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/special.md)
- [shaders/overview.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/shaders/overview.md)
- [building-in-unity/large-worlds.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/large-worlds.md)
