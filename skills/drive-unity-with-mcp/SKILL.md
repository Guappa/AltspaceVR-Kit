---
name: drive-unity-with-mcp
description: "Use when an agent inspects, edits or tests a Unity project through MCP for Unity or Creator Works MCP: check the project, choose supported tools, recover a pending or timed-out command without running it twice, and keep the editor from hanging: checks that only read, one call at a time, long work time-sliced or headless, batched asset writes, and keeping Editor.log. Also when an MCP call timed out, the editor freezes, a check changes model imports, or GetComponent returns null but AddComponent never runs."
metadata:
  category: "start"
  sdk-checked: "4.0.50"
  sdk-checked-on: "2026-12-25"
---

# Drive Unity with MCP

For package or component questions, [check the installed SDK](../stay-current-with-the-sdk/SKILL.md) in the
requested folder. Even for an unregistered copy, use files or a read-only lookup scoped to that folder. No
need to register it or change the shared selection.

## Before a live call

- **Which editor?** A registered project, the selected project and the editor answering now can differ. Check the
  selection first. Use read-only calls to match the full project path and editor instance, then check the open
  scene path and unsaved changes. Recheck after reconnecting. Stop at the first mismatch or ambiguity and ask the
  creator to confirm the intended editor. Don't redirect a shared bridge or save someone else's work.
- **Which operation?** Read the connected session's tool list and input schemas. Check for side effects: a
  validator that imports or refreshes assets isn't a read-only lookup. If the bridge or operation is missing,
  give the creator the smallest manual step and expected result. Report it as not tested until checked.
- **Which object?** If a search misses, check snapshot age, filters, depth and truncation. Read the exact parent
  again. Before changing a reference, match the owner, field type and target identity, not just a display name.
  Distinguish a scene object from an asset or a literal value.

Use the creator's working bridge. Don't add another or change client settings to fill a gap.

- **MCP for Unity (CoplayDev):** use its installed skill and tool list. CoplayDev-specific recipes using `execute_code`
  require that capability.
- **Creator Works MCP:** check bridge health and the open project and scene first. Query only the scene objects or
  components you need. Use the bridge's supported tools for screenshots, Play Mode and Console errors. Follow the
  tool list linked from the [provider README](https://github.com/BOBWORKS-XR/CREATOR-WORKS-UNITY-MCP#documentation)
  and confirm which tools the connected version and profile expose.

Don't assume arbitrary C# execution is available. For C#-only steps, use an existing reviewed editor
command if appropriate, ask the creator to do the step in Unity, or mark it untested. Do not substitute an unrelated
tool, patch serialized scene data, or switch the bridge without asking. The app's player MCP is separate from both
editor bridges; use [test-in-the-app](../test-in-the-app/SKILL.md) for a running Altspace world.

After changing editor scripts, verify successful compilation and check the Console before invoking a menu command;
an idle editor alone does not establish that it loaded the new code. Check the command's expected output and fresh
errors for this run. Dispatch alone doesn't show it finished.

If the intended project is closed, let the creator open it for live checks, or use an existing reviewed batch
validator on a disposable copy. Do not send live calls to a different open project. For a batch check, report
the validator's own output and compilation errors separately from whether the editor exited cleanly.

## Console audit and routine checks

At session start read the intended editor's console through its bridge, or its `Editor.log`. After every save batch,
build or Play run, the agent runs `AltspaceVRKit.SceneChecks.ConsoleAudit.Report()` and the applicable kit checks,
then explains what it found and fixed in plain words. Follow WORLD.md's report rule; the creator need not open Console.
Use the short per-area reports; large scans follow Keeping the editor responsive below. Include `KitRuleReport`,
`AnimatorControllerCheck`, `LightmapUvCheck`, `DisabledLightCheck` and `BSMaterialShaderCheck`; run `CatchTriggerCheck` for the world's supplied
catch colliders. Each returns a report, never a build veto. Name unsupported and destroyed objects as skipped and
continue scanning; no silent skip or clean result from an incomplete scan.

`ConsoleAudit` reads since the last domain reload, groups repeated messages after stripping numbers and paths, and
counts ours (Assets, page or kit), known platform/SDK noise, accepted, and unknown. A group with no acceptance fails
the audit report. Fix each new group or record an intentional one with a one-line reason:
`ConsoleAudit.Accept(message, reason)` writes the existing `ProjectSettings/AltspaceVRKitAcceptedFindings.json`.
For a world's recurring warnings, commit `ProjectSettings/AltspaceVRKitKnownWarnings.json` with
`{"patterns":[{"pattern":"specific message regex","reason":"why it is safe here","docs":"optional source URL"}]}`.
Keep patterns narrow; a new occurrence in our code never inherits a platform-noise exception.

The shared `unity/Editor/ConsoleAuditRules.json` owns grouping and classification for both Unity and the session
status hook. Its `noise` entries use that same pattern/reason/docs shape; add only verified platform noise, with an
SDK doc link where one exists. Unlabelled native lines with no severity or warning stack need the bridge console;
a missing log is reported as unavailable. Unity documents OS log locations in
[log files](https://docs.unity3d.com/6000.3/Documentation/Manual/log-files.html); pass a custom log path to `Report(path)`
when the editor uses `-logFile`. Large logs use a bounded tail: if it holds no domain-reload marker, the count is
explicitly incomplete. Read the bridge console or capture a smaller run log; never call that audit clean. Preserve
the log before restarting after a build.

## Save batches

- Commit before each batch of edits: git is the safety net, since Undo can merge several operations into one group.
  Scripted edits still record Undo (`Undo.RecordObject`, `Undo.RegisterCreatedObjectUndo`, and on a prefab instance also
  `PrefabUtility.RecordPrefabInstancePropertyModifications`), or they can't be undone at all
  ([Undo](https://docs.unity3d.com/ScriptReference/Undo.html)).
- Never edit `.unity` or `.prefab` YAML as text: edit scenes and prefabs through the editor's API. Change a prefab in place
  with `PrefabUtility.LoadPrefabContents` (or `EditPrefabContentsScope`) and save it; unpacking and saving again gives
  new file IDs and breaks every reference, and saving over a prefab matches children by name, so keep child names unique.
- To get or add a component, read `GetComponent<T>()`, then call `AddComponent<T>()` only after an explicit `== null`
  check. Unity's fake-null objects bypass `??`, so `GetComponent<T>() ?? AddComponent<T>()` can leave a destroyed or
  missing component unreplaced ([Unity Object](https://docs.unity3d.com/ScriptReference/Object.html)).
- Work in small batches and check each one before the next: read the transforms back, read the console, take
  screenshots from fixed eye-height cameras inside the space, and run the area's checks. Bake once per batch, after the
  edits settle and once the creator agrees (or `askBeforeBake` is off). To check persistence, save only the intended scene or asset with
  permission and verify the change after a safe reopen.

## Keeping the editor responsive

Every editor call runs on Unity's main thread, and the editor answers nothing else until it returns; script work shows
no progress bar, so a stuck call looks like a quiet editor.

- **Checks only read.** A check reads the objects already in the scene, a small area at a time (the area a change
  touched), and never calls a generator or rebuilds geometry in memory to inspect it. Each check carries a guard that
  fails it when it built anything: no generator entry point ran during it, and the scene's root object count and
  `Scene.isDirty` are the same after it as before. Temporary probe objects it adds are removed in a `finally`, as below.
  A check that temporarily flips a model import's `isReadable` restores the original value and reimports in `finally`,
  even on failure; checking must not leave an import-setting diff.
- **One call at a time, each finishing in seconds.** Never send a call while one is pending: it queues behind the stuck
  one. After a call times out, send nothing more, since it may still finish. Wait, confirm the editor answers with one
  cheap read (a single object's name), then check whether the timed-out change applied before anything else: with
  Creator Works, the original command's status from its returned identifiers; otherwise the affected state. Retry only
  what did not apply.
- **Before retrying**, establish that the original operation ended. Recheck the target, then compare the affected
  state with the baseline using a fresh read. A failed command may have applied part of the change. Retry only
  the part proven not to have applied. If completion or effects are unclear, report them as unknown and stop.
- **Long work never runs as one call.** A short call registers a resumable job on `EditorApplication.update` that does
  a bounded step per tick (about 5 ms, not yet proven) and keeps its cursor even inside a large vertex loop, so the next
  tick resumes where it stopped. It starts, reports and cancels through
  [`Progress`](https://docs.unity3d.com/ScriptReference/Progress.html) (shown in the status bar) and writes its result
  to a file under `Captures/` that the agent reads instead of asking the editor. The agent polls one job at a time and
  sends no other change until it ends; how often to poll is not yet proven.
- **Reloads lose job state.** A [`ScriptableSingleton`](https://docs.unity3d.com/6000.3/Documentation/ScriptReference/ScriptableSingleton_1.html)
  retains serializable fields across a domain reload, but not a `Queue<T>` or delegate
  ([serialization rules](https://docs.unity3d.com/6000.3/Documentation/Manual/script-serialization-rules.html)). On its
  next tick, a time-sliced job detects missing working state before using it, then restarts from a safe checkpoint or
  stops with a clear message explaining the reload and how to rerun it; a surviving cursor alone is not enough.
- **Mesh maths runs off the main thread**: read with
  [`Mesh.AcquireReadOnlyMeshData`](https://docs.unity3d.com/ScriptReference/Mesh.AcquireReadOnlyMeshData.html), compute
  in a job, check `JobHandle.IsCompleted` on later ticks (never `Schedule().Complete()` inline, which blocks the editor
  until it ends), and apply with `Mesh.ApplyAndDisposeWritableMeshData` on the main thread.
- **Headless is for native work that can't be split** (Headless Unity, below): it runs on a disposable copy, and only its
  results come back.
- **Asset writes are batched** in bounded groups between
  [`AssetDatabase.StartAssetEditing`](https://docs.unity3d.com/ScriptReference/AssetDatabase.StartAssetEditing.html)
  and `StopAssetEditing`, the stop always in a `finally` (an exception otherwise leaves the editor not importing), with
  `AssetDatabase.SaveAssetIfDirty` at checkpoints and no `AssetDatabase.Refresh` inside a loop. Generated meshes save
  without lightmap-UV generation while they are being edited, so a save doesn't start a long reimport; their lightmap UVs come once, before the bake ([light-a-world](../light-a-world/SKILL.md)).
- **Copy `Editor.log` before killing or restarting Unity**
  ([log files](https://docs.unity3d.com/Manual/log-files.html)): the next start overwrites it, and it is the only record
  of what the hung call was doing.

## Unity

- **Headless Unity** runs only on a disposable copy of the project, never the one open in the editor. It needs Unity Hub
  running and signed in, or it exits with 198 ("No valid Unity Editor license"). The first import of a project takes
  several minutes; run it in the background.
- **The interactive editor is started by the user** (Hub or shortcut), never from the agent's shell: an editor launched
  there can't bake ([light-a-world](../light-a-world/SKILL.md), Settings live in code, has the diagnosis).
- **Setup checklist**: `BS.SDKEditor.Setup.ProjectSetup.FixAll()` / `.Evaluate(check)` are public, so they run from
  `execute_code` in the open editor, or headless from a throwaway editor script via `-executeMethod` on a disposable copy.
- **Build checklist from code** ([publish-a-world](../publish-a-world/SKILL.md) links the SDK checklist): run it after any scene
  change instead of waiting for the Builder.
- **Edit the scene only outside Play mode**: changes made while playing are thrown away on stop.
- **A Play test an agent drives stalls while the editor is in the background** (the creator is in another window), so
  set `Application.runInBackground = true` before entering Play mode, and put it back after.
- **A graph built from code passes the editor's checks yet can still fail in the app**: the editor doesn't check that
  every node and event the graph uses runs on the object it ships on, so test a code-built graph in the app before
  calling it done.
- **A graph built from code loses some constants when it loads**: a multi-input node (Create List, Merge Lists,
  Minimum) holds ten inputs at the most, and more throw an index error at build, so split long lists and merge them.
  Its ports, and any port Visual Scripting defines without a default (Set Variable's input, a comparison's first
  input), lose a default set from code when the graph is loaded, so the node throws a missing-input error every frame
  or a list silently holds nulls. Feed those constants from an Invoke node (`Mathf.Min(x, cap)`,
  `String.Concat(text, "")`), whose parameters keep their defaults; ports the SDK's own nodes define keep theirs. A Get
  Variable node's output is typed as object, so give a method node it feeds its parameter types explicitly.
- **No MCP? Let the editor run what you write**: an `[InitializeOnLoad]` builder that rebuilds its prefab when its
  version number goes up runs on the next compile, and an editor script that polls for a request file (every few
  seconds, no focus needed) can refresh the asset database and render the prefab with `PreviewRenderUtility` to PNGs
  plus a short report, so an agent checks a change without the creator. Never let anything throw between
  `BeginStaticPreview` and `EndStaticPreview`: an exception there crashed the editor. Do the work inside the poll
  itself: `EditorApplication.delayCall` doesn't run while the editor is in the background.
- **Test an object's physics and graph without Play mode**: simulate throws in a preview scene with its own physics
  (`PhysicsScene.Simulate`) and log heights and speeds to a file, with the Rigidbody on a parent as the app leaves it, and
  run a graph's steps in edit mode (`machine.InstantiateNest()`, then `Flow.New(reference).Run(port)`). It finds broken
  steps and bad numbers; how it feels still needs the app.
- **Revert what the open editor has loaded only through the editor, or with it closed**: a `git checkout` of the occlusion
  data, a scene or imported assets makes Unity reload them on its next refresh, mid-frame, and occlusion data swapped
  under a drawing Scene view crashes the editor natively (the crash log's stack: `StackAllocator::TryDeallocate` under
  `RendererScene::InitializeUmbra`). Of a Builder build's side effects, the `isReadable` flips in model `.meta` files
  are committed ([optimize-meshes-and-materials](../optimize-meshes-and-materials/SKILL.md), Read/Write); rebaked
  occlusion data waits for the next time the editor is closed, or gets reimported from the editor.
- **Restart Unity after every Builder build**, as [publish-a-world](../publish-a-world/SKILL.md) explains.
- **First build compiles every shader variant** (one compiler per CPU thread, hours if the URP assets enable unused features).
  Switch off only what the world doesn't use, as a feature off in the project is gone from the world in the app too
  ([performance](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/reference/performance.md), Build times). It saturates the CPU: lower `UnityShaderCompiler`
  processes to BelowNormal and keep them off two cores while it runs. Later builds reuse `Library/ShaderCache`. A built
  `asset.world` is a few hundred MB.
- **The editor previews with the project's PC renderer**, not what Quest runs. SSAO in
  `Assets/Settings/PC_Renderer.asset` puts crawling grain in every concave corner on top of the baked AO. Taking it out
  also takes it from the world on Windows, where the app draws it
  ([performance](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/reference/performance.md), Build times), so ask the creator which look they want.
- **Screenshots** go to `Captures/` (git-ignored) via `output_folder`, never the default `Assets/Screenshots`. Baked lighting
  can be too dark to judge geometry; a temporary realtime point light with `HideFlags.DontSave` helps, removed afterwards.
- **Let Unity write a new model's `.meta`** ([import-assets](../import-assets/SKILL.md)).
- **Judge a material in the scene, not in `PreviewRenderUtility`**: the preview lights URP Simple Lit flat and shows no
  specular, so gloss on and off look the same. Instantiate the model beside a temporary camera rendering to a
  RenderTexture under the scene's sun, read it back, and destroy both without saving the scene.

## UnityMCP (MCP for Unity)

- `com.coplaydev.unity-mcp`, pinned to a tag in the manifest; only works while the world's project is open in the editor,
  which auto-starts its HTTP server on `127.0.0.1:8080`. Use the `unity-mcp-skill` skill. Telemetry is off via its pref.
- **`execute_code` runs synchronously on Unity's main thread**, and the server's timeout (30 s per command by default
  over HTTP, read in the [server's source](https://github.com/CoplayDev/unity-mcp)) can't preempt it: a runaway loop
  hangs the editor until it is killed. Never iterate a Transform while adding children to it (snapshot
  `foreach (Transform c in t)` into a list first). Use it directly for short steps; long work follows Keeping the editor
  responsive. `run_tests` with `get_test_job` is already a job you start and poll, and a world's own long tool is a
  custom tool with start, status and cancel actions and a persistent job id
  ([polling tools](https://github.com/CoplayDev/unity-mcp/blob/beta/website/docs/guides/custom-tools.md#setting-up-polling)).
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
- The kit's own tests (`AltspaceVRKit.Editor.Tests`) run only once the world lists the package as testable. With
  approval, install Unity Test Framework if missing, merge `"testables": ["com.altspacevr-kit.creator-tools"]` into the world's
  `Packages/manifest.json`, then run them in Test Runner's EditMode tab or through `run_tests`
  ([package test setup](https://docs.unity.com/en-us/engine/6000.0/manual/packages-list/cus-pkg-development/cus-tests)).
  Without it the runner finds no kit tests and reports nothing run, not a pass.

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

- [getting-started/installation.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/getting-started/installation.md)
- [getting-started/testing-in-play-mode.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/getting-started/testing-in-play-mode.md)
