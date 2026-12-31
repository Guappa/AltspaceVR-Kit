---
name: start-a-world
description: "Use when creating a new Altspace world (an empty world project) or checking the platform's hard limits: Unity version, SDK registry, URP, layers, upload rules, Quest budgets, object-id limits. Also when a page file 404s once the world is published (web files in a subfolder)."
metadata:
  category: "start"
  sdk-checked: "4.0.50"
  sdk-checked-on: "2026-12-25"
---

# Start a world

Worlds for the relaunched Altspace (SideQuest), built in Unity with the **SideQuest Creator SDK**
(`com.sidequest.creator-sdk`, source repo `SideQuestVR/BanterSDK`). A world is a Unity scene plus a web page
(`Assets/WebRoot/index.html`) whose JavaScript drives the scene through the `BS` API.

## One project per world

Every scene in a Unity project shares the one `Assets/WebRoot/index.html`, so a second scene leaks its scripts into the
first world. A new world is a new Unity project in its own repo: copy the kit's `template/` agent entry files and `.gitignore` into its root, then copy an existing world's
`Packages/manifest.json` and `ProjectSettings/` only after checking its editor and SDK match the SDK's installation page
(below), or create from the Universal 3D template and add the scoped registry below. Never copy the SDK's own folder
into `Packages/`: Package Manager then lists it as Custom and never updates it; the Setup panel offers to replace such
a copy ([installation](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/getting-started/installation.md)).

For the page, use `template/WebRoot/index.html` at `Assets/WebRoot/index.html`; skill sync creates it only when missing.
Its `<html world-asset hide-space-info lang="en">` loads the scene through the bare `world-asset` attribute
([page attributes](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/publishing.md#page-attributes)).
Keep it when editing the page: the kit's checks and Unity build guard enforce it. Place a solid floor below the
arrival point and run the [publishing checks](../publish-a-world/SKILL.md) before the first upload.
Use the synced `page/build.mjs` from `template/page/build.mjs` for the first page build. It calls the kit's `buildPage`;
sync check and CI fail on a missing or stale kit version stamp and warn on missing template parts.

## Hard constraints

- **Unity at exactly the version the SDK's [installation](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/getting-started/installation.md) page names**, with Android +
  Windows build support. Other versions may not load in the app.
- **SDK registry:** add the scoped registry exactly as the SDK's [installation](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/getting-started/installation.md) page gives it, and
  compare its scopes after every SDK update, since they grow with the SDK's dependencies (the Setup panel's SDK version
  item adds the ones a newer SDK needs, from the version the installation page names). The host
  is a CNAME to `custom.bonto.run`; a DNS filter (a Pi-hole) blocks it unless `greenfield-registry.sdq.st` is on its allow list.
- **URP**, Linear color space, Forward on Quest (Vulkan) ([installation](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/getting-started/installation.md)). Keep
  reflection-probe blending and box projection on in every URP asset: the app has them on,
  and a variant stripped in our asset is missing in the app.
- **The Builder uploads `index.html`, `script.js` and the other files directly in `Assets/WebRoot` of the types
  and sizes the SDK's [publishing](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/publishing.md) page lists.** Anything else (folders, other types) works in Play
  mode but not once published; read that page for the name rules too. Keep `ProjectSettings/BSWorldWebFiles.json` in git.
- **Layers are fixed by the client** ([layers](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/layers.md) is the table of which layer is
  clickable, grabbable, walkable, blocking or free to use). A world's own collision matrix is ignored, so a layer can't be
  repurposed for rendering tricks without changing physics; a Visual Scripting graph can still change pairs at runtime
  with `Physics.IgnoreLayerCollision` (a wall that stops objects but not players:
  [make-grabbables-and-seats](../make-grabbables-and-seats/SKILL.md)). A blocker the page switches on (or an object it moves to a blocking layer) shuts
  off teleporting onto an area at runtime.
- **No scene cameras drawing to screen, no Audio Listeners**: the player brings both.
- **Shaders**: URP only; built-in/surface shaders render pink. `Animation` components play Legacy clips;
  `Animator` components play controller states with Generic or Humanoid clips.
- **No custom runtime scripts.** Use an `Animator` controller for page-driven animation, with the page's JS or Visual
  Scripting deciding when it changes. Legacy `Animation` remains suitable for automatic single-clip playback.
  Editor-only scripts (bake guards, merge tools) are fine. Unity's Occlusion Portal needs C# to open and close, so doors
  can't drive one.
- **Quest budget**: the SDK's [performance](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/reference/performance.md) page states the triangle, texture, audio and
  light limits for a world and what Quest draws differently. Bake lighting and probes; mirrors and BS Browsers are
  expensive. See [measure-performance](../measure-performance/SKILL.md) for frame budgets.
- **BS Object Ids per scene are limited.** Past the limit, the page's `scene.Find` silently comes back empty for the
  rest, by id order: whole families of buildings, enemies and the gate vanish with no error. Read the current limit
  from the installed SDK's [BSObjectId docs](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/multiplayer/overview.md#bsobjectid)
  and its build checklist warnings, and keep the scene well under it. Where those state no number, page lookups were
  seen failing past about 5,000 per scene (measured on SDK 4.0.37); keep a scene well under that (4,500 leaves room).
  Add IDs only where the page or an SDK component needs them, and reach a model's parts through its root rather than an id on each part.
  Bounds guards and their count check follow [keep-players-in-bounds](../keep-players-in-bounds/SKILL.md).
- The Builder's checklist is the source of truth before any build; how and when to run it, from code too, is in
  [publish-a-world](../publish-a-world/SKILL.md).

## Work in the world root

After the first `npx --no altspacevr-kit-skills` in `page/`, the world is built only from a fresh session in its root,
`cd <world> && claude` or `cd <world> && codex`; [onboard-a-new-creator](../onboard-a-new-creator/SKILL.md) (First-run
check) says why.

## SDK docs

The SDK's own pages are the source of truth for component fields, limits and APIs; read the page before relying on an API fact here.

- [getting-started/installation.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/getting-started/installation.md)
- [building-in-unity/layers.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/layers.md)
- [reference/performance.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/reference/performance.md)
- [building-in-unity/publishing.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/publishing.md)
- [multiplayer/overview.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/multiplayer/overview.md)
