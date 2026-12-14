---
name: use-the-blender-pipeline
description: "Use when modelling in Blender for a world: running Blender from scripts, modelling to the kit's rules (real-world forms, welded built-ins, triangle budgets), checking a model, weighted normals on hard surfaces, and exporting FBX to Unity at the right scale. Asked as: model a detailed prop in Blender, the FBX comes in at the wrong scale."
metadata:
  category: "models"
  sdk-checked: "4.0.44"
  sdk-checked-on: "2026-12-09"
---

# Use the Blender pipeline

## Running Blender

Blender is only for models that need detail Unity can't make. Placing, moving, resizing and simple shapes happen in
Unity ([generate-geometry](../generate-geometry/SKILL.md), Who owns an object).

Install Blender (setup and the optional Blender MCP server: [set-up-creation-services](../set-up-creation-services/SKILL.md))
and build every model with a script, never by hand: `blender -b --factory-startup --python <script.py> -- <args>`, the
script reading its own arguments after `--`. The script is the model's source; rerunning it rebuilds the model exactly,
so a fix goes into the script, never into the saved `.blend`. The Blender MCP server is for inspecting a model, or for
guided modelling with the creator watching; what comes of a guided session goes into the model's script before the
model counts as built. Also used for decimation (see
[optimize-meshes-and-materials](../optimize-meshes-and-materials/SKILL.md)).

## Modelling to the kit's rules

- Model what a real object would be: real parts, real edges and joins. Soft and rounded only where the real thing is
  (foam, fabric); a moulded blob where a built object belongs reads fake.
- Built-in elements are welded into the room and installed furniture keeps its construction, as the kit's rules for
  every world define them (`.agents/altspacevr-kit/RULES.md` in a world).
- Budget before building: the world's triangle budget is in [measure-performance](../measure-performance/SKILL.md), so
  each prop gets a share by how close and how often players see it, and its script reports the count.
- Check before calling a model done: render it beside a 1.8 m figure from the angles players see it, compare it with its
  reference side by side (concept, front, back), and list every mismatch.
- A low-poly hard surface (a crate, a console, a stone block) gets a narrow chamfer on each hard edge and Blender's
  Weighted Normal modifier set to Face Area, so the big faces shade flat and the chamfer takes the turn
  ([Weighted Normal](https://docs.blender.org/manual/en/latest/modeling/modifiers/normals/weighted_normal.html)); export
  the custom normals with the FBX and have Unity import them rather than calculate its own. It costs a few triangles per
  edge and no normal map.

## Exporting to Unity

- Scale: the scene in metric units at Unit Scale 1, the FBX export's Apply Scalings set to FBX Units Scale
  ([FBX export](https://docs.blender.org/manual/en/latest/addons/import_export/scene_fbx.html)), and the Unity model
  importer's Scale Factor at 1 with Convert Units on
  ([model import settings](https://docs.unity3d.com/Manual/FBXImporter-Model.html)). A model then lands at its real size
  with a scale of one on its root, which collider sizes and placement checks read.
- A model re-exported from Blender keeps what Unity adds only on a Prefab Variant of the imported model: add components
  there, keep Blender object names and hierarchy stable (a rename or a new parent deletes and re-adds the object, dropping
  what Unity added), and map materials by name rather than by slot
  ([FBX Exporter prefabs](https://docs.unity3d.com/Packages/com.unity.formats.fbx@5.0/manual/prefabs.html)).
- A rigged character with a near and a far mesh exports as one FBX: one armature, meshes named `<name>_LOD0` and
  `<name>_LOD1` skinned to it, IK and pole bones kept out with `use_armature_deform_only` (the clips bake onto the
  deforming bones). Unity builds the LOD group from those names; set its switch heights, skin quality
  ([build-characters](../build-characters/SKILL.md), Skinning and animation cost), no off-screen updates and
  renderer-based animation culling in the model importer's `OnPostprocessModel`, so every reimport keeps them. A socket
  bone (a weapon's grip) exports only if it deforms: mark it deforming after the heat weights are made, so it carries no
  vertices.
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
- Export axes: a static mesh exports with `bake_space_transform`, so the mesh itself stands Y-up and needs no rotation
  on its object. A rigged or animated model keeps its object rotation (Blender marks Apply Transform unreliable with
  armatures and animation) and uses the Unity importer's Bake Axis Conversion. Any part exported without either comes
  in turned 270 degrees about X (Z-up to Y-up): a collider or trigger box built from world corners and parented to it
  takes a world rotation (`SetPositionAndRotation(center, Quaternion.identity)`), or its height and depth swap (a lift
  car's floor lands metres off to the side and riders fall down the shaft). Check a moving floor with downward
  raycasts at each stop before shipping.
- Check where an exported piece lands in Unity (its renderer's bounds against the expected span) before judging it by
  eye: a piece mirrored or doubled across its pivot can hide inside a neighbour and look merely missing.
- In a redirected log a script's exit message lands near the top, not the end: stdout is buffered and stderr is not.
  When a run exits 1 and the tail looks clean, grep the whole log for the script's name.
