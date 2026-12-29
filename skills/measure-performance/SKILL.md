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

- **Draw calls first, as a starting guess** until the headset says otherwise (below). Meta's per-frame ranges for a busy
  app (avatars and networking count as busy): Quest 2 about 80-200, Quest 3 about 200-300; medium 200-300 / 400-600
  ([Meta's Unity performance guidance](https://developers.meta.com/horizon/documentation/unity/unity-perf/)). A static
  baked interior with hundreds of small props blows past that long before it runs out of triangles. Per-object cost
  is CPU: culling, light lists, state setup.
- **Then fill rate**: per-pixel shader cost (URP Lit's PBR maths and reflection-probe lookups), transparent overdraw
  (glass, frost decals, particles, all twice in VR), and anything that turns off Adreno's early depth rejection: alpha
  clip, alpha blending, alpha to coverage, a shader writing depth. Opaque geometry is the cheap case: a solid canopy
  costs less than leaf cards.
- **Draw calls aren't equal.** Meta measured a draw that switches shader at about 175 % more than one that doesn't,
  and a material switch at about 64 %; a texture or colour change costs little
  ([Meta's Unity performance guidance](https://developers.meta.com/horizon/documentation/unity/unity-perf/),
  [draw-call analysis](https://developers.meta.com/horizon/documentation/unity/po-draw-call-analysis/)). The order of work
  is in [optimize-meshes-and-materials](../optimize-meshes-and-materials/SKILL.md#draw-calls-the-urp-order).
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
- **Compare GPU times at one clock.** The headset raises its GPU clock for a heavier scene, so the heavier one can look
  cheaper than it is: multiply each time by its clock before comparing. Over ADB, `adb logcat` prints a `VrApi` line each second with
  the frame rate, late frames, GPU time and clock, and `adb shell dumpsys meminfo <app>` shows the app's memory (used on a
  Quest 3S).
- The host owns its URP asset, MSAA, foveation, render scale, multiview, SRP Batcher and quality settings. Leave those
  switches to the app; the project's URP assets decide which shader variants ship, not the host's rendering setup
  ([SDK build times](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/reference/performance.md#build-times)).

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

- **Before and after each change**, record **Batches and SetPass calls**, plus draw calls and triangles, after a frame
  has drawn from each named viewpoint. Use the Game view's Rendering Statistics, the Profiler's Rendering section or
  `UnityStats.batches`, `setPassCalls`, `drawCalls` and `triangles` in Play mode
  ([Unity: checking draw calls](https://docs.unity.com/en-us/engine/6000.0/manual/analysis/graphics-performance-profiling/reduce-draw-calls/optimizing-draw-calls)).
  Keep the numbers with the change, with identical poses, resolution, camera projection and staged content, including
  the worst case. Check the same pass on the headset using the timing method above; editor counters do not establish
  a Quest saving. Batches counts submissions, while SetPass exposes shader-pass/state switches; use both.

- **What a camera draws**, with or without occlusion culling: toggle every MeshRenderer off and on (`Renderer.isVisible` only
  resets between editor frames, so this clears it), `Camera.Render()` into a RenderTexture, then count renderers with
  `isVisible` and sum their triangles. Repeat from fixed viewpoints in every room. This counts renderers, not draws;
  `UnityStats` stays frozen outside Play mode.
- **Read a repainted frame**: `UnityStats` reflects the last frame the editor drew; scripted `Camera.Render()` does not
  update it. In Play mode, move the player rig per view, keep a Game view open (the capture repaints it when the editor is unfocused) with other rendering views closed, wait for a
  repaint and read twice across repaints; use the Profiler if numbers stay stale. Renderer × material counts are only
  an upper bound for the main visible pass, not measured draws (extra passes can add more). Review scenes showing every
  alternative look at once inflate the count; stage the looks players actually see together.
- **Optional capture**: `Tools/AltspaceVR-Kit/Draw calls/Capture current Game view` logs JSON in unpaused Play mode.
  `AltspaceVRKit.SceneChecks.DrawCallMeasurements.CaptureViews(camera, viewpoints, scenario, completed)` observes
  `Viewpoint { name, position, rotation }` entries in order; move the rig yourself and hold each pose for settling.
  In the callback, `WriteReport(json, "before.json")` saves to `Captures/DrawCalls/`; `Diff(beforeJson, afterJson)` gives
  signed deltas by view name and flags incomparable or missing views. Material, mesh and tiny-detail audits:
  [optimize-meshes-and-materials](../optimize-meshes-and-materials/SKILL.md#optional-editor-audits).
- **Why draws don't batch**: Unity's Frame Debugger steps through a frame's draws and names why each didn't join the one
  before (a different shader variant, a different material property block), and URP's Rendering Debugger shows overdraw,
  where transparent layers stack
  ([Rendering Debugger](https://docs.unity.com/en-us/engine/6000.0/manual/analysis/graphics-performance-profiling/in-urp/understand-performance/rendering-debugger)).
  Both run on the PC renderer, so they find causes; the headset gives the cost.
- **What script graphs cost**: `Tools/AltspaceVR-Kit/Measure graph cost` in Play mode, or
  `AltspaceVRKit.SceneChecks.GraphCostMeasurements.Measure(completed)`. It switches each kind of graph off and on three times where the
  player stands and lists what each saves a frame, costliest first, in the Console and under `Captures/GraphCost/`. It takes several
  minutes; keep still, with no build, bake or second editor at work. Switching ends the waits a graph has begun, so leave
  Play mode afterwards. A graph whose waits begin at On Start is named but not measured, since switching would end them for good.
  Read a few tenths of a millisecond as noise unless a second run agrees. The editor runs graphs at another speed than the app:
  compare and rank with the numbers, never read a frame rate from them. Then let the costly ones rest:
  [resting-graphs.md](../author-creator-graphs/resting-graphs.md).
- **Triangle audit**: sum triangles per hierarchy area and per source mesh (instances times triangles) to find heavy props.
  Compare with the Builder's asset count (`SceneQuickStats.Compute` with the scene path); storage budgets and sharing
  mesh copies live in [optimize-meshes-and-materials](../optimize-meshes-and-materials/SKILL.md#the-builders-budget-warning-and-mesh-memory).
- **Lettering**: a number or word on a model is one flat face per glyph at the lowest curve resolution, a centimetre
  proud of its plaque (the export check refuses faces closer than 8 mm, which flicker on Quest); an extruded or
  boolean-carved glyph costs several times the triangles for depth nobody sees past arm's length.
- **What the outside contributes**: temporary mesh colliders on every opaque renderer (removed in a `finally`), rays from a
  grid of standing and seated eye points in every room to sample points on each exterior renderer; glass lets rays through.

The kit's fixture tests run as [drive-unity-with-mcp](../drive-unity-with-mcp/SKILL.md) says (the package listed as
testable first).

## SDK docs

The SDK's own pages are the source of truth for component fields, limits and APIs; read the page before relying on an API fact here.

- [reference/performance.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/reference/performance.md)
