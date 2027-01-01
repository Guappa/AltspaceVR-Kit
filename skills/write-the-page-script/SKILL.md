---
name: write-the-page-script
description: "Use when writing a world page script and what players press, read or share: shared state packed into records, late joiners, game resets after an empty room, players on different page versions, timed events everyone sees and countdowns, hello on joining, buffered trigger-zone reports, keys and buttons the app already uses, objects attached to a player the page can't change; menus, buttons, settings sliders, on and off switches, floating panels, summon a panel in front that follows you, pin or dismiss it, spot menus facing players, radial buttons, cards opening and closing, headings, a shop with items to buy, show what the player is holding, huge numbers like 12.5M or a billion, scoreboards, info boards and text that fits (long names, painted frames, web page boards with rows of cards), accessible page sliders and playback transport controls (play, pause, next, previous), nameplates resizing to text, menus in world colours, words in the player language, and what the page can reach."
metadata:
  category: "page"
  sdk-checked: "4.0.50"
  sdk-checked-on: "2026-12-25"
---

# Write the page script

## Files beside this one

Before you plan or build, open each file whose line matches the task.

- [shared-state.md](shared-state.md): open it when the room remembers something: a board's pieces, scores, settings, what a player who joins late sees, how objects written to space state arrive, choices kept per device, and draws everyone shares.
- [shared-time.md](shared-time.md): open it when an event or loop must happen together for everyone: a countdown, a show, a ride, a door that shuts itself, an ambient cycle.
- [hosted-games.md](hosted-games.md): open it when one player's page decides for the room: picking and replacing the host, players' requests to it, a simulation every page runs, and resets.
- [scene-objects.md](scene-objects.md): open it when the page finds, watches, changes or animates objects in the scene, listens to trigger zones or clicks, makes its own colliders, or sends messages to a graph.
- [panels-and-menus.md](panels-and-menus.md): open it when the page shows a panel, menu, board, label or picture, or a menu that turns to face whoever stands at a spot.
- [player-controls.md](player-controls.md): open it when a control sits on the player (radial buttons, a wrist or corner launcher, attached objects) or belongs to the owner alone.
- [scares.md](scares.md): open it when a creature, jump scare or other scripted moment plays from a trigger, with its sound, lights and damage.
- [page-reach.md](page-reach.md): open it when the page talks to a server, website, link or outside tool, or draws its own screen texture.
- [following-panel.md](following-panel.md): a panel summoned in front of the player that then follows, pins or dismisses.
- [page-screens.md](page-screens.md): screens drawn in HTML on the world page's own texture.
- [taken-buttons.md](taken-buttons.md): the keys and controller buttons the app already uses, before binding any.
- [words.md](words.md): languages, plural forms, large numbers and fitting translated text.

## Page script patterns

- The kit (`altspacevr-kit`, pinned by tag in each `page/package.json`) is what every page stands on: read its
  `docs/page-package.md` and `ARCHITECTURE.md` before page work. For each feature start from the app's own, then the kit's
  where it adds something the world needs (the skill index says what), and only then a page's own.
- A page that does more than one job is TypeScript: modules by job in the world's `page/src`, bundled by esbuild
  (`npm run build` in `page/`) into the one `Assets/WebRoot/script.js`.
  The bundle is generated but committed, as it is what ships. The SDK ships no type definitions, so the kit's
  `sdk/bs.ts` declares the part of `BS` the kit and worlds use, from the SDK's docs, each member in its capability table;
  a missing member goes there by an issue or pull request on the kit, never a world file or a patch in `node_modules`,
  which the next kit release breaks. Play mode has the last word. Pure logic (state, prices, menus) gets `node --test`
  tests in `page/test`, which Node runs as TypeScript, and `npm run check` type-checks everything. Values a Blender tool
  decides (clip lengths) go into a module it writes in `page/src`, never into the bundle.
- `build.mjs` calls `buildPage` from `altspacevr-kit/build` (docs/page-package.md, The build script): it stamps the bundle and keeps it readable, minifying only once it outgrows `minifyAboveBytes` (the kit's `MINIFY_ABOVE_BYTES` unless the world sets its own), always with a source map in `page/.maps/`. Readable keeps a player log's errors legible; minified loads faster on Quest.
- The bundle in `Assets/WebRoot` is the shipped file, so nothing but an explicit build writes it: a check builds into a
  scratch folder of its own (`build.mjs --out`) or compares the committed bundle with its source (`build.mjs --verify`), as a check run after the release commit would leave a dirty test build
  there for the next upload to ship. Before an upload, read the bundle's first line: it must name the release version.
  The second is the kit's version and repository credit, checked against the page pin by sync and CI. A player-facing notice names a release by its version and a test build only as "a new version".
- The page decides when something changes and Unity carries it in between. Every page call crosses the app's bridge
  asynchronously, which is fine for tens of changes a second and wrong for anything per frame, so nothing moves, fades
  or animates from the page per frame: give a moving body one velocity per straight leg and let its rigidbody carry it,
  set an Animator parameter for a blended transition, fade a panel in a handful of opacity steps. Anything drawn (renderers,
  particle systems, clips, sounds) is built into the scene, where it gets batching, lightmaps, culling and Quest
  compression, and the page shows, hides, places and recolours it from pools the scene sizes. The one per-frame call is
  carrying a lift's rider with `TeleportTo`, where the car can't carry them by friction
  ([make-doors-and-lifts](../make-doors-and-lifts/SKILL.md), Lifts). The page costs worlds paid on Quest, each with its fix:
  [measure-performance](../measure-performance/SKILL.md), Page costs seen in worlds.
- Game rules and decisions live in the page, where Node tests reach them; what moves, times or shows in the scene is a
  graph's or a component's, driven by the page's messages or state. A held object's graph carries feel only (grip,
  aim line, trigger) and tells the page, which decides what it hit.
- The app defines `BS` only after the page's modules have run, so a module that touches `BS` as it loads throws and
  stops the whole bundle. Reach `BS` inside functions, and check it by loading every module with no `BS` defined.
- Chain scene updates as `work = work.catch(() => undefined).then(update)`: after `work.then(update)` one failed
  update stops every later one. A memo of an object's last look forgets the object whose update threw, so it retries.
- Every object name the page looks up comes from one registry in the page, and a test reads the scene file and fails on
  a registered name the scene doesn't hold, so a renamed or missing object fails a test, not a lookup in the app.
- The page reaches an object only through its BS Object Id: `scene.Find("Name")` returns undefined otherwise, and names
  the page looks up are unique in the scene. The SDK's component bridge (`BS.Unity.*`, `GetComponentAsync`,
  `GetComponentsInChildrenAsync`) starts from such an object; its children without an id are reached through it
  (`Transform.Find`, the children lookups), which works in the app, while SDK Play mode returns null for them until its
  scene roots are refilled ([test-in-play-mode](../test-in-play-mode/SKILL.md)). Read what the app has of the bridge at
  boot (the kit's `unityBridgeOf`) and switch effects on and off without it. A colour sent in the same tick as
  `SetActive(true)` lands frames later: wait for the colour call's promise before switching the object on.
- An object switched off in the scene at load never registers its id, and an Animator on it never initializes before
  the page. Anything the page toggles is either left switched on in the scene and switched off by the page as it boots,
  or kept active and hidden by a start-hidden clip, which leaves it registered.
- Pick what shares a thing by what it is ([multiplayer overview](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/multiplayer/overview.md)):
  a synced object for what moves, Sync Loop for what repeats, user state for one player's own values, a one-shot for a
  moment nobody needs later, and space state for what the room must remember: one key per feature (`music.on`, `door.<name>.open`, `chess.game`,
  `santa.startsAt`), read on load so a late joiner picks it up as it stands. Store a start time rather than a running
  state where everyone must agree on when something ends.
- A page starts in the loading screen, so begin there what needs no scene: make the kit's store, fetch saves, start web sound or
  video, and read the room after the kit's `roomJoined`, as a room not joined yet looks empty. Objects, graphs and `wireRoom` wait for
  the app's `WaitForUnityLoaded` ([scene API](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/scene-api.md),
  Waiting for Load; docs/page-package.md has the two steps). A listener for `space-state` added late misses the one
  snapshot a joiner gets, and `SpaceStateGet` on an object's path finds nothing: the kit's store covers both.
- The app's log (`Player.log`, see [test-in-the-app](../test-in-the-app/SKILL.md)), carries the page's `console.log`
  lines (`[Ora JS]`) and the UI bridge's warnings: read it first when something works in Play mode and not in the app.
- Every user-visible warning names the object and the likely cause ("no X object in the scene; check it has a BS Object Id").

## Words in the player's language

Read [words.md](words.md) for language catalogs, plural forms, large-number formatting and fitting translated text.

## Keys and buttons the app already uses

Before binding any key or controller button, in the page or a graph, read [taken-buttons.md](taken-buttons.md): the app
keeps its own use of a button when a world binds it too, so one press does both.

## SDK docs

The SDK's own pages are the source of truth for component fields, limits and APIs; read the page before relying on an API fact here.

- [javascript-api/scene-api.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/scene-api.md)
- [javascript-api/gameobject-api.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/gameobject-api.md)
- [javascript-api/scene-events.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/scene-events.md)
- [javascript-api/user-multiplayer.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/user-multiplayer.md)
- [browser/overview.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/browser/overview.md)
- [components/special.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/special.md)
- [components/rendering.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/rendering.md)
- [visual-scripting/overview.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/visual-scripting/overview.md)
- [visual-scripting/javascript.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/visual-scripting/javascript.md)
- [building-in-unity/tags.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/tags.md)
