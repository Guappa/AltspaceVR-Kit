---
name: drive-unity-with-mcp
description: "Use when an agent inspects, edits or tests a Unity project through MCP for Unity or Creator Works MCP: check the project, choose supported tools, recover a pending or timed-out command without running it twice, and keep the editor from hanging: checks that only read, one call at a time, long work time-sliced or headless, batched asset writes, and keeping Editor.log. Also when an MCP call timed out, the editor freezes, a check changes model imports, or GetComponent returns null but AddComponent never runs."
metadata:
  category: "start"
  sdk-checked: "4.0.50"
  sdk-checked-on: "2026-12-25"
---

# Drive Unity with MCP

## Files beside this one

Before you plan or build, open each file whose line matches the task.

- [unity-editor.md](unity-editor.md): open it when running Unity headless, building a graph from code, testing without Play mode, taking screenshots, reverting files the editor has open, or working with no MCP at all.
- [mcp-for-unity.md](mcp-for-unity.md): open it when using `execute_code` or `run_tests` through CoplayDev's MCP for Unity, or when a script writes files in the world's folder.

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
  `Scene.isDirty` are the same after it as before. Temporary probe objects it adds are removed in a `finally`.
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
- **Headless is for native work that can't be split** ([unity-editor.md](unity-editor.md)): it runs on a disposable copy, and only its
  results come back.
- **Asset writes are batched** in bounded groups between
  [`AssetDatabase.StartAssetEditing`](https://docs.unity3d.com/ScriptReference/AssetDatabase.StartAssetEditing.html)
  and `StopAssetEditing`, the stop always in a `finally` (an exception otherwise leaves the editor not importing), with
  `AssetDatabase.SaveAssetIfDirty` at checkpoints and no `AssetDatabase.Refresh` inside a loop. Generated meshes save
  without lightmap-UV generation while they are being edited, so a save doesn't start a long reimport; their lightmap UVs come once, before the bake ([light-a-world](../light-a-world/SKILL.md)).
- **Copy `Editor.log` before killing or restarting Unity**
  ([log files](https://docs.unity3d.com/Manual/log-files.html)): the next start overwrites it, and it is the only record
  of what the hung call was doing.

## SDK docs

The SDK's own pages are the source of truth for component fields, limits and APIs; read the page before relying on an API fact here.

- [getting-started/installation.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/getting-started/installation.md)
- [getting-started/testing-in-play-mode.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/getting-started/testing-in-play-mode.md)
