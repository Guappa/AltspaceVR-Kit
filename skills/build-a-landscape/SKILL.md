---
name: build-a-landscape
description: "Use when making an outdoor world or landscape: picking its style first (low-poly, stylised or realistic), hills and mesas, paths, trees, rocks and scattered props, and the sky, fog, far scenery, far clipping plane and shadows outdoors; mesh ground or Terrain, scatter budgets, impostors and wayfinding (landmarks, paths and light that lead the eye). Also when the horizon looks cut off or empty."
metadata:
  category: "world"
  sdk-checked: "4.0.50"
  sdk-checked-on: "2026-12-25"
---

# Build a landscape

## Pick the style first

Read the wanted style from the world's own `AGENTS.md` (its style target) and the creator's words or reference pictures.
When neither says, ask before modelling anything, and write the answer into the style target. Never settle on low-poly,
or any other look, because this skill has more to say about it. Ground, paths and dressing, the sky and wayfinding below
are for every style; how surfaces, trees and rocks are made follows the style:

- **Low-poly** (big flat faces, palette colours): a full method, in Low-poly surfaces and plants below.
- **Stylised with more detail** (rounded canopies, textured stone, more faces): partly covered. The low-poly section's
  ground grid and welded trunks are a starting point; its face sizes and flat colours are not the target. Textures and
  texel density are in [optimize-meshes-and-materials](../optimize-meshes-and-materials/SKILL.md).
- **Realistic** (blended ground textures, leafy trees, scanned rock): **the kit has no proven method for a realistic
  landscape yet.** Tell the creator so before starting. The kit covers only parts of it: importing scanned models
  ([import-assets](../import-assets/SKILL.md)), leaf cards ([generate-geometry](../generate-geometry/SKILL.md)), texture
  sizes and what foliage costs ([optimize-meshes-and-materials](../optimize-meshes-and-materials/SKILL.md)), and what a
  bake does to normal maps ([light-a-world](../light-a-world/SKILL.md)). Blending ground textures, trees and grass that
  simplify with distance, and surface detail under baked light are untested here: build one small patch, measure it on
  the weakest headset the world targets ([measure-performance](../measure-performance/SKILL.md)), and show the creator
  before filling the map.

## Ground, paths and dressing

- Derive the playable boundary and its guards with [keep-players-in-bounds](../keep-players-in-bounds/SKILL.md).
- Ground is a generated mesh or Unity Terrain. We recommend starting from a mesh, because the kit's lightmap, merging
  and scatter methods were worked out on one, and creators report Terrain heavy on standalone headsets (on forums; we
  know of no Meta or Unity page that measures it); alternative: Terrain, which the app includes
  ([troubleshooting](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/reference/troubleshooting.md)), measured on
  a Quest against a mesh of the same ground before a world commits to it.
- Level a path last, after every other flattened patch (pads, plazas): a patch's easing reaches past its own edge, and
  applied after the path it tilts the road across its width. Anything that stands at a road's edge (a sign, a build menu)
  gets its own level shoulder cut into any bank there: with cells a couple of metres wide, a bank begins rising right at
  the edge row and buries whatever stands a metre past it.
- The ground never ends where a gap can show its edge: carry it out under and past the rim in a few very coarse rows and
  let it rise gently (under the soil-colour slope) into the skyline mountains, which stand with their foot buried in it.
  Check by looking straight out from every edge of the walkable area at eye height, not only from overview cameras.
- A rim of scattered pieces (mesas) leaves notches that show open land past the edge from anywhere in the map. Close
  them in the generator: from every couple of metres of the walkable edge, at eye height, look out across a fan; a
  sightline that meets no rim piece and no ground above eye level within 30-odd metres gets a filler piece standing on
  it, as tall as its neighbours, until none sees out. Never plug a notch with a prop in front of it: from any height
  above the prop the gap still shows.
- Scatter dressing by raycasting the real ground meshes (height, slope, and the face's material, so nothing grows on rock
  or the path), with keep-outs for paths, build spots, buildings and every viewpoint players watch from, checked again
  after placing so a broken rule fails the build. Copies of one model near each other get turned well apart. The
  scatter seats each piece on the ground as it was when it ran, so any change to the ground (a mesa top raised, a
  slope reshaped) runs the scatter again before the hook-up, or the pieces on it float or sink.
- A view to clear in a finished, seeded scatter (a new lookout) is taken out after placing, as a pass that drops what
  stands in it, and added to the check: a keep-out during placement changes the random draws and moves every piece after
  it. Diff the written placements to confirm only the view's pieces went.
- Nothing clips: load every built structure into the scatter at its real spot, give each model a footprint read from its
  own mesh (a foot band and a crown band, with the crown's radius and the height it starts at), and before placing a
  piece drop rays round both bands: ground or a structure higher than the band leaves free there is a clip (a canopy in a
  railing, a trunk in a bank, a bush in a wall). Footprints keep pieces off each other, off fence spans and off the space
  a future tower or a walking enemy fills. Fixed pieces (lamps, signs) take the nearest clear spot instead of their
  exact one.
- Measure every rule against a piece's whole footprint (crown included), never its centre: a boulder centred 2 m from the
  road still lies across it. Keep clear where people walk, not only where things stand: stair feet, door fronts, the
  ground round a well or stall, and every place people gather, out past its seats (a campfire ring and its benches).
  Each one is a keep-out in the scatter itself; a log pile beside a fire passes every clipping check and still looks wrong.
- A piece stands only on ground level enough under its whole foot, and settles to the lowest point there; on a bank edge
  a rock hangs over the drop and a tree's roots float.
- Place like nature does: trees in groves of mostly one colour, rocks as a boulder with smaller stones, bushes, tufts and
  fallen wood at the feet of trees and rocks, flowers in patches. Uniform random scatter reads as dropped.
- Fences run as connected lines along straight, level stretches, each span sharing the next one's post and the run ending
  on a single post; a span laid along a curve's direction swings across the road. Turning copies apart is for natural
  pieces only: turned fences and lamps point anywhere. A lamp's arm reaches over open ground, never toward a wall.
- Wind is a vertex shader, not animation: each vertex bends by a share stored in the mesh (0 at the roots, 1 at the
  crown's top), phased by world position so neighbours sway out of step. From SDK 4.0.46 several BS/Mobile shaders
  carry it, with a mask that picks the channel holding the share
  ([Mobile Shaders](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/shaders/overview.md), Scroll and Wind);
  keep the sway small against the mesh (the page says why). On URP, a copy of Simple Lit (a `Sway.shader`) reads the
  share from the second UV channel; keep the copy's stereo macros (`UNITY_SETUP_INSTANCE_ID`,
  `UNITY_INITIALIZE_VERTEX_OUTPUT_STEREO`) in the edited vertex function and check it in a headset: a shader that drops
  them shows in one eye only, which flat Play mode never shows. Either bends vertices without a transform clip or an
  extra animation pass; its shader variant can still change batching. Follow the draw-path rules in
  [Draw calls: the URP order](../optimize-meshes-and-materials/SKILL.md#draw-calls-the-urp-order). The second UV channel is free only on probe-lit
  meshes, so a lightmapped mesh that sways takes a BS/Mobile shader with its share in a vertex colour.
- Small static dressing (tufts, flowers, bushes, rocks, logs, fences, lamps) is merged into one mesh per square of
  ground ([optimize-meshes-and-materials](../optimize-meshes-and-materials/SKILL.md) has the merge and the square's
  size) and lightmapped with the map's own models, subject to that skill's material and culling constraints. Hundreds
  can stand in view, so compare the worst view with [measure-performance](../measure-performance/SKILL.md).
  Only what moves, sways or the page and hook-ups look up by name stays a piece.
- Check the merged dressing against the triangle budget from the worst viewpoint (the walkable spot that sees the most
  squares at once), not square by square. Give each merged square of small dressing (tufts, flowers, pebbles) an LOD
  Group whose last level is Culled a short way out ([cull-what-cannot-be-seen](../cull-what-cannot-be-seen/SKILL.md)),
  so it drops out where nobody sees it. Plant densely only where movement is blocked anyway (behind a fence, on a bank
  past the bounds), as Meta advises for dense foliage
  ([art and performance](https://developers.meta.com/horizon/design/art-and-performance/)): nobody expects to walk
  through it there, and its overdraw stays off the paths.

## Low-poly surfaces and plants

Only for a world whose style is low-poly.

- A heightfield is for walkable ground only. Cliffs, hills and anything out of bounds are separate meshes with a few big
  faces (prisms with a grassy cap, a ridge strip for far mountains): a grid fine enough to draw a steep face splits it into
  rows of upright slivers, and a striped wall reads worse than a plain one. Big faces are also what keeps such worlds fast.
- Keep heightfield cells near-square everywhere the eye reaches; rows much longer than their columns smear slopes into
  slanted slivers. Jitter interior vertices by about a fifth of a cell so faces break up irregularly.
- Colour a face by what it is (path, ground, bank), never by a slope threshold on a surface that crosses it back and forth:
  a hillside near the threshold stripes. Where a slope does choose the cover (grass or bare soil on a bank), a face within
  about 10 degrees of the threshold takes the cover most of its neighbours have, or a lone grass face sits in a soil bank.
- Line the grid up with the long straight edges of a path, a cell the width of the path's half-width, so the edges fall on
  rows; snap only points within just under half a cell of a curved edge, or neighbouring points fold faces over.
- A bend's curved edge still crosses the grid aslant, and a flat-coloured triangle straddling it takes one colour, so the
  edge steps along whole triangles and the path narrows there (to half its width at a tight turn). Split each triangle
  that straddles the edge by more than its wobble once, along the edge, and colour each piece by its side; then measure
  the painted width along the whole path (rays across it) rather than trusting the look from one view.
- Ground near the player stays large-faced (1.5-2 m); detail comes from props (trees, rocks, logs, fences, plants), not
  from a denser grid.
- A branching shape (a tree's trunk, roots and limbs) is one welded surface: a stick skeleton wrapped by Blender's Skin
  modifier, rounded once and decimated back to big facets (about a quarter), with a little random bulge. Separate tubes
  never join cleanly: same-width tubes lying on each other slice into slivers, a narrower limb on a flat top leaves a
  ledge from below and a box from above. Check a fork from below, beside and above. Tube rings keep one fixed
  orientation, or a leaning tube twists its faces.
- Everything opaque: canopies as solid faceted blobs, grass tufts as a few opaque triangles, water as an opaque faceted
  surface in palette shades, clouds as opaque meshes drifting on a slow Legacy clip, never particles or cards.

## Sky, distance and shadows

- A world sets its own clipping planes with the SDK's Scene Settings in the scene (`clippingPlane`), the far plane at the
  farthest anything stands from where a player can be. The SDK's default far plane is 1,500 m; a far plane set too short slices distant scenery flat, and it pops as a player turns their head (a flat cut shows more at the edges of the view than ahead). Clipping popping out of view as the head turns is the far plane, never
  occlusion, which depends only on where the player stands.
- Scene report check for scenery past the far plane: [test-in-play-mode](../test-in-play-mode/SKILL.md).
- Never leave Unity's default skybox in a scene; Meta names it computationally expensive on standalone headsets
  ([mobile performance](https://developers.meta.com/horizon/documentation/unity/unity-mobile-performance-intro/)). We
  recommend a sky dome of about a hundred vertices with an unlit material drawn after the opaques as the default,
  because it draws only the pixels the scenery leaves and carries a painted gradient or clouds in its vertex colours or
  one small texture; alternative: a cubemap skybox, measured against the dome on a Quest.
- URP's built-in fog is worked out inside each shader, with no extra pass, and linear fog is the cheapest mode; Meta's
  "avoid fog" means the old full-screen effect. Match the fog colour to the sky's horizon so the far ground melts into it,
  and keep a sky dome on a shader without fog, or it fogs to a flat colour. Scene fog off strips the fog variants.
  Set the fog colour and the sky's horizon colour from one value in the generator, so a change to one never leaves a
  band where the far ground meets the sky.
- Ground mist is a few thin see-through layers following the ground, ankle to waist, each broken into wisps by one
  tiling noise texture sampled at two sizes drifting apart. Flat vertex-alpha sheets read as frosted glass or snow, and
  thick low layers swallow the headstones. Thin the layers round the viewer and let them gather with distance; the
  depth comes from that and the scene fog. Volumetric fog assets raymarch from a runtime script or renderer feature,
  which the app never runs.
- Fog that fills the air (not only the ground) is thick scene fog plus soft cloud cards hanging at every height, the one
  place for stacked see-through cards: every card in one mesh on a shared material, turned to the viewer in the vertex
  shader (no script, no BS Billboard), and dissolved within a few metres so a player walks into clear air and the cards
  nearest the eye, the ones that fill the screen, never draw. Measure the frame on a Quest before adding more cards.
- Far scenery is a few merged meshes (mesas, a ridge strip), with no more detail than shows from where players stand.
  Billboards that turn to face the viewer warp with head movement in VR; a fixed card or a merged cluster, kept far, is
  the cheap stand-in. Avoid long, thin or sparse merged bounds, which never cull. Alternative for far trees: impostors
  (each tree rendered at edit time from many directions into an atlas, drawn on a quad whose shader picks the view
  nearest the camera's), which hold a tree's shape from more angles than a fixed card; check them in a headset, since a
  turning quad can warp with head movement as billboards do.
- Distance culling with LOD Groups and which outdoor shapes occlude:
  [cull-what-cannot-be-seen](../cull-what-cannot-be-seen/SKILL.md). Shadows outdoors: only what moves casts realtime
  shadows, and static scenery's shadows are baked with the hook [light-a-world](../light-a-world/SKILL.md) describes
  (Who receives what), which also builds the soft shadow card under each moving piece.

## Wayfinding

Players find their way by what they see from afar, so the way through a landscape is built, not left to a map:

- A landmark (a tower, a lone big tree, a lit beacon, a gap in a ridge) stands at every point where paths split, tall or
  bright enough to be seen from the one before it.
- Paths read as paths: a colour and a width the ground has nowhere else, running toward the next landmark, with dressing
  along their edges rather than across them.
- Light leads the eye: the way on is brighter than the dead ends, and a lit landmark or a warm window at the end of a
  path draws players toward it at dusk and night.
- Check it by standing at the arrival point and at every fork: the next goal is in view without turning round. Where the
  spawn faces and what greets an arrival: [design-for-comfort-and-access](../design-for-comfort-and-access/SKILL.md).

## SDK docs

The SDK's own pages are the source of truth for component fields, limits and APIs; read the page before relying on an API fact here.

- [components/rendering.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/rendering.md)
- [building-in-unity/large-worlds.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/large-worlds.md)
- [components/player-setup.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/player-setup.md)
- [shaders/overview.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/shaders/overview.md)
- [reference/performance.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/reference/performance.md)
