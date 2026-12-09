---
name: test-in-play-mode
description: "Use when testing a world in the Unity editor's Play mode: the page running in the editor, Visual Scripting graphs, scene checks and what Play mode can't show. For the real app see test-in-the-app; for several players see test-multiplayer-locally."
metadata:
  sdk-checked: "4.0.38"
  sdk-checked-on: "2026-12-08"
---

# Test in Play mode

## Play mode and the page

- Tool names such as `execute_code` and `read_console` below are for CoplayDev. With Creator Works, follow
  [drive-unity-with-mcp](../drive-unity-with-mcp/SKILL.md) for the supported equivalents and C#-only steps.
- Entering Play Mode and loading the page are separate checks. Look for the page's ready signal or an observable
  effect and read the Console before testing gameplay. If the browser did not load, mark tests that depend on the
  page as not run.
- A graph that runs in Play Mode can still contain nodes the app will not run. Check the saved graph with the
  SDK's [Build Validation](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/visual-scripting/overview.md#build-validation),
  then test the real input or event in the app. A graph that runs only when invoked manually has not passed this check.
- Play mode serves `Assets/WebRoot` at `http://localhost:42068/`; page `console.log` shows in the Unity Console prefixed
  `[Ora JS]`.
- Every Play pass ends by reading the console's errors (`read_console`, types `error`) and accounting for each. A graph's
  `Missing target object` exception is a broken scene, never noise: the graph stops at it and skips the rest of its work.
- A world's CI reads the saved scene for what only shows in play: a graph variable holding a deleted object saves as
  null (a `lostGraphObjects` scene test; give one to every world whose graphs hold objects).
- With the editor in the background, Play mode does not tick (`Time.frameCount` stays at 1) and the page never gets past
  `bs-loaded`. Set `Application.runInBackground = true` through `execute_code` right after entering Play mode. The page then
  reloads once and wires up within a few seconds. A shut door's spill light switching off is a quick sign it ran. The
  setting sticks in Player Settings (`runInBackground: 1` in `ProjectSettings.asset`); leave it on: the SDK's setup panel recommends it for local multiplayer testing, and it changes nothing in the built world. If frames still stall with the editor idle, `EditorApplication.QueuePlayerLoopUpdate()`
  from `execute_code` advances them; anything time-based (sway, waves) needs the frames to move before it is judged.
- One `QueuePlayerLoopUpdate` call per `execute_code` advances only a few dozen frames with the editor in the
  background, too slow for a page that takes a minute of frames to boot. Register a bounded `EditorApplication.update`
  callback that queues a player-loop update each editor tick (and removes itself after its time or when Play stops), then
  check back.
- The page refuses a scene stamped after the page was built ("this page was built for the scene that carries ..."): run
  the hook-ups, then Stamp Scene Build, then `npm run build`, in that order, every time.
- A new page build restarts the run in the local room on its first load, wiping a seeded game. Play once to let the build
  settle, stop, seed, and play again.
- To test trigger zones without a headset, move the object tagged `BSLocalCharacter` (and its Rigidbody) into the zone.
  To test a teleporter, move its parent rig (`BSDesktopPlayer`) instead: a teleport moves the rig, so a body moved on its
  own keeps its offset and lands that far from the destination.
- To click an object from `execute_code`, call `BS.BSScene.Instance().Click(collider.gameObject, point, normal)`. It drops
  the click silently when `BSPointerRange.IsInRange` fails, measured from `Camera.main`: the head hangs off the
  `BSDesktopPlayer` root, not the body, so move the root to bring the player in range, and confirm
  `EditorApplication.isPlaying` before reading results (an exited Play mode leaves `Camera.main` null and every check
  false).
- A billboard turns to `Camera.main`, the desktop player's head, never to a positioned screenshot's temporary camera:
  to show one from several sides, move the `BSDesktopPlayer` root round it and capture the Game view.
- A positioned `manage_camera` screenshot renders through a temporary camera that doesn't draw page panels. To see them,
  turn the `BSDesktopPlayer` root (and the Head under it) toward the panel in Play mode and capture the Game view with no
  camera named.
- `generate_image` needs a fal or OpenRouter key set in the editor's MCP settings; without one, paint with Pillow from a
  generator script instead.
- A fix goes where the object's owner is: for an object a generator still owns, into the generator's input (its
  script, layout or source asset), since the next run puts the old value back otherwise; for a hand-owned or handed-over
  object, into the scene or prefab, committed ([generate-geometry](../generate-geometry/SKILL.md), Who owns an object).
- A hook-up that rebuilds an object rebuilds what other hook-ups attach to it (the shopkeeper's head carries the
  season's hat), or the attaching hook-up runs on top of it: no result may depend on remembering an order.
- The Builder window throws "This cannot be used during play mode" from `WorldLinkStamp` when it refreshes its world list
  during Play mode; it is harmless.
- In the SDK's Play mode the component bridge's list of scene roots stays empty (the app fills it when it loads a world),
  so `Transform.Find` and component lookups on children without an id come back null there while they work in the app.
  Refill it from an `[InitializeOnLoad]` editor class that calls the bridge scope's `SceneLoaded` with the open scene
  whenever its `sceneRoots` count is 0, and warn once if the SDK's names move.
- A tool that rewrites a mesh asset writes it through the Mesh API (`Clear`, then vertices, UVs, triangles):
  `EditorUtility.CopySerialized` into a loaded mesh changes its data but never re-uploads it, so the editor keeps
  drawing the old geometry until Unity restarts while every number read from the asset looks right.
- To run page code in Play mode from `execute_code` (call a hook the page puts on `window`, read its state), use the
  path the SDK's Inject JS node takes: `BS.BSScene.Instance().link.pipe.view.EvaluateJS(code, result => ...)`. The
  fields are not all public; reach them by reflection. The result arrives on a later frame as a string.
- To press UI Kit elements from `execute_code`, walk the panel's `UIDocument.rootVisualElement` through
  `hierarchy.Children()` (cards are `BSUIKitCard`, buttons hold a text part) and send a `ClickEvent` to the element or
  its text; `BSScene.Click` on the panel's collider never reaches them.
- Page scripts only see objects with a BS Object Id: `scene.Find("Name")` returns undefined otherwise. Names the page looks up
  must be unique in the scene. An object switched off in the scene at load never registers its id either: leave a piece
  the page toggles switched on and have the page switch it off as it boots.
- The SDK's local multiplayer runs space state through a relay that saves each room as
  `Library/SideQuestLocalMultiplayer/space-state/room-<id>.json`. With `"mode": "on"` in
  `UserSettings/SideQuestLocalMultiplayer.json` a lone editor plays as the world's owner and host: stop Play, write a
  game in progress into the file (keys are flattened paths such as `run.state.wave`, and the page's own validation
  applies, so seed values it accepts), Play again, act, and read the file for what the page wrote. A key the page sets
  to null keeps any old sub-keys in the file, but the page reads the null. Delete the settings file afterwards.
  A seed also writes the current `game.compatibility` and `game.alive.at` set to now, then enters Play within two
  minutes: an older stamp or a quiet host makes the page start a fresh game over it. A Play-mode panel button is
  pressed from `execute_code` by sending `PointerDownEvent`, `PointerUpEvent` and `ClickEvent` to its element in the
  board's `UIDocument`.
- The SDK's desktop player only carries `BSLocalCharacter` (on its body), and that body is kinematic, so nothing moving
  can push it; test hand, head and feet checks, and anything that shoves the player, in the app. In SDK
  Play mode, sitting does not fire `player-teleported`, but a seat's click reaches the page.
- The console's plain format shows only the first line of a multi-line `Debug.Log`: a Play-mode probe that samples over
  time writes its lines to a file under `Temp/` and the file is read afterwards.
- A body that floats or sinks only on parts of its path: sample it where it was seen, and compare its height with the
  straight line between the path's legs as well as with the path's points; a moving body follows legs, not points.
- Logic that can run outside Unity (chess rules) gets a Node test that slices the section out of `script.js`; run
  `node --check script.js` after every edit.
- A write to a file the editor has read (a bundler writing `script.js`, an editor tool rewriting a `.ts` it generates, a
  bake rewriting a lightmap) can fail with "a file with a user-mapped section open" (Win32 1224, "Invalid argument" from
  C runtimes), in Edit mode as well as Play, with no process holding a handle: the editor keeps a mapped view until a
  garbage collection finalizes it. Run `System.GC.Collect(); System.GC.WaitForPendingFinalizers();
  AssetDatabase.ReleaseCachedFileHandles();` through `execute_code` and write again; re-enter Play mode to load a new
  `script.js`, as the running page keeps the old copy.
- A hook-up that throws partway leaves its rebuilt objects in the open scene, and the next hook-up that saves keeps them
  beside whatever still points at the old ones. After a hook-up error, fix the cause and rerun that hook-up before any
  other. A hook-up builds what references its rebuilt objects (switch graphs, variable lists) before any file write.

- The SDK's component bridge (`BS.Unity.*`, `GetComponentAsync`, `GetComponentsInChildrenAsync`) reaches only components
  on objects with a BS Object Id, and a colour sent in the same tick as `SetActive(true)` lands frames later: wait for
  the colour call's promise before switching the object on. Read what the app has of it at boot (the kit's
  `readUnityBridge`) and switch effects on and off without it.
- Never put a junction or link to `node_modules` (or a kit installed by link) inside a temporary `git worktree`:
  `git worktree remove --force` and `rm -rf` delete through links, into the linked repo. Check in a separate clean
  clone with the kit installed as a copy (`npm install --no-save --install-links <kit>`).

- Python's `write_text` on a file in a world's folder can fail with "Errno 22: Invalid argument", every time for that
  file, while other files write fine: something holds it open. Write the result to the scratchpad and `cp` it over, or
  make the change with the editor tool.

## SDK docs

The SDK's own pages are the source of truth for component fields, limits and APIs; read the page before relying on an API fact here.

- [getting-started/testing-in-play-mode.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/getting-started/testing-in-play-mode.md)
- [multiplayer/local-testing.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/multiplayer/local-testing.md)
- [reference/ai-agents-mcp.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/reference/ai-agents-mcp.md)
- [visual-scripting/overview.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/visual-scripting/overview.md)
