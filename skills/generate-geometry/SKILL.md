---
name: generate-geometry
description: "Use when building a world's shell, rooms, stairs or terrain from code, or setting up stair and step colliders players walk (players trip on the stairs or bump their heads on a spiral stair): generated meshes, lightmap UVs on a rebuilt mesh (blade-shaped scratches across it), welded built-in forms, a generated skeleton with props as assets, texture families and trim sheets, and depth offset for printed marks. Also when a generator overwrote a change, undid an edit, or needs to stop replacing hand edits."
metadata:
  category: "world"
  sdk-checked: "4.0.50"
  sdk-checked-on: "2026-12-25"
---

# Generate geometry

## Files beside this one

Before you plan or build, open each file whose line matches the task.

- [stairs.md](stairs.md): open it when players walk on something generated: stairs, steps, ramps, a spiral stair, and the colliders of a generated structure.
- [mesh-code.md](mesh-code.md): open it when writing or checking the code itself: crossings, facing, normals, tangents, rebuilt lightmap UVs, winding and textures written from a script.
- [generated-props.md](generated-props.md): open it when furnishing a generated world: which parts are assets, trim sheets and texture families, blinking lamps, signs and deck plans, liquid, foliage and wall runs.

## Generated geometry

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
  point (not a tiny open ring), since back faces are culled and an open end shows the inside or straight through. An
  open end that faces the ground or is buried in the model, a flat sheet's rim and a pinhole are fine.
- A closed model can still be see-through: a face wound the wrong way (a bore's end cap, the edge of a band) or a thin
  shell with no inner side (a coat a player looks up into) shows its culled back. Build a revolved part's faces with one
  shared winding and turn the sheet as a whole, never face by face from "away from the axis", which says nothing for a
  flat ring between two radii; when nothing says which side is out, name it. Check for any part a player can
  see from behind, looking from every direction down to 40 degrees upward and never from under the model's foot. A
  glancing graze narrower than the sight lines, or a back with a surface facing the eye within 2 cm behind it (a small
  solid generated inside out, like a tooth, shows its own far side), is not a hole: leave such parts alone, as turning
  them or lining them changes how they look. Line a thin shell with an inner side, except where the
  lining would lie flush on another surface.
- Separate parts of one exported model that face the same way (within 10 degrees) stand at least a centimetre apart where
  they overlap: a staff's leather grip 6 mm off its shaft flickers on Quest. A smaller gap is only for what is seen from arm's
  length alone, and only once the flicker scan (below) is clean from the farthest spot it shows. Turn a sleeve's facets half a facet from what
  it wraps, let a strap or cap overhang its host by a clear margin, or build the two as one surface.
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

## SDK docs

The SDK's own pages are the source of truth for component fields, limits and APIs; read the page before relying on an API fact here.

- [reference/performance.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/reference/performance.md)
- [components/rendering.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/rendering.md)
- [shaders/overview.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/shaders/overview.md)
