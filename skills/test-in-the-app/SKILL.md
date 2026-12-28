---
name: test-in-the-app
description: "Use when a world must be tested where Play mode can't reach it (testing on a Quest), or a catalogue loads but playback stays disconnected. Test in the real Windows or Quest app, driven by an agent through the app's own MCP server (move, look, click, grab, read state and snapshots), with QA hooks in the page and the app's log."
metadata:
  category: "testing"
  sdk-checked: "4.0.50"
  sdk-checked-on: "2026-12-25"
---

# Test in the app

The Windows and Quest apps carry an MCP server that lets an agent play: it moves, teleports, points, clicks, grabs,
types, speaks, takes snapshots of what it sees and reads the room's state. It tests what Play mode can't: the uploaded
world, the real player rig (hands, head, feet), the app's caching and the page as the app runs it. The SDK documents it
well; follow its pages for setup on each agent and system, the tool list and the test loop:

- `reference/ai-agents-mcp.md`: starting the app with MCP (Windows and Quest), connecting each agent, the automated test
  loop, QA hooks in the page, reading the logs, two players at once, and what it can't tell you.
- `reference/mcp-tools.md`: every tool and event, with what each argument means.

## What each client loaded

- By hand or with a bridge, check the world and instance on each client. Compare the page address, running
  script's full build stamp and loaded scene bundle with the [hosted release](../publish-a-world/SKILL.md)
  for that device. If the host differs from the build, check the upload destination. If only a client differs,
  keep its log, rejoin and compare again before blaming caching or ownership.
- Verify activation, not just download. Look for a scene marker unique to the build, then trigger the changed
  feature and check its effect in the player's view or log. Report the behaviour separately if you can't verify
  which revision ran.
- For a media catalogue, choose one item you're allowed to play. Check that the playback clock advances and
  the player sees the expected response. Reconnect and repeat. A listing or a reachable file proves neither
  playback nor reconnection, and one working item doesn't test the rest.
- Start a fresh record on reload or rejoin. Note device, input, actor, action and expected versus observed result
  for each player. A completed run with a failed check still fails. Missing results are incomplete. Keep desktop
  simulation, physical controller and headset tests separate.

## Kit notes

- The agent plays as the creator's account and speaks as them: ask before using `say` in a space with people, and test
  in a private instance or an empty world.
- Every world's page carries the SDK's `?qa` hook pattern: checks that print `[QA] PASS` / `[QA] FAIL` lines and end
  with `[QA] DONE`, so an agent opens `<world address>?qa=1` and reads the result from the log. A hook never gives
  anything away or changes anything for other players, since anyone can open the address.
- A test of what Play mode doesn't do yet ([testing in Play mode](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/getting-started/testing-in-play-mode.md)) goes here, along with how far the camera
  draws and anything that only shows on the device.
- Inspect a world's page on a Quest (`chrome://inspect`) signed in as its owner or a moderator, in its room: the
  released app opens other players' page tools only where the owner switched them on for everyone
  ([AI agents](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/reference/ai-agents-mcp.md)), which a
  published world leaves off.
- Check the result of each movement before taking the next action. Reaching a location or getting a successful MCP
  response does not prove which world event ran. For ambiguous outcomes, confirm the expected state change in the
  log or the world's read-only QA hook; mark the cause unverified without that evidence.
- For a shared change, repeat the [multiplayer cases](../test-multiplayer-locally/SKILL.md) with an observer in
  the same instance. Have them rejoin, then repeat the action once and check for a missed or doubled response.
  With one client, sharing is untested.
- Frame rate is measured on the headset with OVR Metrics Tool ([measure-performance](../measure-performance/SKILL.md));
  comfort and how it feels still take a person in a headset, against the comfort pass in
  [design-for-comfort-and-access](../design-for-comfort-and-access/SKILL.md).

## Starting and reloading

Built into the Windows and Quest apps, off by default (Quest setup: the SDK's `reference/ai-agents-mcp.md`). Start the app with
`Altspace MCP.cmd` in its Steam install folder (not the app's own `.exe` from an agent's
terminal: it sets `ELECTRON_RUN_AS_NODE`, which leaves spaces stuck on Loading). If the port moved, see
`greenfield-mcp\endpoint.json` in the app's folder under `LocalLow\SideQuest\`. The agent plays as the user's account
and speaks as them: ask before using `say` in a space with people.

- To load a fresh upload in the app driven by the altspace MCP, run the launcher again with the world's address (`"Altspace MCP.cmd" "https://<world address>/?qa=1"`): a running MCP app goes there instead of starting twice. Check the log for `[DeepLink] Accepted` (Rejected sends it to the public home space: stop) and confirm the room in `get_state`. The fallback is the client's own menu: open it (left
  `menu` button or Esc) and go to the world through the app's own menus ([AI agents](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/reference/ai-agents-mcp.md)), finding each button in a snapshot; confirm the
  room in `get_state` before testing. The MCP has no "go to world" call.

## The app's log

- After every app test, read the app's `Player.log` and report in plain words every "was not found", "Falling back",
  page script error and failed fetch: what failed, what it affects and what you fixed or will try. Follow WORLD.md's
  warning counts; a successful screenshot or QA hook does not replace the log audit.
- Run `node node_modules/altspacevr-kit/checks/check-console.mjs --app-log <log-file> <world-root>` from `page/`.
  It uses the same `ConsoleAuditRules.json` as the editor audit, classifies shader resolution failures, fallbacks,
  page errors and failed fetches as ours, and reports findings without gating a build. It reads the whole captured
  run up to its tail limit; a partial tail or missing file is incomplete, never a clean test. Capture a fresh run
  or a test-only log if the tail is partial, and preserve the log before restarting the app.
- The Windows app logs to `%USERPROFILE%\AppData\LocalLow\SideQuest\AltspaceVR\Player.log`
  ([SDK log locations](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/reference/ai-agents-mcp.md#read-the-logs)),
  the run before in `Player-prev.log`, the page's console (`[Ora JS]`) and the graphs' errors included. A problem that
  shows only in the app is read here, not in Play mode. A feature that works for everyone but one player
  (video screens that stay dark) is often a script the page couldn't load: look for `failed to load`, then resolve
  that host. A home DNS filter such as a Pi-hole answers `0.0.0.0` for a blocked one; allow the exact domain and its
  CNAME target, and flush the PC's DNS cache. On Quest, capture Unity's logcat output to a file from before opening
  the world, following that SDK page, and pass the captured file to `--app-log`.
- Something silent or dead in the app (a sound, a graph, a feature) goes in this order before anything is changed:
  read the log first (a graph error such as "Variable not found" repeats every step); then the room's saved switches
  in space state that gate it, as an admin switch survives visits and uploads; then what it shares with something
  like it that works (a switch, a mixer group, a parent object).

## To explore

Not yet proven in a world; work these out and write them here:

- The Quest app's MCP setup (an `.env` file and a token over `adb forward`) and two players at once (Windows app plus
  Quest, two accounts).
- The open questions the skills keep a measured workaround for, each a short test once the MCP runs: whether a first distance pull from a player who
  never held a synced object takes ownership (two clients); and how far the Windows app draws with no Scene Settings
  clipping plane (cubes at 100, 300 and 1,000 m).

## SDK docs

The SDK's own pages are the source of truth for component fields, limits and APIs; read the page before relying on an API fact here.

- [reference/ai-agents-mcp.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/reference/ai-agents-mcp.md)
- [reference/mcp-tools.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/reference/mcp-tools.md)
