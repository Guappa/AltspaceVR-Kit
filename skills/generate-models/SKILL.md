---
name: generate-models
description: "Use when generating 3D models from a text prompt or a picture (Tripo and similar) and preparing them for a world."
metadata:
  category: "models"
  sdk-checked: "4.0.44"
  sdk-checked-on: "2026-12-09"
---

# Generate models

## Generated models

- Check every generated file against its reference image before converting: exports come back misnamed, and two files
  can hold the same model under different names (same triangle count and size, identical texture).
- A held prop that sits right before the eyes (a player's weapon) can keep its own painted texture instead of the
  palette: cut it with a collapse decimate, which keeps its UVs, and give it its own material. The palette has no free
  keys, and one flat colour per face loses carved and painted detail at any budget a held prop can afford. A PBR model
  (Tripo's metal, roughness and normal maps) takes URP Lit with its maps as made (Unity's metallic map is R = glTF B,
  A = 1 - glTF G) and a reflection to show (see [light-a-world](../light-a-world/SKILL.md)); scaling metal down or capping gloss to
  hide a wrong look only hides the bugs below. Tripo does mark wood and leather as polished metal, though: keep its
  metal and gloss only where the paint is brass, grey iron or glass, and leave the rest non-metal and matte.
- Draw an opaque generated model single-sided. Tripo marks every material double-sided; copy that only to a
  transparent surface (an ice blade), since a closed model drawn double-sided in URP shades its inner faces: white and
  glossy, whatever the maps and the light.
- A generated source can come inside-out, winding and normals both inward, most often after another tool edited it (a
  slimming script). Blender shades either side of a face, so its renders look right; Unity culls by winding and shows
  the far walls through the near ones, so parts go see-through. Check the signed volume after import (the sum of
  v0 . (v1 x v2) over the triangles, positive when outward) and flip the whole mesh when it's negative.
- When a converted model looks wrong in Unity, find which stage is at fault before touching the light: render the
  exported mesh in Blender with the source's own material (the export), then in Unity a fresh Lit material with the
  same maps beside the generated one under the reference's lighting (the material), and only then the scene's light.
- Parts added to such a prop (a crossbow's string and bolt) take UVs on a patch of the prop's own texture (the stock's
  grain, the limb's steel, the grip's wrap), so they share its material and its colours rather than standing out.
- Read a surface's height with a ray, not from its vertices: a cut model's flat top (a rail) has vertices only at its
  edges, none on the centre line.
- Generated models (Tripo and similar) come out 1 unit tall; the conversion scales them to their height, so nothing
  needs setting at generation. The texture is only a colour source: the conversion reads each face's colour from a
  textured copy by nearest point, so the shape can be rebuilt freely before cutting.
- Thin props (blades, cords wrapped round a shaft) stall the triangle cut: welding split vertices merges a blade's two
  faces into one, and wrapped shells overlap, so collapsing stops thousands of triangles over budget. Rebuild such a
  prop as one closed surface with a voxel remesh (a few millimetres) first, then cut.
- A model's lowest height band must reach down without limit: a prop centred on its grip has half its faces below zero.
- Two lofted pieces that meet at a ring share the same list of points, never two rings built alike: a jittered ring
  and a clean one at the same height miss by the jitter, and the sky shows through. A flared underside (a corbel, a
  collar) starts from the mortar core inside the shaft, not at its face, so a joint between the top blocks shows that
  stone; otherwise it opens onto the hollow top, whose faces all point away and draw nothing. Check by rendering from
  below against a magenta background.
- Map a texture's colours to palette keys from its own clusters, and look again where a generated texture paints
  something the reference doesn't have (a strap across a pauldron, rust in a band): sample that region's colours
  first; if they really are the wrong colour, repaint the faces in a box from one key to another instead of bending the
  anchors for the whole model.
- A part's edge faces (a lapel's cut edge, an apron's top rim, a collar's inside against the neck) sit on the texture's
  seam and often take the neighbouring part's colour. Front and low views hide them, so check colours from where players
  actually look, in the pose they see (over a counter at a leaning shopkeeper means from above). Repaint edge faces by
  direction ("facing", or "inward" towards an axis), since a box wide enough to hold them also holds the part beside.
- When a handful of faces still resist the rules after a round or two, paint them by hand instead of adding more boxes:
  recolour them in the built blend (Edit Mode, face select, a material slot, Assign), save, and
  record the painted faces beside the model's settings, so the world's build script reapplies them on every rebuild.
- Give skin "even": its faces otherwise keep the shade of whatever texture lay under them, so skin painted over a
  white shirt comes out pale.

- Choose colours per part, not per point: split the generated model into labelled parts (Tripo's segmentation, steered
  by the concept image) and let each part pick only among its own palette keys, the texture deciding just the shade.
  Picking by nearest texel lets one colour leak into its neighbour (buckle brass into the belt, skin onto a hat brim);
  repaint boxes are the fallback for a part the split misses.
- Judge colour by numbers first. Write each region's expectation down before looking (hat at least 95 % bark, the
  trousers bark from behind too, no skin above the chin), measure it from flat unlit renders with one colour per key
  from six fixed views, and fail the build on a miss. A look comes after the numbers pass.
- A vision review of a model is blind, pairwise and advisory: a fresh agent that never saw the build gets the concept
  beside the render, region by region, answers yes or no per part and names the region of every defect. It never gates
  a build; the best vision judges still miss what a person catches, and six plain views serve as well as more views or
  depth passes.
- Every rebuild is compared against the model's last accepted record (the source file's hash, triangle count, area per
  palette key per body region, which pieces exist, each part's signed volume). A change outside the region a fix
  names fails, and a source hash that doesn't match the config stops the build, so a fix can't land on the wrong model.
- Check the signed volume per connected part as well as for the whole mesh: one inside-out tooth hides in the total.
- Don't gate a character on printability checks (watertight, consistent winding): open shells and parts passing
  through each other are normal in a character and fail every model. Test what a player can see instead (open ends,
  see-through faces).
- Read a model tool's licence before building on it: some exclude whole regions (Tencent's Hunyuan 3D licence excludes the EU, the UK and South Korea).
