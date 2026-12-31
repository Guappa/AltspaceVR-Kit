# Checking and writing meshes and textures from code

## Checks on a generated mesh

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
- Check a generated shell's facing in Unity, not only in Blender: Blender shades both sides, so a floor exported facing
  down looks right in its renders while Unity culls it from above and a teleport falls through its collider. Sum each
  floor and ceiling piece's triangle normals (`Cross(b - a, c - a)`) in Unity: floors point up, ceilings down.

## Meshes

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
  level or sit within about 0.1 mm: build them to meet face to face, never overlapping.
- A printed face (a screen, a plan) is wound with its right as `(-toward_reader) × up`; the other way round it faces the
  wall and is culled, leaving only its frame.
- Light glowing through a soft material (lights in cotton) is cheaper and surer as per-vertex falloff written by the
  scene builder (one light per vertex colour channel, each normalised to peak at 1 where it nears the surface) than as
  a Cycles bake, which can come out empty with no error.

## Shader maths and texture files

- `Mathf.SmoothStep(a, b, t)` interpolates from a to b; it is not shader `smoothstep(edge0, edge1, x)`. Procedural masks
  need their own `t = clamp01((x - e0) / (e1 - e0)); t * t * (3 - 2t)`, or every mask comes out partly on everywhere.
- Writing new pixels into an existing texture file keeps its importer, including per-platform max-size overrides; clear
  the overrides or the new detail is thrown away.
- Check a generated texture as Unity sees it (blit the imported asset and read it back), not only the file you wrote:
  colour space and import size change the numbers.
