---
name: generate-geometry
description: "Use when building a world's shell, rooms, stairs or terrain from code, or setting up stair and step colliders players walk (players trip on the stairs or bump their heads on a spiral stair): generated meshes, lightmap UVs on a rebuilt mesh (blade-shaped scratches across it), welded built-in forms, a generated skeleton with props as assets, texture families and trim sheets, and depth offset for printed marks. Also when a generator overwrote a change, undid an edit, or needs to stop replacing hand edits."
metadata:
  category: "world"
  sdk-checked: "4.0.50"
  sdk-checked-on: "2026-12-25"
---

# Generate geometry

## Generated geometry

- A generator that rebuilds a lightmapped mesh regenerates its UV2 after the final geometry change, before baking.
  Run the kit's `LightmapUvCheck` afterwards; [light-a-world](../light-a-world/SKILL.md) owns that report and the bake-count check.
- Triangle crossings alone miss aligned penetrating boxes and fully enclosed solids. For closed parts with overlapping
  bounds, also test interior surface samples against the other volume. Signed contacts use outward normals after any
  coordinate-system reflection. Mutation fixtures include an aligned overlap, a contained solid and detached piping.
- A facing ray must hit the tested triangle in its own mesh. A distance tolerance alone can report a hidden back face
  when a front face lies micrometres before it; keep an occluded-face fixture alongside reversed-winding fixtures.
- Crossing tests miss parallel stacked faces. Use room-space BVH candidates within each triangle's enclosing radius
  plus the gap tolerance, then clip projected overlap within the plane slab: normals within 10 degrees, gap below
  5 mm and accumulated overlap above 1 cm2 fail unless the full pair is named with its construction reason. BVH
  triangle-overlap alone misses separated parallel faces; a 4 mm offset mutation must fail.
- Split a material after assigning world-scale UV0. Check matching boundary edges for offset and density, including
  curved split pieces; a UV shift and a scale change must both fail. Different materials meet at construction lines.
- Water or a surface that must hide at a lip folds its geometry away there (the edge row turned down under the lip),
  never tucked with an offset: moving edge vertices while their neighbours stay fixed stretches every triangle joined
  to them.
- A dropped solid bulkhead closes from its underside to the room ceiling. Check watertightness, inward-origin rays
  against its back faces and any geometry inside, then export its simple collider bounds from the same layout.

- Walls, beams, loft, bar and fireplace are generated meshes with metre-based UVs, so tiled textures keep their real size;
  Unity's primitive cylinders stretch them.
- Log walls are scribed: each log overlaps the one below by about 7-11 cm. Round logs that only touch (under 4 cm of
  overlap) show light through wherever the hewn contour dips; such a wall gets a 4 cm chinking board down its middle, hidden
  inside the logs. Scan every wall for neighbouring logs' vertical overlap after generating one. Rounded edges on wood (railings, stair parts) read as
  hewn timber; sharp box edges look machined.
- A generated log beam reads as a pipe if it is a straight, evenly round cylinder. Give it a real taper from butt to tip,
  a gentle bow of a couple of centimetres, an oval cross-section whose bumps change along the length rather than repeating
  every ring, and a few knots; keep any face another part rests on flat and where it was. A beam takes the material of the
  timbers it joins.
- Joists and beams close under a ceiling throw long baked shadows from lamps just below them; keep them shallow (10 cm
  rather than 20) where a lamp hangs or sits near the ceiling.
- Every generated part is closed on all sides, including the side meant to rest against something: a bar shape left open
  at its base is see-through from behind once it's used as a chair back or seen under a seat. Set such a closing face a
  few millimetres inside the part (more for deeper parts), so it never shares a plane with what the part rests on or with
  a neighbour's closing face.
- Every exported piece is closed wherever a player can see an end: a cut timber gets a flat cap, a sharpened one a real
  point (not a tiny open ring), since back faces are culled and an open end shows the inside or straight through. The
  exporters fail on a visible open end; one facing the ground, buried in the model, a flat sheet's rim or a pinhole passes.
- A closed model can still be see-through: a face wound the wrong way (a bore's end cap, the edge of a band) or a thin
  shell with no inner side (a coat a player looks up into) shows its culled back. Build a revolved part's faces with one
  shared winding and turn the sheet as a whole, never face by face from "away from the axis", which says nothing for a
  flat ring between two radii; when nothing says which side is out, name it. The exporters fail on any part a player can
  see from behind, looking from every direction down to 40 degrees upward and never from under the model's foot. A
  glancing graze narrower than the sight lines, or a back with a surface facing the eye within 2 cm behind it (a small
  solid generated inside out, like a tooth, shows its own far side), is not a hole: leave such parts alone, as turning
  them or lining them changes how they look. The repair lines thin shells, and leaves out any lining that would lie
  flush on another surface.
- Separate parts of one exported model that face the same way (within 10 degrees) stand at least a centimetre apart where
  they overlap: a staff's leather grip 6 mm off its shaft flickers on Quest. Turn a sleeve's facets half a facet from what
  it wraps, let a strap or cap overhang its host by a clear margin, or build the two as one surface. The exporters fail on
  a flush pair a player can see.
- Glass renders both faces (the material's Render Face set to Both): a canopy, tube or jar is seen from inside and from
  behind, and one-sided glass vanishes there just like an open-based chair back.
- **Within one generated mesh, boxes meet, never overlap**: a jamb running up into a head, or two worktop runs crossing
  at a corner, put two faces in one plane and they z-fight (separate building parts that meet do the opposite, below).
  Glass extends a centimetre into its frame, and anything laid flat (rugs, thresholds) sits a few millimetres above the
  floor.
- A mark that only lies on a surface (a printed legend, a stain, a painted line) can instead lie flush and draw on a
  shader with `Offset -1, -1`, which pulls it toward the camera in depth
  ([Offset](https://docs.unity.com/en-us/engine/current/manual/materials-and-shaders/shaders/reference/sl-reference/sl-commands/sl-offset)).
  The bias differs by device, so check it on a Quest from the flicker scan's spots, and name such parts so the scans
  skip them, as hairline renderers are. Structural parts keep their geometric clearance: an offset changes only drawing,
  and the bake and the colliders still see two faces in one plane.
- Two builders that each place a surface from the same layout value (a recess's back wall from the shell script, a
  backdrop from the scene builder, both from the tank's back plane) land in one plane and fight. The later one measures
  the surface the earlier one built (a ray from inside) and keeps a set clearance from it.
- Every world runs the kit's flicker scan (`AltspaceVRKit.SceneChecks.FlickerScan` in the Unity package) from a menu and a test, over its
  standing grid, its seats and the spots players lean in to look (a tank's front), with hairline renderers (strands,
  wires) named so their aliasing isn't reported. A scan that exists in one world only catches nothing in the others.
  It leaves out Baked lights not yet baked, which render live and swap in and out under the per-object light limit
  ([light-a-world](../light-a-world/SKILL.md)).
- A slanted part under a flat one (a picnic table's leaning leg, a brace under a shelf) gets its length from the angle so
  its top corner ends under the flat part: a round length pokes a corner through the top, and where planks have gaps it
  shows as a dark slit in the gap. Keep the foot where it stands and solve for the length.
- Every part of a generated model is a thing a player could name. A lone block added as a stand-in (a cup, a box) reads
  as a stray cube; model the thing or leave it out.
- A layer laid over another surface (ash on a hearth, a rug on rough stone) clears the highest point of what's under it,
  measured by raycasting down onto it, not its nominal height: a few millimetres of difference shows through a thin layer
  as ragged holes that shift with the view.
- Ash and charcoal use a scanned texture (a desaturated crop of scanned ground); procedural ash textures never read as ash.
- Where two building parts meet (a lower roof against a taller gable), stop each inside the other's wall, never flush with
  a visible face; close any gap you can see through with a hidden backing board just behind the visible surface.
- A log course cut for an opening on the floor above still has to reach the ceiling of the room below: where a lower
  ceiling meets a wall, the band between the top log's crest and the ceiling shows whatever is behind it. Fill the cut with
  a piece of the same course, trimmed level just under the opening's threshold.
- Every step and stair, however small (a stair flight, a raised cockpit, a dais), gets a slope collider players walk
  instead: a plane through the step edges from the lower floor to the upper one, with the steps themselves visible but not
  solid. Steps as colliders catch feet on every riser and make climbing them awkward in VR.
- Check a spiral stair by walking its collider, not by looking: step round it in small angle steps (about 4 degrees)
  at mid radius, ray down for the walking surface and up for headroom. The sampled surface should climb at the slope
  the stair's rise per turn gives, with no jump between samples; the riser sizes in
  [place-furniture-and-props](../place-furniture-and-props/SKILL.md) apply to the visible steps, and its headroom to
  every sample. Landing boxes cut as wedges overhang
  the flight below at mid radius and steal its headroom, so the up-ray finds them where a look from outside doesn't.
- Scene report check for walkable mesh colliders: [test-in-play-mode](../test-in-play-mode/SKILL.md).
- A generated structure writes its own collider boxes beside its mesh (centre plus three half-axes in the model's space),
  and the scene's hook-up attaches them under the placed model: rebuilding the model rebuilds its colliders, and a box on
  a moving piece (a gate leaf) moves with it. Boxes only where people would walk through something or stand on it.
- An opening for a door is cut to the door's own size: a wider gap filled with a separate header block shows a different
  strip of whatever lies behind on each side of the door, and the filler stands proud of the wall.
- Occluder Static only on closed solid shell (see [cull-what-cannot-be-seen](../cull-what-cannot-be-seen/SKILL.md)).

## Who owns an object

Regenerating a world from scripts for every nudge makes each small change cost a rebuild and a bake, and one failed
step can empty a whole piece; a hand fix on live generated output is undone by the next run. Both come from an object
with two owners. Give each object one, once:

- **Generate the base structure once.** Anything that follows its edges or shape is generated with it, so it stays
  fitted when the structure changes. The two are handed over together once accepted; only a redesign of the structure
  runs that part's generator again, from its changed input, and hands it over again.
- **Generate what repeats at scale or derives from other geometry**, with hand-placed objects as its exclusions. Each
  such step runs on its own, and only when what it depends on changes, never as part of a whole-world rebuild.
- **Model in Blender** only what needs detail Unity can't make
  ([use-the-blender-pipeline](../use-the-blender-pipeline/SKILL.md)).
- **Place and edit everything else by hand in the scene**, including a handed-over structure: every placement, nudge,
  resize, rotation, colour change or deletion.
- **Hand an area over** once it is accepted: move it out of the generator's root (or unpack it, or drop its entry from
  the generator's list), commit, and from then on edit it in the scene. A one-off fix to something a generator still
  owns either goes into the generator's input or hands the object over; never leave a hand fix on live generated output.
- **Each generator writes only under its own named root**, marks what it creates, deletes only marked objects there, and
  is idempotent: find or create by name, the same input gives the same output and an unchanged diff. Run it only to
  create something new or to re-derive data from changed geometry, never "to be safe".
- **Guard every run against hand edits** with `AltspaceVRKit.Generators.GeneratorLedger`: call
  `if (!GeneratorLedger.Guard(name, root)) return;` before writing and `GeneratorLedger.Record(name, root)` after a
  successful run, with the scene and generated assets saved. Commit `ProjectSettings/AltspaceVRKitGenerators/<name>.json`.
  The ledger fingerprints each object under the root (transform, components, its meshes and materials), so a run stops
  on anything edited, added or deleted by hand since the last one. An agent sets
  `EditorPrefs.SetBool(GeneratorLedger.AgentRunPreference, true)` around its runs, and batch mode needs nothing: the run
  logs `GENERATOR STOPPED` with the changes instead of opening the dialog, which is only for a person's own menu run.
  On that stop, **the agent asks the human in chat**, lists the changes and offers three choices, never answering for
  them or recording a new baseline to get past it: **Undo it** calls `GeneratorLedger.Undo(name, root)` then reruns;
  **Make it part of the generator** calls `GeneratorLedger.Adopt(name, root)` to capture the hand edit, then moves it
  into the generator's table, overrides file or parameters and reruns; **Exclude it** calls
  `GeneratorLedger.Exclude(name, root, path, reason)` for each object to keep (restore a deleted object first).
  Undo and Adopt queue the expected result, including absence: the next Guard clears those objects so find-or-create
  rebuilds them, and Record verifies the output. Reacquire or create the root after Guard if it was cleared too. A choice
  covers the object as it stood when the human answered: one edited again before the rerun stops Guard, so ask again.
  Excluded subtrees move to hidden holders during a run; Record returns the originals, replacing generated copies,
  and checks their fingerprints. After an interrupted run, the next Guard restores them before checking; missing
  parents return as transform containers for the generator to rebuild. Excluding the whole root skips its generator.
  Generators may skip excluded paths with `GeneratorLedger.IsExcluded(name, path)`, children included.
  **Any Record error goes back to the human**, even though
  Record still saves the scene's current fingerprints as the baseline; never report that rerun as successful.
  A creator who doesn't want the stop turns `handEditGuard` off (the kit's `docs/page-package.md`, Switches): the run
  goes on and logs `GENERATOR REBUILDS OVER HAND EDITS` with the list. Save and commit the scene before each run, since
  that commit is then the only copy of the edits, and name the listed objects in the report. Exclusions still hold.
- **A generator that keeps running beside hand work** takes the hand intent as input: exclusion volumes it reads, a
  layout or overrides file it applies again, painted masks. Running it changes only its own subtree.
- **Checks run on the scene as committed**, so they catch a bad hand edit as well as a bad run, and never run a
  generator themselves. A generator whose run takes more than seconds runs as a time-sliced job with batched asset
  writes ([drive-unity-with-mcp](../drive-unity-with-mcp/SKILL.md), Keeping the editor responsive).

## Generated skeleton, props as assets

A generated world splits in two: a skeleton a generator builds, and props that are their own assets.

- **The skeleton is generated, then handed over**: the base structure and everything built into it. Once the creator
  accepts an area, the generator stops owning it (see Who owns an object) and later changes to it are edits in the
  scene; a new area comes from a run that adds only that part.
- **Everything placed inside is its own asset**: furniture, consoles, terminals, racks, lockers, crates. The generator
  builds each design once around its own origin and exports a model per design: the visible mesh, its primitive collider
  boxes (as Generated geometry writes them) and any blink groups, plus a layout file with the design's seats in its own
  space and a suggested starting spot per copy. The rebuild makes a prefab per design and places each suggested spot
  once, keeping a ledger of what it has placed, so a copy moved, duplicated or deleted by hand stays that way; updating
  a design updates every copy where it stands, and the skeleton's generator never touches them. To move a copy, move it
  in the scene: the ledger keeps a placed copy from ever being placed again.
- Checks that span both run on the scene as it stands, props included: seat feet, exits and headroom, light probes and the
  teleport guards. The generator's z-fight scan places each prop at its suggested spot, so a cupboard built flush against a
  wall is still caught.
- A lamp that stands out from a wall or ceiling (a bulkhead lamp, a desk lamp) lists its light in the design's own space;
  how the lamp and its fixture are lit is in [light-a-world](../light-a-world/SKILL.md), Lights.
- A prop's own sounds travel with its design too: [make-sounds](../make-sounds/SKILL.md), Placing sounds.
- Set dressing that an in-world screen reports on (a containment list, a crew manifest) is laid out from the same table
  the screen is drawn from, so a tube the screen calls breached is the broken one and the two can't drift apart.
- A builder that runs along a wall (a counter, a locker bank) takes a start, a run direction and the way it faces; a run
  that turns the other way starts from its far end, so one local layout covers both.
- Liquid that should feel alive: bubbles as thin shells inside the liquid carrying a sparse tiling alpha texture (unlit,
  drawn just before the liquid so the liquid tints them), scrolled upward by BS/Mobile Unlit's Scroll Speed from SDK
  4.0.46 ([Mobile Shaders](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/shaders/overview.md), Scroll and
  Wind), or by a clip on the material's `_BaseMap_ST` on another shader; what
  floats in it as its own part with a slow looping drift (centimetres, a few degrees), each container's loop a different
  length so none move in step. Anything hung from the lid reaches into the lid, so the drift never shows a gap.
- Leafy foliage is made of cards cut out of a leaf sheet (alpha clip, both sides drawn). Dense random cards always end
  up with two lying nearly flat against each other somewhere, so a card that would is re-angled before it is placed, and
  repeated growth (vines up a trellis) climbs in steps of its own per vine, never in step with its neighbours. Whether a
  world's foliage is cards or opaque shapes follows its style and is measured first
  ([optimize-meshes-and-materials](../optimize-meshes-and-materials/SKILL.md), Cheaper shaders).
- A run that stands against a wall (counters, shelves) is declared on its room as a wall feature, from the same table the
  layout places it with, so the wall behind it gets no ribs, trim or kick plate for it to cut through. A hanging fixture
  over a table sits between the ceiling's light panels and hangs on rods that clear them. Anything spanning a ceiling
  (a light panel, a frame rib across it, a pipe) is left out wherever it would cross an opening in it (a ladder's hole),
  with a few centimetres to spare; anything rising into a ceiling (a reactor's collar) keeps the light panels clear too.
  Check a new opening by looking up through it from below, and down through it from above.
- A fixture that hangs from a beam reads its spot from the same list the beam is built from, and a clash is fixed by
  resizing the fixture before moving its support: a moved beam has to clear every arch and wall it now crosses, and the
  build fails on a hanger with no beam over it or a beam that anything else passes through.
- Equipment needs its own finish: painted with the hull's panel texture (its seams and blotches), a console reads as part of
  the wall. A lamp board reads as fitted equipment when it is a framed field of inset dark plates, each with a printed
  legend, mostly lamps standing proud of the plate and now and then a plate of toggles and knobs instead. Printed marks sit
  at least 1.5 mm off what they're printed on, clear of the z-fight scan's tolerance. Nothing is mounted where a monitor
  stands over the board (its bezel's footprint plus a margin), and the rest of the board stays; lamps running under a
  screen read as clipping. The frame fits the blocks it holds, so no empty strip shows inside it.
- In a textured world, every surface bigger than a hand wears a tiling texture family (panel seams, rivets, grime,
  wear), never a flat palette colour: one plain surface beside the textured world reads as an untextured placeholder.
  Palette colours are for small parts (lamps, handles, knobs, legends). A new finish gets its own family and texture;
  family keys stay out of the palette, because the palette is laid out in sorted key order and one added key shifts
  every cell after it, out of step with the palette texture the deck already uses. Every model's palette UVs belong to
  the palette of the run that wrote it, so a run that changes the palette texture has every model in the project copied
  from that same run, not only the designs that changed: a model left from an older run lands its parts on other cells
  and shows them as wrong or glowing colours. A family's material `<prefix>_<family>` with no remap on its model (deck
  or prop) maps to the world material named `<family>.mat`, so a new finish needs only its texture pair and that
  material. Measure which flat keys cover the most prop area (sum face areas per key from the generated designs) before
  choosing what to texture.
- Architectural detail (skirtings, cornices, door casings, panel edges, pipe runs) we recommend drawing from a trim
  sheet: one texture of horizontal strips, each a profile, that long thin faces map onto by their UVs
  ([trim texturing](https://gdcvault.com/play/1022323/The-Ultimate-Trim-Texturing-Techniques)), because one sheet and
  one material then dress every run in the world at any length; alternative: a texture per part, simpler for a world
  with only a few kinds of trim.
- Blinking lamps: the lamps that blink go into a few blink-group meshes per design, each with a Legacy `Animation` looping a
  clip that switches its `MeshRenderer` (`m_Enabled`, constant keys). Each group gets its own rhythm and loop length (a
  status lamp that drops out now and then, a slow pulse, bursts of chatter), seeded per design, so boards never fall into
  step. Culling Always Animate, since a renderer the clip switched off counts as unseen and Based On Renderers freezes it
  dark; keep blink groups out of Contribute GI so their glow doesn't bake. About one lamp in nine blinking looks alive
  without turning the board into a light show.
- A warning strobe (a beacon on a wall) blinks in a group of its own after the ordinary ones, a sharp double flash about
  once a second, every strobe of the design in step; its lens flashes over a dark lens, so it never leaves a hole when off.
  Adding the group past the ordinary three leaves designs that spread lamps over those three by count untouched.
- Every way into a room carries the room's name on the side it is approached from, beside the opening (a projecting blade
  sign above the door plate), including openings between rooms and stair feet; an opening onto no walkable space (a lift
  shaft) gets none, and a lift landing gets its sign inside beside the gate. A deck whose signs would overflow the sign
  atlas gets a sheet of its own with its own material, and its signs live with that deck's hub so they draw anywhere on it.
- A "you are here" deck plan is a wall prop drawn from the generator's own room table, so it can't drift from the rooms:
  the deck's spaces, doorways and shafts, the reader's room lit up and a marker where they stand. It is turned so the way
  its reader faces is up (a plan on a south wall is turned half round), which keeps left and right true on the wall.
  Hang it on a long wall only, above the hand-height trim, with a small lamp of its own over it. Choose each spot by
  casting rays over the plaque's footprint from where its reader stands: every ray must reach the wall at one depth, so no
  rib, plate, sign or prop sits in front.
- A generator that rebuilds an existing Mesh asset with
  [`Mesh.Clear()`](https://docs.unity3d.com/ScriptReference/Mesh.Clear.html) keeps its vertex layout, so the rebuilt
  mesh still carries a UV2 channel of the right length that nothing wrote. A "has lightmap UVs" check then passes
  and the unwrap is skipped; the bake samples random lightmap texels and the mesh shows blade-shaped dark scratches.
  Rebuild with `Clear(false)`, run
  [`Unwrapping.GenerateSecondaryUVSet`](https://docs.unity3d.com/ScriptReference/Unwrapping.GenerateSecondaryUVSet.html)
  on every generated mesh before each bake whatever UV2 it already has, and fail the build if any UV2 falls outside
  0 to 1.
- A mesh made in code gets tangents (`RecalculateTangents`) whenever its material is normal-mapped: without them the
  lighting barely follows the surface, and a dent or bevel reads flat.
- Normals of a small mesh made in code are normalised by dividing by their length, never with
  [`Vector3.normalized`](https://docs.unity3d.com/ScriptReference/Vector3-normalized.html), which returns zero for a
  vector that short, and the cross product of a millimetre-sized triangle is. A zero normal renders black, and bloom
  turns those black faces into a white glare over a hand-sized object.
- Tiny generated parts (a toy's shoe tip, a trim) z-fight where overlapping boxes of different colours share a face
  level or sit within about 0.1 mm: build them to meet face to face, or keep at least 0.2 mm between overlapping faces.
- A printed face (a screen, a plan) is wound with its right as `(-toward_reader) × up`; the other way round it faces the
  wall and is culled, leaving only its frame.

- Check a generated shell's facing in Unity, not only in Blender: Blender shades both sides, so a floor exported facing
  down looks right in its renders while Unity culls it from above and a teleport falls through its collider. Sum each
  floor and ceiling piece's triangle normals (`Cross(b - a, c - a)`) in Unity: floors point up, ceilings down.
- `Mathf.SmoothStep(a, b, t)` interpolates from a to b; it is not shader `smoothstep(edge0, edge1, x)`. Procedural masks
  need their own `t = clamp01((x - e0) / (e1 - e0)); t * t * (3 - 2t)`, or every mask comes out partly on everywhere.
- Writing new pixels into an existing texture file keeps its importer, including per-platform max-size overrides; clear
  the overrides or the new detail is thrown away.
- Check a generated texture as Unity sees it (blit the imported asset and read it back), not only the file you wrote:
  colour space and import size change the numbers.
- Light glowing through a soft material (lights in cotton) is cheaper and surer as per-vertex falloff written by the
  scene builder (one light per vertex colour channel, each normalised to peak at 1 where it nears the surface) than as
  a Cycles bake, which can come out empty with no error.

## SDK docs

The SDK's own pages are the source of truth for component fields, limits and APIs; read the page before relying on an API fact here.

- [reference/performance.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/reference/performance.md)
- [components/rendering.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/rendering.md)
- [shaders/overview.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/shaders/overview.md)
