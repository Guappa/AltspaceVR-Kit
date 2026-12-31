# Optional editor audits

Before and after an optimization, the Unity package offers these read-only reports under
`Tools/AltspaceVR-Kit/Draw calls`, also callable in `AltspaceVRKit.SceneChecks`. They never run from a build hook or
block a build. They include inactive and disabled components across open scenes, excluding EditorOnly hierarchies;
they do not predict which platform filters, LODs or cameras will draw them.

- `MaterialBatchingCheck.Report()`: materials grouped by shader, distinct material keyword sets, property-block users
  and groups with identical shaders, keywords and property values (including texture references, scale and offset).
  It calls the internal [ShaderUtil.GetSRPBatcherCompatibilityCode](https://github.com/Unity-Technologies/UnityCsReference/blob/6000.3/Editor/Mono/ShaderUtil.bindings.cs)
  by reflection for each subshader: code 0 is compatible, other codes are incompatible and included in the report;
  only a missing method falls back to unknown. Confirm the active draw in Frame Debugger
  ([Unity's SRP Batcher guide](https://docs.unity.com/en-us/engine/6000.0/manual/analysis/graphics-performance-profiling/in-urp/reduce-draw-calls-urp/srpbatcher/srpbatcher)). The keyword count excludes
  engine/global keywords and passes; matching material groups are candidates to review before sharing, not an automatic edit.
- `DuplicateMeshCheck.Report()`: distinct assets or generated meshes with identical vertex/index buffers (positions,
  normals and every UV included), submeshes and bounds; lists users and potential buffer bytes saved by sharing an
  asset. Different layouts/order are not matched, and skinning/blend shapes are reported as unchecked. This saves
  geometry storage, not draws; other references may retain a duplicate. It reads non-readable meshes through
  [MeshUtility.AcquireReadOnlyMeshData](https://docs.unity3d.com/6000.3/Documentation/ScriptReference/MeshUtility.AcquireReadOnlyMeshData.html)
  without changing import settings.
- `TinyDetailCheck.Report(distanceMetres, thresholdPixels, viewHeightPixels, verticalFieldOfView)`: per mesh/renderer,
  triangles below a projected equivalent-square side and bounds area per triangle, worst offenders first. All faces
  are estimated face-on at the supplied distance with renderer scale applied; visibility and animated skin poses are
  not measured. The menu's sample inputs are illustrative, so pass the world's viewing conditions before deciding
  what to decimate.
- `EmbeddedGraphCheck.Report()`: groups exact serialized copies of embedded Script/State graphs and counts machines
  using graph assets, for the [shared-system rule](../../rules/WORLD.md#rules); accepts a machine list and `Accept(machine, reason)`.

The renderer audits also accept an explicit renderer list as their first argument. A saved scene can mark a finding intentional
with that check's `Accept(renderer, reason)`; only that explicit call writes the existing accepted-findings file in
ProjectSettings. Unsaved scenes still report but cannot retain acceptances. Counts and raw estimates remain visible.
Frame captures, report diffs and running the package's tests: [measure-performance](../measure-performance/SKILL.md),
Measuring in the editor.
