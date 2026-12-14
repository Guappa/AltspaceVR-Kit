---
name: find-visual-glitches
description: "Use when checking a scene for z-fighting (surfaces that flicker where they overlap), flicker or ground the player can see through, or comparing views against stored visual baselines after a change (an optimization, a rebake, a regenerated area)."
metadata:
  category: "performance"
  sdk-checked: "4.0.44"
  sdk-checked-on: "2026-12-09"
---

# Find visual glitches

Every scan here reads what the scene already holds, one region at a time, and a scan over a whole scene runs as a
time-sliced job ([drive-unity-with-mcp](../drive-unity-with-mcp/SKILL.md), Keeping the editor responsive).

## Z-fighting detection

Two scans, both with temporary mesh colliders on a spare layer, removed in a `finally`:
- **Stacked surfaces**: rays cast back along each sampled triangle's normal find a same-facing surface a few millimetres
  behind (a lens, decal or rug that flickers on Quest's coarser depth buffer).
- **Coplanar overlap in a region**: every triangle's centre and six interior points cast along the normal within 4 mm,
  normals within 10 degrees. Scribed logs always show up (their surfaces cross near-tangent at the overlap) and are harmless;
  look at pairs of different kinds of object, especially where one object's end face sits in another's surface plane (a
  roof running a few centimetres past a wall into the room below flickers as a sliver beside the ridge beam).

## See-through ground

A reported hole in the ground is found by looking from where players stand, not by walking mesh edges: open edges on a
terrain are mostly its rim, cut-outs under structures and steep banks, and edge probes misread every bank. Give every
visible renderer a temporary mesh collider, set `Physics.queriesHitBackfaces = true` (restored in the `finally`), and
from a 2 m grid of standing spots at 1.6 m cast downward rays every 5 degrees round and 4 to 40 degrees down. A ray
whose first hit has `Vector3.Dot(hit.normal, direction) > 0` sees the back of that face, which the renderer culls; a
downward ray hitting nothing sees the void. On a ground mesh either is a hole; on grass and flower cards it is expected.
A single ray through an edge two meshes share is a numerical graze, not a gap. A clean scan with a player's report
standing usually means the head entered a steep bank while standing at its foot.

## Visual baselines

A change meant to look the same (an optimization, a merge, a rebake, an SDK update) is proven with renders, not by eye:

- Keep a set of fixed viewpoints at eye height (1.6 m standing, 1.1 m seated) in every room and at every lookout, placed
  by code from a height measured off the ground, not a rounded copy of it: a few centimetres off reads as a change
  everywhere.
- Render them with the real lighting before and after, and store the accepted set as the baseline (outside `Assets`,
  git-ignored with the other captures) so the next change compares against it, not against memory.
- Compare per pixel with a tolerance measured first: render the baseline twice and take the largest difference as noise,
  since views with flames, snow or sway move by themselves. A view past the tolerance is shown to the creator side by
  side with its difference image, and a new baseline is stored only once they accept it.
