---
name: measure-performance
description: "Use before and after adding content, to see what limits a frame and measure its cost in the editor."
metadata:
  category: "performance"
  sdk-checked: "4.0.44"
  sdk-checked-on: "2026-12-09"
---

# Measure performance

Target: the headset's own frame rate on every headset, Quest 2 included (the SDK's [performance](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/reference/performance.md) page and
[Meta's guidance](https://developers.meta.com/horizon/documentation/unity/unity-perf/) give each device's), without
lowering what faster devices show. Quest drops to half rate when a frame misses,
so a world just over budget reads as half speed in the Builder's figures. Optimise without visible loss: compare before and
after screenshots from the same viewpoints for every change, up close for anything a seated player looks at.

## What limits a frame

- **Draw calls first.** Meta's per-frame ranges for a busy app (avatars and networking count as busy): Quest 2 about 80-200,
  Quest 3 about 200-300; medium 200-300 / 400-600. A static baked interior with hundreds of small props blows past that
  long before it runs out of triangles. Per-object cost is CPU: culling, light lists, state setup.
- **Then fill rate**: per-pixel shader cost (URP Lit's PBR maths and reflection-probe lookups), transparent overdraw (glass,
  frost decals, particles, all twice in VR), and anything that turns off Adreno's early depth rejection: alpha clip,
  alpha blending, alpha to coverage, a shader writing depth. Opaque geometry is the cheap default; a solid faceted canopy
  beats leaf cards.
- **Draw calls aren't equal.** Meta measured a draw that switches shader at about 175 % more than one that doesn't, and a
  material switch at about 64 %; a texture or colour change costs little. One shader and as few materials as possible.
- **Triangles last.** [Meta's guidance](https://developers.meta.com/horizon/documentation/unity/unity-perf/) and the
  SDK's [performance](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/reference/performance.md) page give the per-device triangle budgets. Those figures include every avatar in the room, so a world aims well under them (VRChat's Quest guidance
  is about 250k for the world). Tiny (under 4 px) and long thin triangles cost more on the tiled GPU; near-equilateral
  triangles are cheapest.
- To know which, the user runs OVR Metrics Tool in the headset: App GPU time over budget means GPU-bound (GPU % reads low at half rate, since the GPU idles between frames; trust App GPU time, and Stale frames show the misses),
  otherwise CPU (usually draw calls). Its CPU and GPU levels say the same (CPU level 4 with GPU level 2 is CPU-bound).
  Measure after the headset has warmed up: thermal throttling lowers the clock ceilings over a session.
- The host controls MSAA, foveation, render scale, multiview, SRP Batcher and quality settings; content controls the rest, and the project's URP assets still decide which shader variants ship (a feature stripped there is gone in the app).

## Measuring in the editor

- **Draw calls in Play mode**: `UnityStats.drawCalls`, `setPassCalls`, `triangles` and `shadowCasters` after the frame
  drawn at a viewpoint (move the player's rig root, the top parent of `Camera.main`, and its head, queue a player-loop
  update, then read). Measure where
  players stand and a staged worst case (every pad built, a late wave's enemies in view). Static batching doesn't cut draw
  calls: each visible batched renderer is still its own draw, and only the SRP Batcher's set-pass count stays low.

- **What a camera draws**, with or without occlusion culling: toggle every MeshRenderer off and on (`Renderer.isVisible` only
  resets between editor frames, so this clears it), `Camera.Render()` into a RenderTexture, then count renderers with
  `isVisible` and sum their triangles. Repeat from fixed viewpoints in every room. `UnityStats` and profiler counters stay
  frozen outside Play mode.
- **Triangle audit**: sum triangles per hierarchy area and per source mesh (instances times triangles) to find heavy props.
  The Builder's scene size (the SDK's `SceneQuickStats`) sums every mesh in every model file and mesh asset the scene
  depends on, used or not: a prop placed many times costs its triangles once, every distinct variant (a numbered
  sign each) costs its own, and a mesh a model file carries that nothing draws still counts. Budget against that
  number (call `SceneQuickStats.Compute` with the scene path), not a count of what renderers draw.
- **Stacked copies share one mesh**: layers that are one shape at different heights or strengths (mist sheets, water
  levels, glow shells) are one mesh asset placed several times, the height on the transform and the strength on a
  material property; three copies of a 3,919-triangle mist sheet cost the Builder's count 7,838 for nothing on screen.
- **Lettering**: a number or word on a model is one flat face per glyph at the lowest curve resolution, a centimetre
  proud of its plaque (the export check refuses faces closer than 8 mm, which flicker on Quest); an extruded or
  boolean-carved glyph costs several times the triangles for depth nobody sees past arm's length.
- **What the outside contributes**: temporary mesh colliders on every opaque renderer (removed in a `finally`), rays from a
  grid of standing and seated eye points in every room to sample points on each exterior renderer; glass lets rays through.

## SDK docs

The SDK's own pages are the source of truth for component fields, limits and APIs; read the page before relying on an API fact here.

- [reference/performance.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/reference/performance.md)
