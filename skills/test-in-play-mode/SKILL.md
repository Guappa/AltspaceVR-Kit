---
name: test-in-play-mode
description: "Use when testing a world in the Unity editor's Play mode: the page running in the editor, Visual Scripting graphs, scene checks (the kit's scene report, a kit rules check, accepting a finding), a one-click playground to tune movement feel and what Play mode can't show. For the real app see test-in-the-app; for several players see test-multiplayer-locally."
metadata:
  category: "testing"
  sdk-checked: "4.0.50"
  sdk-checked-on: "2026-12-25"
---

# Test in Play mode

## Play mode and the page

- After each Play run the agent runs the console audit and applicable kit checks itself, fixes what it can, and
  explains each finding and count under WORLD.md. [drive-unity-with-mcp](../drive-unity-with-mcp/SKILL.md) owns the method.
- Tool names such as `execute_code` and `read_console` below are for CoplayDev. With Creator Works, follow
  [drive-unity-with-mcp](../drive-unity-with-mcp/SKILL.md) for the supported equivalents and C#-only steps.
- Entering Play Mode and loading the page are separate checks. Look for the page's ready signal or an observable
  effect and read the Console before testing gameplay. If the browser did not load, mark tests that depend on the
  page as not run.
- A graph that runs in Play Mode can still contain nodes the app will not run. Check the saved graph with the
  SDK's [Build Validation](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/visual-scripting/overview.md#build-validation),
  then test the real input or event in the app. A graph that runs only when invoked manually has not passed this check.
  In Play mode the page loads a moment after the scene starts, so a graph's On Start can call into a page that isn't
  there yet ([JavaScript and Graphs](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/visual-scripting/javascript.md));
  a Wait in a flow whose event isn't a coroutine stops it with a console line naming the node
  ([Triggering Things](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/visual-scripting/triggers.md)).
- Play mode serves `Assets/WebRoot` at `http://localhost:42068/`; page `console.log` shows in the Unity Console prefixed
  `[Ora JS]`.
- Play mode keeps the space browser's page between Play runs: a rebuilt `script.js` loads only on the run after (its log
  shows a new page id), so check a page change after a Play restart.
- Every Play pass ends by reading the console's errors (`read_console`, types `error`) and accounting for each. A graph's
  `Missing target object` exception is a broken scene, never noise: the graph stops at it and skips the rest of its work.
- A world's CI reads the saved scene for what only shows in play: a graph variable holding a deleted object saves as
  null (a `lostGraphObjects` scene test; give one to every world whose graphs hold objects).
- Scene checks that need no Play mode (placement, flicker, the bake's renderer slots, guards, names the page looks up)
  are also EditMode tests, so they run unattended: in batch mode on a disposable copy of the project with the Test
  Runner's command-line options, its results file read afterwards
  ([drive-unity-with-mcp](../drive-unity-with-mcp/unity-editor.md), Headless Unity). The same tests run from the open editor
  while working, scoped to the area a change touched.
- With the editor in the background, Play mode does not tick (`Time.frameCount` stays at 1) and the page never gets past
  `bs-loaded`. Turn on Run In Background once from the SDK's Setup panel (`Creator SDK > Setup`) and leave it on: it
  sticks in Player Settings (`runInBackground: 1` in `ProjectSettings.asset`), local multiplayer testing needs it too, and
  it changes nothing in the built world. The page then wires up within a few seconds of entering Play mode; a shut door's
  spill light switching off is a quick sign it ran. After a Builder build, restart Unity before Play mode, as
  [publish-a-world](../publish-a-world/SKILL.md) says. If frames still stall with the editor idle,
  `EditorApplication.QueuePlayerLoopUpdate()` from `execute_code` advances them; anything time-based (sway, waves) needs
  the frames to move before it is judged.
- One `QueuePlayerLoopUpdate` call per `execute_code` advances only a few dozen frames with the editor in the
  background, too slow for a page that takes a minute of frames to boot. Register a bounded `EditorApplication.update`
  callback that queues a player-loop update each editor tick (and removes itself after its time or when Play stops), then
  check back.
- The page refuses a scene stamped after the page was built ("this page was built for the scene that carries ..."): run
  the hook-ups, then the world's own stamp step, then `npm run build`, in that order, every time.
- A new page build restarts the run in the local room on its first load, wiping a seeded game. Play once to let the build
  settle, stop, seed, and play again.
- For feel-based mechanics, give the world a one-click playground editor menu item: enter Play mode, apply the required
  state or season, and put the player in the surface's middle with room to move. Hand-tuning there is faster and more
  reliable than noisy automated distance tests. Editor Play mode cannot steer mounts, so vehicle feel still needs the
  app ([testing in Play mode](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/getting-started/testing-in-play-mode.md)).
- To test a trigger zone or a teleporter without a headset, move the player's rig root (the top parent of
  `Camera.main`; [testing in Play mode](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/getting-started/testing-in-play-mode.md) describes the player), not the tagged body: a teleport moves the rig, so a body moved on its own keeps its
  offset and lands that far from the destination.
- For a missed click, aim from the player's position. Trace the first collider hit (hierarchy path, layer and
  distance), check the raycaster mask against [layers](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/layers.md)
  and compare the distance with the pointer range. Match the hit object's ID to the
  [listener](../write-the-page-script/SKILL.md) and check the resulting action. A direct call below tests the
  response, not the aim. For a trigger, follow the entering collider through the player filter to its listener.
- To click an object from `execute_code`, call `BS.BSScene.Instance().Click(collider.gameObject, point, normal)`. It drops
  the click silently when `BSPointerRange.IsInRange` fails, measured from `Camera.main`: move the rig root to bring
  the player in range, and confirm
  `EditorApplication.isPlaying` before reading results (an exited Play mode leaves `Camera.main` null and every check
  false).
- A billboard turns to `Camera.main`, the player's head, never to a positioned screenshot's temporary camera:
  to show one from several sides, move the rig root round it and capture the Game view.
- A positioned `manage_camera` screenshot renders through a temporary camera that doesn't draw page panels. To see them,
  turn the rig root (and the head under it) toward the panel in Play mode and capture the Game view with no camera
  named.
- `generate_image` needs a fal or OpenRouter key set in the editor's MCP settings; without one, use another
  image tool ([generate-images](../generate-images/SKILL.md)) or paint with Pillow from a generator script.
- A fix goes where the object's owner is: for an object a generator still owns, into the generator's input (its
  script, layout or source asset), since the next run puts the old value back otherwise; for a hand-owned or handed-over
  object, into the scene or prefab, committed ([generate-geometry](../generate-geometry/SKILL.md), Who owns an object).
- A hook-up that rebuilds an object rebuilds what other hook-ups attach to it (the shopkeeper's head carries the
  season's hat), or the attaching hook-up runs on top of it: no result may depend on remembering an order.
- The Builder window throws "This cannot be used during play mode" from `WorldLinkStamp` when it refreshes its world list
  during Play mode; it is harmless.
- Lookups on children without a BS Object Id come back null in SDK Play mode
  ([write-the-page-script](../write-the-page-script/SKILL.md)), since the component bridge's list of scene roots stays
  empty there (the app fills it when it loads a world). Refill it from an `[InitializeOnLoad]` editor class that calls
  the bridge scope's `SceneLoaded` with the open scene whenever its `sceneRoots` count is 0, and warn once if the SDK's
  names move.
- A tool that rewrites a mesh asset writes it through the Mesh API (`Clear`, then vertices, UVs, triangles):
  `EditorUtility.CopySerialized` into a loaded mesh changes its data but never re-uploads it, so the editor keeps
  drawing the old geometry until Unity restarts while every number read from the asset looks right.
- To run page code in Play mode from `execute_code` (call a hook the page puts on `window`, read its state), use the
  path the SDK's Inject JS node takes: `BS.BSScene.Instance().link.pipe.view.EvaluateJS(code, result => ...)`. The
  fields are not all public; reach them by reflection. The result arrives on a later frame as a string.
- To press a UI Kit element from `execute_code`, find it by walking the panel's `UIDocument.rootVisualElement` through
  `hierarchy.Children()` (cards are `BSUIKitCard`, buttons hold a text part), then press by what it is: a card's button
  through the SDK's `KitActions.Send(button, "card:action")`, since cards report through `OnChange`
  ([write-the-page-script](../write-the-page-script/SKILL.md)); a plain `UIKitButton` by sending `PointerDownEvent`,
  `PointerUpEvent` and `ClickEvent` to it. `BSScene.Click` on the panel's collider reaches neither.
- The SDK's local multiplayer runs space state through a relay that saves each room as
  `Library/SideQuestLocalMultiplayer/space-state/room-<id>.json`. With `"mode": "on"` in
  `UserSettings/SideQuestLocalMultiplayer.json` a lone editor plays as the world's owner and host: stop Play, write a
  game in progress into the file (keys are flattened paths such as `run.state.wave`, and the page's own validation
  applies, so seed values it accepts), Play again, act, and read the file for what the page wrote. A key the page sets
  to null keeps any old sub-keys in the file, but the page reads the null. Delete the settings file afterwards.
  A seed also writes the current `game.compatibility` and `game.alive.at` set to now, then enters Play within two
  minutes: an older stamp or a quiet host makes the page start a fresh game over it.
- Test in the app whatever the SDK's [testing in Play mode](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/getting-started/testing-in-play-mode.md) page says Play mode doesn't do yet.
- The console's plain format shows only the first line of a multi-line `Debug.Log`: a Play-mode probe that samples over
  time writes its lines to a file under `Temp/` and the file is read afterwards.
- A body that floats or sinks only on parts of its path: sample it where it was seen, and compare its height with the
  straight line between the path's legs as well as with the path's points; a moving body follows legs, not points.
- A write to a file the editor has read (a bundler writing `script.js`, an editor tool rewriting a `.ts` it generates, a
  bake rewriting a lightmap) can fail with "a file with a user-mapped section open" (Win32 1224, "Invalid argument" from
  C runtimes), in Edit mode as well as Play, with no process holding a handle: the editor keeps a mapped view until a
  garbage collection finalizes it. Run `System.GC.Collect(); System.GC.WaitForPendingFinalizers();
  AssetDatabase.ReleaseCachedFileHandles();` through `execute_code` and write again; re-enter Play mode to load a new
  `script.js`, as the running page keeps the old copy.
- A hook-up that throws partway leaves its rebuilt objects in the open scene, and the next hook-up that saves keeps them
  beside whatever still points at the old ones. After a hook-up error, fix the cause and rerun that hook-up before any
  other. A hook-up builds what references its rebuilt objects (switch graphs, variable lists) before any file write.

## The kit's scene report

- `Tools/AltspaceVR-Kit/Check this scene against the kit's rules`, or `KitRuleReport.Report()` through MCP (it returns
  the text), reads the active scene against the kit's rules: scenery past the far plane, Baked lights still needing a
  bake, walkable mesh colliders and colliders off their role's layer, objects past Quest's per-object light limit,
  textures over the Builder's Android size, glass and metal that mirror another room, and objects marked for the page as a button with no collider on a layer
  clicks reach ([layers](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/layers.md), Click). The agent runs it after save batches, builds and Play: it changes nothing, and Play mode
  and CI never wait on it; an agent's build does ([publish-a-world](../publish-a-world/SKILL.md)). Like any check it only reads, and a scene too large for it to return in seconds
  follows [drive-unity-with-mcp](../drive-unity-with-mcp/SKILL.md), Keeping the editor responsive.
- Everything comes in one console message grouped by rule. Each rule's heading carries its id in parentheses; each
  finding names the object or asset, the measured number against the kit's, and the skill to read, ten per rule with
  the rest counted. Then come what to check in the Builder, the rules passed, and the rules it could not check and why.
- A finding that is intentional is accepted with `KitRuleReport.Accept("<rule id>", "<accept id>", "<reason>")`, the
  accept id being the one that ends the finding's line, or with the object or asset itself in its place. An acceptance
  holds for that rule, that scene and that object only, so a same-named object elsewhere is still reported; it needs a
  saved scene. Accepted findings are counted under their rule's Accepted from then on.
- Accepted findings live in `ProjectSettings/AltspaceVRKitAcceptedFindings.json`, the only file the report writes, with
  each object's hierarchy or asset path beside its id for a person reading it. The world commits the file so every
  checkout agrees.

## SDK docs

The SDK's own pages are the source of truth for component fields, limits and APIs; read the page before relying on an API fact here.

- [building-in-unity/layers.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/layers.md)
- [getting-started/testing-in-play-mode.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/getting-started/testing-in-play-mode.md)
- [multiplayer/local-testing.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/multiplayer/local-testing.md)
- [reference/ai-agents-mcp.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/reference/ai-agents-mcp.md)
- [visual-scripting/overview.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/visual-scripting/overview.md)
