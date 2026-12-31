---
name: optimize-meshes-and-materials
description: "Use when a world adds props or materials, or the Builder warns about its budget: merging, colliders, probes for tiny props, decimation, cheap shaders, vertex channels, texture compression, texel density and Read/Write, and lightmaps. Also when there are too many draw calls or batches, SetPass calls are high, textures are too big, or sunlit colours wash out pale."
metadata:
  category: "performance"
  sdk-checked: "4.0.50"
  sdk-checked-on: "2026-12-25"
---

# Optimize meshes and materials

## Files beside this one

Before you plan or build, open each file whose line matches the task.

- [cheaper-shaders.md](cheaper-shaders.md): open it when choosing, replacing or writing a shader or changing a material.
- [textures-and-memory.md](textures-and-memory.md): open it when textures or the bundle are too big, or the Builder warns about its budget.
- [editor-audits.md](editor-audits.md): open it when you want a report of draw calls, duplicate meshes, tiny details or embedded graphs before and after a change.

## Draw calls: the URP order

Draw cost is mostly render-state switches; the measurements behind this and the host-owned settings are in
[measure-performance](../measure-performance/SKILL.md#what-limits-a-frame). Keep its before/after Batches and SetPass
evidence with each change, following [Unity's method selection](https://docs.unity.com/en-us/engine/6000.0/manual/analysis/graphics-performance-profiling/reduce-draw-calls/optimizing-draw-calls-choose-method):

1. Check each shader's SRP Batcher compatibility with `MaterialBatchingCheck` ([editor-audits.md](editor-audits.md)); keep compatible shaders and few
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
  extra without changing the view (`DuplicateMeshCheck`, [editor-audits.md](editor-audits.md)). Stacked shapes such as mist sheets use one mesh with
  different transforms and shared materials from the order above.
- Manual combining is a separate content change ([Unity: combining meshes](https://docs.unity.com/en-us/engine/6000.0/manual/analysis/graphics-performance-profiling/reduce-draw-calls/draw-call-batching/combining-meshes)).
  One renderer still has draws for its material/submesh passes and shadows; sharing a shader makes them cheaper,
  while sharing a material and combining its geometry can remove draws.
- We recommend merging in the scene with an editor tool that owns only its own root, as the last step before the bake,
  so the bake, occlusion and the room views all see the merged meshes; merging at build time instead keeps the scene
  as authored but needs the merge to carry each piece's lightmap UVs and lightmap index. The tool, which
  the world writes, merges static renderers that share a material, a part of the building (a floor, a wing, outside) and
  a cell into one mesh under its root, and a second command restores the originals for editing ([place-furniture-and-props](../place-furniture-and-props/SKILL.md) moves props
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
  first (`TinyDetailCheck`, [editor-audits.md](editor-audits.md)), then use the decimation workflow only where the view survives unchanged.

## Colliders: a few primitive shapes per prop

Physics tests primitives far more cheaply than meshes, and a collider only has to stop people walking through something:

- Props collide as boxes and upright cylinders declared where the prop is placed, never as their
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

Which props take light from probes instead of lightmaps, by size, is in [light-a-world](../light-a-world/who-receives-what.md), Who
receives what: a probe-lit prop costs no lightmap space.

## Decimate heavy props

- The steps, as scripts the world keeps: export each chosen mesh to OBJ in raw Unity coordinates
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

## Lightmaps

Supersampling and the rest of the bake settings are in [light-a-world](../light-a-world/SKILL.md).
Lightmaps count towards the world's texture memory like any other texture (the SDK's [performance](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/reference/performance.md)
page), so sharpen them where players look close and check the total after the bake.

## SDK docs

The SDK's own pages are the source of truth for component fields, limits and APIs; read the page before relying on an API fact here.

- [reference/performance.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/reference/performance.md)
- [building-in-unity/builder.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/builder.md)
- [components/special.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/special.md)
- [shaders/overview.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/shaders/overview.md)
- [building-in-unity/large-worlds.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/large-worlds.md)
