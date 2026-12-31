# MCP for Unity and scripted edits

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
