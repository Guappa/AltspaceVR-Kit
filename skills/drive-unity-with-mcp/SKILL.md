---
name: drive-unity-with-mcp
description: "Use when an agent inspects, edits or tests a Unity project through MCP for Unity or Creator Works MCP: check the project, choose supported tools, and recover a pending command without running it twice."
metadata:
  category: "start"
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

## Editing with either bridge

- Commit before each batch of edits: git is the safety net, since Undo can merge several operations into one group.
  Scripted edits still record Undo (`Undo.RecordObject`, `Undo.RegisterCreatedObjectUndo`, and on a prefab instance also
  `PrefabUtility.RecordPrefabInstancePropertyModifications`), or they can't be undone at all
  ([Undo](https://docs.unity3d.com/ScriptReference/Undo.html)).
- Never edit `.unity` or `.prefab` YAML as text: edit scenes and prefabs through the editor's API. Change a prefab in place
  with `PrefabUtility.LoadPrefabContents` (or `EditPrefabContentsScope`) and save it; unpacking and saving again gives
  new file IDs and breaks every reference, and saving over a prefab matches children by name, so keep child names unique.
- Work in small batches and check each one before the next: read the transforms back, read the console, take
  screenshots from fixed eye-height cameras inside the space, and run the area's checks. Bake once per batch, after the
  edits settle and once the creator agrees.

## Unity

- **Headless Unity** runs only on a disposable copy of the project, never the one open in the editor. It needs Unity Hub
  running and signed in, or it exits with 198 ("No valid Unity Editor license"). The first import of a project takes
  several minutes; run it in the background.
- **The interactive editor is started by the user** (Hub or shortcut), never from the agent's shell: an editor launched
  there can't bake ([light-a-world](../light-a-world/SKILL.md), Settings live in code, has the diagnosis).
- **Setup checklist**: `BS.SDKEditor.Setup.ProjectSetup.FixAll()` / `.Evaluate(check)` are public, so they run from
  `execute_code` in the open editor, or headless from a throwaway editor script via `-executeMethod` on a disposable copy.
- **Build checklist from code** ([publish-a-world](../publish-a-world/SKILL.md) has the call): run it after any scene
  change instead of waiting for the Builder.
- **Edit the scene only outside Play mode**: changes made while playing are thrown away on stop.
- **Revert what the open editor has loaded only through the editor, or with it closed**: a `git checkout` of the occlusion
  data, a scene or imported assets makes Unity reload them on its next refresh, mid-frame, and occlusion data swapped
  under a drawing Scene view crashes the editor natively (the crash log's stack: `StackAllocator::TryDeallocate` under
  `RendererScene::InitializeUmbra`). Of a Builder build's side effects, the `isReadable` flips in model `.meta` files
  are committed ([optimize-meshes-and-materials](../optimize-meshes-and-materials/SKILL.md), Read/Write); rebaked
  occlusion data waits for the next time the editor is closed, or gets reimported from the editor.
- **Restart Unity after every Builder build**, as [publish-a-world](../publish-a-world/SKILL.md) explains.
- **First build compiles every shader variant** (one compiler per CPU thread, hours if the URP assets enable unused features;
  keep light cookies, light layers and additional-light shadows off). It saturates the CPU: lower `UnityShaderCompiler`
  processes to BelowNormal and keep them off two cores while it runs. Later builds reuse `Library/ShaderCache`. A built
  `asset.world` is a few hundred MB.
- **The editor previews with the project's PC renderer**, not what Quest runs. Keep screen-space effects off there (SSAO in
  `Assets/Settings/PC_Renderer.asset` puts crawling grain in every concave corner on top of the baked AO); the client
  brings its own renderer settings, so they never reach the app anyway.
- **Screenshots** go to `Captures/` (git-ignored) via `output_folder`, never the default `Assets/Screenshots`. Baked lighting
  can be too dark to judge geometry; a temporary realtime point light with `HideFlags.DontSave` helps, removed afterwards.
- **Let Unity write a new model's `.meta`** ([import-assets](../import-assets/SKILL.md)).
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
- Writing a Legacy clip or posing a rig from code: [build-characters](../build-characters/SKILL.md). Emission on a
  material made from code: [light-a-world](../light-a-world/SKILL.md). Masks and textures written from code:
  [generate-geometry](../generate-geometry/SKILL.md).
- EditMode tests (`run_tests`) start in an unsaved untitled scene the runner swaps in, and it restores the user's scenes
  afterwards: a test opens its own scene with `NewSceneMode.Single`, since an additive `NewScene` beside the untitled one
  throws before any test runs.

## Scripted edits

- Python's text mode on Windows writes CRLF: a script that reads a file and writes it back with `open(path, "w")` turns
  every line ending, and git hides it (`autocrlf=input` normalises on commit) while formatters and any check that
  compares bytes flag it. Write with `newline="\n"` (or `Path.write_text(..., newline="\n")`), or use the
  Edit tool.
- Python's `write_text` on a file in a world's folder can fail with "Errno 22: Invalid argument", every time for that
  file, while other files write fine: something holds it open. Write the result to the scratchpad and `cp` it over, or
  make the change with the editor tool.
- Never put a junction or link to `node_modules` (or a kit installed by link) inside a temporary `git worktree`:
  `git worktree remove --force` and `rm -rf` delete through links, into the linked repo. Check in a separate clean
  clone with the kit installed as a copy (`npm install --no-save --install-links <kit>`).

## SDK docs

The SDK's own pages are the source of truth for component fields, limits and APIs; read the page before relying on an API fact here.

- [getting-started/testing-in-play-mode.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/getting-started/testing-in-play-mode.md)
