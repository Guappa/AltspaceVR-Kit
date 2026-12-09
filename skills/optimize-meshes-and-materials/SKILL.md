---
name: optimize-meshes-and-materials
description: "Use when a world adds props or materials, or the Builder warns about its budget: merging, colliders, probes for tiny props, decimation, cheap shaders, textures and lightmaps."
metadata:
  sdk-checked: "4.0.38"
  sdk-checked-on: "2026-12-08"
---

# Optimize meshes and materials

## Fewer renderers: merge static props

- Merging is the way to cut draws for repeated scenery (trees, posts, rocks): instancing is off the table (see Materials)
  and static batching, on by default, keeps one draw per renderer.
- Merge at build time, never in the saved scene: an editor `IProcessSceneWithReport` runs on the build copy the Builder
  makes (the SDK's own `CustomSceneProcessor` strips objects there the same way), so props stay separate for editing and
  the merge always follows the latest bake. A lightmapped piece keeps its light by carrying its lightmap UVs times its
  renderer's lightmap scale and offset into one merged mesh per lightmap. A merged mesh takes one light-probe sample at
  its centre, so probe-lit pieces group only where the baked probe light at each piece matches that centre. Pieces
  merge only with others under the same nearest page-driven ancestor (the first with a BS component), and the merged
  mesh sits under it, so the page's toggles and moves of a map or a prop still carry its scenery. The originals' renderers
  are switched off, never removed: the SDK bakes occlusion on the saved scene before the build, so its data names them.
- A `Merge Static Props` editor tool (`StaticPropMerger.cs`) merges static renderers that share a
  material, a zone (hall, loft, wing ground floor, upper floor, outside) and a 1.5 m cell (6 m outside) into one mesh under
  `MergedProps/Merged<Zone>`. Originals keep colliders and seats but stop rendering; `Unmerge Static Props` restores them.
  Merge last, after props are final, then bake: merged objects replace the originals in the lightmaps.
- Left alone: anything under an SDK component (grabbables, seats, doors, anything the page finds by BS Object Id),
  animated objects, LOD groups, transparent materials, non-URP shaders, non-Default layers, non-static objects.
- A renderer retires only if every submesh found a merge partner, or a multi-material prop loses a part.
- Lightmapped pieces keep their own lightmap unwraps: each piece's UV bounds move into a rectangle sized by its world area,
  with 3 kept texels of padding, and the merged object's Scale In Lightmap is divided by the packing coverage, since Bakery
  sizes an object's map from world area times scale over its UV bounds.
- Cells stay small because a merged mesh gets one light-probe sample and one culling box.

## Colliders: a few primitive shapes per prop

Physics tests primitives far more cheaply than meshes, and a collider only has to stop people walking through something:
- Props collide as boxes and upright cylinders declared by the generator (`fixtures.solid`, `solid_cylinder`), never as their
  mesh. A shelf and everything on it is one box; a terminal or console one box.
- A tall round thing (a specimen tube) is a CapsuleCollider; a wide, low one (a round table) is four crossed boxes making an
  octagon, since a capsule that wide swells into a ball.
- A table collides only as a 5 cm slab matching its top (`TABLE_SLAB`): people can stand on it, and nothing under it needs a
  collider.
- A curved bench collides as a handful of straight blocks, each no more than about 5 cm off the curve.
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
- Moving things (enemies, projectiles, corpses) get no colliders at all; a script works out their hits by distance. A
  moving collider is the one kind that costs physics every frame.

## Tiny props take light from probes

A 2 cm bauble gets no useful lightmap texels. Lightmapped props under 0.5 m go to Receive GI = Light Probes (they still
Contribute GI, so they cast baked shadows). Props with baked emission (candles, tree bulbs) stay lightmapped so their glow
keeps baking. Outdoor props need outdoor probes to blend from (see [bake-lighting](../bake-lighting/SKILL.md)).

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

## Cheaper shaders

- Bakery bakes with directional mode None, and every light is baked, so a normal map only shows through reflection probes,
  light probes and the few realtime lights. Specular highlights only respond to realtime lights.
- Matte opaque materials (smoothness at most 0.35 and metallic at most 0.15 (measured on SDK 4.0.37)) move from URP Lit to Simple Lit with
  specular off. Measure from the maps, not the sliders: smoothness is the metallic map's alpha times the slider, and an
  average hides metal regions, so a material with over 1 % metal texels or 5 % glossy texels stays Lit (a lamp whose pole
  shares a texture sheet with its shade turned cream when converted).
- Strip keywords the new shader doesn't declare; packs carry HDRP and other pipelines' keywords. Keep one rule for all
  materials, since the SRP Batcher batches by shader variant and odd keyword mixes split batches.
- In Simple Lit `_SpecularHighlights` 1 means no specular (the enum is SpecularTextureAndColor = 0, NoSpecular = 1).
  Its keywords follow its properties: URP derives them again on import, so set the properties and call the editor's
  `SimpleLitShader.ValidateMaterial` (by reflection from `execute_code`) rather than enabling keywords by hand.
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
- Leave reflection-probe blending and box projection on (the app has them on).
- Leave each material's GPU Instancing box off: URP batches through the SRP Batcher, and instancing only adds variants
  (VRChat's advice to tick it is for the Built-in pipeline). Skinned meshes can't be instanced at all.
- Scenery that only ever shows baked light (far cliffs, a skyline) can use Baked Lit, the cheapest lit shader, but no
  realtime light or shadow lands on it, and a second shader costs every draw that switches to it. Worth it only for
  heavy, far-off draws; ground that enemy and tower shadows fall on stays Simple Lit.
- Nothing may depend on the depth or opaque texture (soft particles, Shader Graph Scene Color or Scene Depth, refraction,
  depth-fade water): either it breaks on Quest or it pushes the host off its fast on-tile path.
- Normal maps read flat in stereo and barely show on baked statics (directional mode None): model a bevel you can see,
  drop the normal map on baked scenery. Masonry reads as stone without one: a single brick-course texture on
  world-space UVs (projected along each face's main axis, in metres) keeps the courses at one size and lined up across
  every piece and seam, and modelled trim (plinth, string course, corner quoins, window and door surrounds,
  crenellations) gives the relief the bake can shade.
- The stock URP shaders ignore vertex colours; baking light or AO into vertex colours needs a custom shader. (The SDK's AOBaking component bakes AO into vertex colours on each player's device at load; a palette shade costs nothing.) In a palette
  world a darker shade on a crevice face does the same for free.
- Depth inside a thin glowing object (bubbles in a tube) is traced per pixel against a fixed handful of procedural
  spheres (a bubble-water shader: at most 8 rows of 2 (measured on SDK 4.0.37)), which stays cheap because the object covers few pixels.
  Bubbles painted on the surface read as dots stuck to the glass.
- Light glowing through many soft pieces at once (a cotton ceiling with lights in it) is one world-space overlay mesh
  per colour, built from every piece's triangles that colour reaches past a cutoff and carrying its falloff in vertex
  colours: four colours cost four transparent draws and about the cotton's own triangle count, where an overlay per
  piece per colour costs a draw each (a cotton-glow overlay builder).
- Per-pixel randomness that must agree across pixels (which bubble a cell holds) gets identical inputs everywhere: pass
  a per-object seed `nointerpolation` (interpolating even a constant drifts its last bits), hash integers rather than
  floats (a float hash blows those bits up into a different answer per pixel), and never mark an empty slot with a zero
  size, because rounding lets near misses through as hits. Take `fwidth` and other derivatives before any branch or
  early return: a 2x2 pixel block that splits on the branch reads them as garbage, which shows as speckle.
- No mirror cameras (a camera mirror triples draws); fake a mirror with a mirrored copy of the static room behind glass.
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
  and they ship without a CPU copy.
- Prove an optimization changed nothing: render fixed viewpoints before and after with the real lighting and diff the images;
  views with flames or snow move by themselves, so measure that noise with two renders first. Place both cameras by the
  same code (a height measured from the ground, not a rounded copy of it): a few centimetres off reads as a change everywhere.

## Lightmaps

See [bake-lighting](../bake-lighting/SKILL.md). Render at twice the kept density and let Bakery scale the colour maps down on import.
Lightmap memory is small next to the texture budget (the SDK's [performance](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/reference/performance.md) page), so sharper lightmaps are cheap at runtime.

## SDK docs

The SDK's own pages are the source of truth for component fields, limits and APIs; read the page before relying on an API fact here.

- [reference/performance.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/reference/performance.md)
- [building-in-unity/builder.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/builder.md)
- [components/special.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/special.md)
