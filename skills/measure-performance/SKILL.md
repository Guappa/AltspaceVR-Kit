---
name: measure-performance
description: "Use before and after adding content, to see what limits a frame and measure its cost in the editor. Asked as: the world stutters or drops frames on Quest, what makes the frame rate drop."
metadata:
  category: "performance"
  sdk-checked: "4.0.44"
  sdk-checked-on: "2026-12-10"
---

# Measure performance

Target: the headset's own frame rate on every headset, Quest 2 included (the SDK's [performance](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/reference/performance.md) page and
[Meta's guidance](https://developers.meta.com/horizon/documentation/unity/unity-perf/) give each device's), without
lowering what faster devices show. A missed frame shows the last one again (a stale frame), and an app that keeps
missing settles at half rate
([missed frames](https://developers.meta.com/horizon/documentation/unity/os-missed-frames/)), so a world is judged by
App GPU time and stale frames on the headset, never by FPS. Optimise without visible loss: compare before and
after screenshots from the same viewpoints for every change, up close for anything a seated player looks at.

## What limits a frame

- **Draw calls first, as a starting guess** until the headset says otherwise (below). Meta's per-frame ranges for a busy app (avatars and networking count as busy): Quest 2 about 80-200,
  Quest 3 about 200-300; medium 200-300 / 400-600. A static baked interior with hundreds of small props blows past that
  long before it runs out of triangles. Per-object cost is CPU: culling, light lists, state setup.
- **Then fill rate**: per-pixel shader cost (URP Lit's PBR maths and reflection-probe lookups), transparent overdraw (glass,
  frost decals, particles, all twice in VR), and anything that turns off Adreno's early depth rejection: alpha clip,
  alpha blending, alpha to coverage, a shader writing depth. Opaque geometry is the cheap default; a solid faceted canopy
  beats leaf cards.
- **Draw calls aren't equal.** Meta measured a draw that switches shader at about 175 % more than one that doesn't, and a
  material switch at about 64 %; a texture or colour change costs little. One shader and as few materials as possible.
- **Triangles usually last.** [Meta's guidance](https://developers.meta.com/horizon/documentation/unity/unity-perf/) and the
  SDK's [performance](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/reference/performance.md) page give the per-device triangle budgets. Those figures include every avatar in the room, so a world aims well under them (VRChat's Quest guidance
  is about 250k for the world). Tiny (under 4 px) and long thin triangles cost more on the tiled GPU; near-equilateral
  triangles are cheapest.
- To know which, the user runs OVR Metrics Tool in the headset: App GPU time over budget means GPU-bound (GPU % reads low at half rate, since the GPU idles between frames; trust App GPU time, and Stale frames show the misses),
  otherwise CPU (usually draw calls). Its CPU and GPU levels say the same (CPU level 4 with GPU level 2 is CPU-bound).
  Measure after the headset has warmed up: thermal throttling lowers the clock ceilings over a session.
- To find what costs on the device, give the page a QA hook that switches one group of objects off at a time (a room's
  props, the far scenery, the particles) and run it in the app while OVR Metrics Tool shows App GPU time and stale
  frames: the group whose absence brings them under budget is the one to work on. Hooks and running a world in the app:
  [test-in-the-app](../test-in-the-app/SKILL.md).
- For a record of a pass, start OVR Metrics Tool over ADB with its CSV recording on, play the pass, and pull the
  captured sessions from the headset
  ([OVR Metrics Tool](https://developers.meta.com/horizon/documentation/unity/ts-ovrmetricstool/)). A pass fails on
  stale frames in the busy moments, not on an average frame rate.
- The host controls MSAA, foveation, render scale, multiview, SRP Batcher and quality settings; content controls the rest, and the project's URP assets still decide which shader variants ship (a feature stripped there is gone in the app).

## Page costs seen in worlds

The page's share of a Quest frame is its messages to Unity
([performance](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/reference/performance.md), Scripts). Worlds that
missed frames or loaded slowly did one of these; each has a fix that costs nothing on screen:

- **Don't drive motion from the page on a timer** (a ride stepped by `MovePosition` every few milliseconds, lamps
  bobbed, a label turned to face each player). Unity carries it: a velocity per straight leg, an Animator or Timeline
  started at the shared moment, a Spline Clock Rider, the SDK's Billboard. The rule and its one exception:
  [write-the-page-script](../write-the-page-script/SKILL.md); rides: [make-doors-and-lifts](../make-doors-and-lifts/SKILL.md).
- **Don't look objects up one `Find` at a time at boot.** Each is a round trip that waits on Unity's frames, so a boot
  that finds over a thousand pooled variants keeps boards and music waiting. Read the object table the SDK hands the
  page at load (the kit's `findObjects`, and `objectsUnder` for a holder's family) and ask Unity only for a name missing
  there.
- **Don't build geometry from the page** (beams, boards and labels made of page-made primitives). A page-made renderer
  misses static batching, lightmaps, culling and texture compression; build it into the scene and let the page show,
  place and recolour it from a pool.
- **Don't poll keys on intervals** (a timer per key reading space state, a hundred keys watched that way). One
  `space-state` handler hears every change once as it happens; the kit's store is that handler.
- **Don't leave a browser running where nobody watches it:** [add-fire-v-player](../add-fire-v-player/SKILL.md).

## Measuring in the editor

A measurement that sweeps every room is too long for one editor call: split it the way
[drive-unity-with-mcp](../drive-unity-with-mcp/SKILL.md), Keeping the editor responsive, says.

- **Draw calls in Play mode**: `UnityStats.drawCalls`, `setPassCalls`, `triangles` and `shadowCasters` after the frame
  drawn at a viewpoint (move the player's rig root, the top parent of `Camera.main`, and its head, queue a player-loop
  update, then read). Measure where
  players stand and a staged worst case (every build spot filled, a late wave's enemies in view). Static batching doesn't cut draw
  calls: each visible batched renderer is still its own draw, and only the SRP Batcher's set-pass count stays low.

- **What a camera draws**, with or without occlusion culling: toggle every MeshRenderer off and on (`Renderer.isVisible` only
  resets between editor frames, so this clears it), `Camera.Render()` into a RenderTexture, then count renderers with
  `isVisible` and sum their triangles. Repeat from fixed viewpoints in every room. `UnityStats` and profiler counters stay
  frozen outside Play mode.
- **Why draws don't batch**: Unity's Frame Debugger steps through a frame's draws and names why each didn't join the one
  before (a different shader variant, a different material property block), and URP's Rendering Debugger shows overdraw,
  where transparent layers stack
  ([Rendering Debugger](https://docs.unity.com/en-us/engine/6000.0/manual/analysis/graphics-performance-profiling/in-urp/understand-performance/rendering-debugger)).
  Both run on the PC renderer, so they find causes; the headset gives the cost.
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
