---
name: drive-unity-with-mcp
description: "Use when an agent inspects, edits or tests a Unity project through MCP for Unity or Creator Works MCP: check the project, choose supported tools, and recover a pending command without running it twice."
metadata:
  sdk-checked: "4.0.44"
  sdk-checked-on: "2026-12-09"
---

# Drive Unity with MCP

Use the creator's working Unity bridge. Verify the project and open scene with a read-only call before editing. A
connected server is not proof it points at this editor. Do not silently change which project a shared bridge targets
or add another bridge.

- **MCP for Unity (CoplayDev):** use its installed skill and tool list. CoplayDev-specific recipes using `execute_code`
  require that capability.
- **Creator Works MCP:** check bridge health and the open project and scene first. Query only the scene objects or
  components you need. Use the bridge's supported tools for screenshots, Play Mode and Console errors. Follow the
  tool list linked from the [provider README](https://github.com/BOBWORKS-XR/CREATOR-WORKS-UNITY-MCP#documentation)
  and confirm which tools the connected version and profile expose.

Creator Works does not expose a general editor C# execution tool. For C#-only steps, use an existing reviewed editor
command if appropriate, ask the creator to do the step in Unity, or mark it untested. Do not substitute an unrelated
tool, patch serialized scene data, or switch the bridge without asking. The app's player MCP is separate from both
editor bridges; use [test-in-the-app](../test-in-the-app/SKILL.md) for a running Altspace world.

When a Creator Works write returns pending, check the original command's status using the returned identifiers.
A timeout doesn't establish whether Unity applied it. Check the original result and the affected state before
considering a retry. After changing editor scripts, verify successful compilation and check the Console before
invoking a menu command; an idle editor alone does not establish that it loaded the new code.

If the intended project is closed, let the creator open it for live checks, or use an existing reviewed batch
validator on a disposable copy. Do not send live calls to a different open project. For a batch check, report
the validator's own output and compilation errors separately from whether the editor exited cleanly.

## Unity

- **Headless Unity** needs Unity Hub running and signed in, or it exits with 198 ("No valid Unity Editor license"). The
  first import of a project takes several minutes; run it in the background.
- **The interactive editor is started by the user** (Hub or shortcut), never from the agent's shell: an editor launched there
  inherits the shell's process job, and Bakery then fails to start every one of its programs ("ftraceRTX9 launch
  failed"), so a bake changes the scene's atlas layout without writing a single lightmap.
- **Setup checklist**: `BS.SDKEditor.Setup.ProjectSetup.FixAll()` / `.Evaluate(check)` are public, so they run headless from a
  throwaway editor script via `-executeMethod`.
- **Build checklist from code**: `BS.SDKEditor.BuildChecks.BuildChecklist.Run(scenePath, null, true, null)` returns a
  `BuildChecklistResult` (`Issues`, `Blockers`, `Summary`); run it after any scene change instead of waiting for the Builder.
- **Edit the scene only outside Play mode**: changes made while playing are thrown away on stop.
- **Revert what the open editor has loaded only through the editor, or with it closed**: a `git checkout` of the occlusion
  data, a scene or imported assets makes Unity reload them on its next refresh, mid-frame, and occlusion data swapped
  under a drawing Scene view crashes the editor natively (the crash log's stack: `StackAllocator::TryDeallocate` under
  `RendererScene::InitializeUmbra`). A Builder build's side effects (`isReadable` flips in model
  `.meta` files, rebaked occlusion data) wait for the next time the editor is closed, or get reimported from the editor.
- **A Builder build can leave the editor's quality settings stripped**: only the PC level, no Mobile level for Android and
  no per-platform defaults. The Setup panel then warns "doesn't render with URP everywhere" (Android: no active quality
  level), and the next project save writes the stripped copy over `ProjectSettings/QualitySettings.asset`. The file on
  disk stays right until then: restart Unity to reload it, and never commit a QualitySettings diff that drops the
  Mobile level. Toggling Run In Background for a Play-mode test and saving assets counts as that save, so after a
  build do neither until Unity has restarted.
- **First build compiles every shader variant** (one compiler per CPU thread, hours if the URP assets enable unused features;
  keep light cookies, light layers and additional-light shadows off). It saturates the CPU: lower `UnityShaderCompiler`
  processes to BelowNormal and keep them off two cores while it runs. Later builds reuse `Library/ShaderCache`. A built
  `asset.world` is a few hundred MB.
- **The editor previews with the project's PC renderer**, not what Quest runs. Keep screen-space effects off there (SSAO in
  `Assets/Settings/PC_Renderer.asset` puts crawling grain in every concave corner on top of the baked AO); the client
  brings its own renderer settings, so they never reach the app anyway.
- **Screenshots** go to `Captures/` (git-ignored) via `output_folder`, never the default `Assets/Screenshots`. Baked lighting
  can be too dark to judge geometry; a temporary realtime point light with `HideFlags.DontSave` helps, removed afterwards.
- **Let Unity write a new model's `.meta`.** One written by hand (or by an agent without the editor) carries legacy import
  settings (material location legacy, texture search on) that ignore the Palette remap, so the model imports white with
  its own material. To mend one, copy a working model's importer onto it with `EditorUtility.CopySerialized` and
  reimport; that renumbers the meshes inside the file, so rerun every hook-up that references them.
- **Judge a material in the scene, not in `PreviewRenderUtility`**: the preview lights URP Simple Lit flat and shows no
  specular, so gloss on and off look the same. Instantiate the model beside a temporary camera rendering to a
  RenderTexture under the scene's sun, read it back, and destroy both without saving the scene.

## UnityMCP (MCP for Unity)

- `com.coplaydev.unity-mcp`, pinned to a tag in the manifest; only works while the world's project is open in the editor,
  which auto-starts its HTTP server on `127.0.0.1:8080`. Use the `unity-mcp-skill` skill. Telemetry is off via its pref.
- **`execute_code` runs on Unity's main thread**: a runaway loop hangs the editor until it is killed. Never iterate a
  Transform while adding children to it (snapshot `foreach (Transform c in t)` into a list first), and split large
  generation work into several calls. Use it directly; a call that doesn't return in seconds is stuck.
- Probe code that adds temporary colliders removes them in a `finally`: an exception skips the cleanup, and the next scene
  save keeps them as solid walls that block doorways.
- `execute_code` falls back to the CodeDom compiler (C# 6) unless Roslyn (Microsoft.CodeAnalysis) is installed, when `compiler: "roslyn"` (or `auto`) gives current C#. Under CodeDom: `Object` is ambiguous (write `UnityEngine.Object`), and the safety check blocks
  `System.IO.File.Delete`. Editor scripts in the project compile with the full C# version.
- Undo can merge several operations into one group; commit before each batch of edits instead of relying on it.
  Scripted edits record Undo (`Undo.RecordObject`, `Undo.RegisterCreatedObjectUndo`, and on a prefab instance also
  `PrefabUtility.RecordPrefabInstancePropertyModifications`), or they can't be undone at all
  ([Undo](https://docs.unity3d.com/ScriptReference/Undo.html)).
- Never edit `.unity` or `.prefab` YAML as text: edit scenes and prefabs through the editor's API. Change a prefab in place
  with `PrefabUtility.LoadPrefabContents` (or `EditPrefabContentsScope`) and save it; unpacking and saving again gives
  new file IDs and breaks every reference, and saving over a prefab matches children by name, so keep child names unique.
- Work in small batches and check each one before the next: read the transforms back, read the console, take
  screenshots from fixed eye-height cameras inside the space, and run the area's checks. Bake once per batch, after the
  edits settle.
- `Mathf.SmoothStep(a, b, t)` interpolates from a to b; it is not shader `smoothstep(edge0, edge1, x)`. Procedural masks need
  their own `t = clamp01((x - e0) / (e1 - e0)); t * t * (3 - 2t)`, or every mask comes out partly on everywhere.
- Writing new pixels into an existing texture file keeps its importer, including per-platform max-size overrides; clear
  the overrides or the new detail is thrown away.
- Writing a Legacy clip from code: `SetCurve` on one component of a vector property (`localPosition.x`) fills the
  components you don't write with zero, so a bone whose position or rotation changes at all gets every component written,
  constant ones included.
- `SampleAnimation` (or `AnimationMode`) moves the bones and sets blend-shape weights, but an off-screen `Camera.Render()`
  in edit mode doesn't redraw the skinned mesh: preview
  poses with `SkinnedMeshRenderer.BakeMesh` copies, with the live renderer (and any other copy in the scene) switched off.
- Emission on a URP material made from code needs `globalIlluminationFlags = BakedEmissive` (what the inspector sets) as
  well as the `_EMISSION` keyword: with the flags left at None the keyword was dropped from the loaded material while the
  file still listed it, so the emission silently stopped. Check emission by rendering with two emission strengths.
- Check a generated texture as Unity sees it (blit the imported asset and read it back), not only the file you wrote:
  colour space and import size change the numbers.
- EditMode tests (`run_tests`) start in an unsaved untitled scene the runner swaps in, and it restores the user's scenes
  afterwards: a test opens its own scene with `NewSceneMode.Single`, since an additive `NewScene` beside the untitled one
  throws before any test runs.

## Scripted edits

- Python's text mode on Windows writes CRLF: a script that reads a file and writes it back with `open(path, "w")` turns
  every line ending, and git hides it (`autocrlf=input` normalises on commit) while formatters and any check that
  compares bytes flag it. Write with `newline="\n"` (or `Path.write_text(..., newline="\n")`), or use the
  Edit tool.

## SDK docs

The SDK's own pages are the source of truth for component fields, limits and APIs; read the page before relying on an API fact here.

- [getting-started/testing-in-play-mode.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/getting-started/testing-in-play-mode.md)
