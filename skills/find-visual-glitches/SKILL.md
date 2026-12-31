---
name: find-visual-glitches
description: "Use when checking a scene for z-fighting (surfaces that flicker where they overlap), ground the player can see through or near-black vertex colours that turn white with Unlit/TextureVertexColor. Also when comparing views against stored visual baselines after a change (an optimization, a rebake, a regenerated area)."
metadata:
  category: "performance"
  sdk-checked: "4.0.50"
  sdk-checked-on: "2026-12-28"
---

# Find visual glitches

Every scan here reads what the scene already holds, one region at a time, and a scan over a whole scene runs as a
time-sliced job ([drive-unity-with-mcp](../drive-unity-with-mcp/SKILL.md), Keeping the editor responsive).

## Z-fighting detection

Start with the kit's `FlickerScan` (Unity package, `AltspaceVRKit.SceneChecks`), which looks from the spots players stand and sit
([generate-geometry](../generate-geometry/SKILL.md) says how a world sets it up). To find which faces cause a spot it reports, or to
search a region it can't see into, write two ray scans, both with temporary mesh colliders on a spare layer, removed in a `finally`:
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

## Dark vertex colours turn white

- Check the imported mesh really has a colour stream and inspect the material and shader pass drawing the face
  on the affected device ([SDK shaders](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/shaders/overview.md)).
  For `Unlit/TextureVertexColor` only, compare the installed shader with this [fragment check][vertex-fallback].
  It can mistake an authored near-black colour for a missing one. White then replaces the vertex tint,
  not the texture or material colour.
- Test two flat, uniformly coloured faces on a separate mesh with the same material. For example, RGB bytes
  `(8, 8, 8)` and `(20, 20, 20)` divided by 255 give squared lengths about 0.003 and 0.018. Only the darker
  grey falls below the [example's threshold][vertex-fallback] and would lose its tint. Check the installed
  comparison with `dot(rgb, rgb)` for the **interpolated** RGB the fragment actually gets, not the file bytes or alpha.
  If the pass or values differ, the cause is still open. Don't recolour the world or edit the shader to diagnose it.
- Once that is the cause, move the material to [`BS/Mobile/Unlit`](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/shaders/unlit.md)
  with **Vertex Color** on: it multiplies the vertex colour in without that check. It also skips the old shader's
  conversion of texture and vertex colours, so compare the two side by side and expect to adjust the other colours. If the
  material has to stay, raise every channel of the darkest colours to just above the threshold in a copy of the mesh (16
  of 255 clears the example's, blends between two dark colours included). *Needs an app test:* both follow from the shaders' code.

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

## SDK docs

The SDK's own pages are the source of truth for component fields, limits and APIs; read the page before relying on an API fact here.

- [shaders/overview.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/shaders/overview.md)
- [shaders/unlit.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/shaders/unlit.md)
- Source example: [Unlit/TextureVertexColor fallback][vertex-fallback]

[vertex-fallback]: https://github.com/SideQuestVR/CreatorSDK/blob/dbde0716a4f0ce7a499a189c1c8d2e50abab6d23/Runtime/Shaders/UnlitTextureVertexColor.shader#L89-L101
