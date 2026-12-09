---
name: use-the-blender-pipeline
description: "Use when modelling in Blender for a world: running Blender from scripts, modelling to the kit's rules (real-world forms, welded built-ins, triangle budgets), checking a model and exporting FBX to Unity."
metadata:
  sdk-checked: "4.0.38"
  sdk-checked-on: "2026-12-08"
---

# Use the Blender pipeline

## Running Blender

Blender is only for detailed props and models: curved, sculpted or many-part forms Unity can't make. Rooms, placing,
moving and resizing, and simple shapes (a box, a plank, a panel) happen in Unity
([generate-geometry](../generate-geometry/SKILL.md), Who owns an object).

Install Blender (setup and the optional Blender MCP server: [set-up-creation-services](../set-up-creation-services/SKILL.md))
and build every model with a script, never by hand: `blender -b --factory-startup --python <script.py> -- <args>`, the
script reading its own arguments after `--`. The script is the model's source; rerunning it rebuilds the model exactly,
so a fix goes into the script, never into the saved `.blend`. Also used for decimation (see
[optimize-meshes-and-materials](../optimize-meshes-and-materials/SKILL.md)).

## Modelling to the kit's rules

- Model what a real object would be: real parts, real edges and joins. Soft and rounded only where the real thing is
  (foam, fabric); a moulded blob where a built object belongs reads fake.
- A built-in element (a bench along a wall, a shelf, a counter) is one continuous form welded into the wall and ceiling,
  never stacked or butted pieces, and never a soft rounded edge meeting a crisp line. Only real seams (piping,
  stitching) show.
- Budget before building: a world has about 1M triangles in all on Quest (see [start-a-world](../start-a-world/SKILL.md)),
  so each prop gets a triangle budget by how close and how often players see it, and its script reports the count.
- Check before calling a model done: render it beside a 1.8 m figure from the angles players see it, compare it with its
  reference side by side (concept, front, back), and list every mismatch.

## Exporting to Unity

- A model re-exported from Blender keeps what Unity adds only on a Prefab Variant of the imported model: add components
  there, keep Blender object names and hierarchy stable (a rename or a new parent deletes and re-adds the object, dropping
  what Unity added), and map materials by name rather than by slot
  ([FBX Exporter prefabs](https://docs.unity3d.com/Packages/com.unity.formats.fbx@5.0/manual/prefabs.html)).
- A rigged character with a near and a far mesh exports as one FBX: one armature, meshes named `<name>_LOD0` and
  `<name>_LOD1` skinned to it, IK and pole bones kept out with `use_armature_deform_only` (the clips bake onto the
  deforming bones). Unity builds the LOD group from those names; set its switch heights, two-bone skinning, no
  off-screen updates and renderer-based animation culling in the model importer's `OnPostprocessModel`, so every
  reimport keeps them. A socket bone (a weapon's grip) exports only if it deforms: mark it deforming after the heat
  weights are made, so it carries no vertices.
- Key every pose-bone rotation in one mode (quaternion) and leave the bones in that mode when exporting. The FBX exporter
  evaluates each action in the bone's current rotation mode and drops the other mode's curves without a warning, so a
  bone keyed as quaternions but left in Euler exports frozen. After an export, sample a clip on the imported rig in Unity
  (`AnimationClip.SampleAnimation`, compare a bone at a few times) rather than trusting that the clip plays.
- `Quaternion.make_compatible(previous)` multiplies by the previous key without normalising it, so keying a product of a
  bone's own `rotation_quaternion` frame after frame compounds float error until the pose turns NaN. Normalise anything
  built from a bone's current rotation before keying it.
- Hand-landmark trackers (MediaPipe) read a closed fist far too loose, because the knuckles hide the curled fingers. Use
  them for open hands; match a fist's bends by eye from renders beside the photo, and let collision checks hold it.
- A model's pivot (a door's hinge, a piece placed by its own anchor) goes into the vertices: Unity drops the transform of
  a single-object FBX's root node, so an offset object exports correctly and imports with the offset gone. (Preserve Hierarchy in the model importer keeps the root as its own node, but a pivot in the vertices needs no importer setting and survives every reimport.) And a file
  saved straight after a script builds it holds stale world matrices; call `view_layer.update()` before reading one.
- Check where an exported piece lands in Unity (its renderer's bounds against the expected span) before judging it by
  eye: a piece mirrored or doubled across its pivot can hide inside a neighbour and look merely missing.
- In a redirected log a script's exit message lands near the top, not the end: stdout is buffered and stderr is not.
  When a run exits 1 and the tail looks clean, grep the whole log for the script's name.
