---
name: start-a-world
description: "Use when creating a new Altspace world, or a template world players clone and decorate in the in-game editor, or checking the platform's hard limits: Unity version, SDK registry, URP, layers, upload rules, Quest budgets, object-id limits."
metadata:
  sdk-checked: "4.0.38"
  sdk-checked-on: "2026-12-09"
---

# Start a world

Worlds for the relaunched Altspace (SideQuest), built in Unity with the **SideQuest Creator SDK**
(`com.sidequest.creator-sdk`, source repo `SideQuestVR/BanterSDK`). A world is a Unity scene plus a web page
(`Assets/WebRoot/index.html`) whose JavaScript drives the scene through the `BS` API.

## One project per world

Every scene in a Unity project shares the one `Assets/WebRoot/index.html`, so a second scene leaks its scripts into the
first world. A new world is a new Unity project in its own repo: copy the kit's `template/` into it, then copy an existing world's
`Packages/manifest.json` and `ProjectSettings/`, or create from the Universal 3D template and add the scoped registry below.

## Hard constraints

- **Unity at exactly the version the SDK's [installation](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/getting-started/installation.md) page names**, with Android +
  Windows build support. Other versions may not load in the app.
- **SDK registry** ([installation](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/getting-started/installation.md)): scoped registry `https://greenfield-registry.sdq.st` (scopes `com.sidequest.*`, `com.basis.*`). The host
  is a CNAME to `custom.bonto.run`; a DNS filter (a Pi-hole) blocks it unless `greenfield-registry.sdq.st` is on its allow list.
- **URP**, Linear color space, Forward on Quest (Vulkan), at the URP version the SDK's installation page names. Keep
  reflection-probe blending and box projection on in every URP asset: the app has them on,
  and a variant stripped in our asset is missing in the app.
- **The World Builder uploads `index.html`, `script.js` and the other files directly in `Assets/WebRoot` of the types
  and sizes the SDK's [publishing](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/publishing.md) page lists.** Anything else (folders, other types) works in Play
  mode but not once published; read that page for the name rules too. Keep `ProjectSettings/BSWorldWebFiles.json` in git.
- **Layers are fixed by the client** ([layers](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/layers.md) is the table of which layer is
  clickable, grabbable, walkable, blocking or free to use). A world's own collision matrix is ignored, so a layer can't be
  repurposed for rendering tricks without changing physics; a Visual Scripting graph can still change pairs at runtime
  with `Physics.IgnoreLayerCollision`. A blocker the page switches on (or an object it moves to a blocking layer) shuts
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
- **About 5,000 BS Object Ids per scene.** Past roughly that many page-visible objects (on at load, with an id), the
  page's `scene.Find` silently comes back empty for the rest, by id order: whole families of buildings, enemies and the
  gate vanish with no error (measured on SDK 4.0.37), and the docs don't state it. Keep a scene well under it (4,500 leaves room); give an id only
  to what the page drives, and reach a model's parts through its root rather than an id on each part.
- The Builder's checklist ([builder](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/builder.md)) is the source of truth before any build; fix what it lists. It runs
  from code too: `BS.SDKEditor.BuildChecks.BuildChecklist.Run(scenePath, null, false)` returns its issues and a
  `Summary` ("All checks passed"). Run it on the saved world scene after every Build Scene and before reporting work
  done or committing it.

## A world players clone and decorate

A template world is a base that players clone and furnish with Altspace's in-game editor. The editor isn't in the SDK
docs yet; check [altvr.app/docs](https://altvr.app/docs/) and the app itself for anything below that the plan relies on.

- **Ship a shell.** Terrain, walls, floors, stairs, doors, water and big scenery; no furniture, props or decoration,
  which players bring. Leave open floor and wall where building is expected, and keep floors level and walkable so a
  placed object sits flat.
- **Match the light to the editor's objects.** They draw at one full brightness with no shadows, even in dark places
  (measured on SDK 4.0.38). Light the world to sit beside them: bright and even everywhere, interiors and caves
  included, shade kept shallow, no realtime lights ([bake-lighting](../bake-lighting/SKILL.md)).
- **Leave most of the frame to what players add.** Placed objects and avatars share the device's budget, so the shell
  aims well under the [performance](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/reference/performance.md)
  limits in draw calls and triangles; set the template's own targets before building and measure every view against
  them ([measure-performance](../measure-performance/SKILL.md)).
- **Check in the app before writing the page:** whether a cloned world keeps the template's page script (synced doors,
  sounds, effects) and any limit on placed objects. Plan the shell so it still works if a clone drops the script.
- Preview the look before Unity with editor-style objects in the concept blockout
  ([block-out-a-concept](../block-out-a-concept/SKILL.md)): drawn unlit, they show at once whether the world's light
  matches them.

## SDK docs

The SDK's own pages are the source of truth for component fields, limits and APIs; read the page before relying on an API fact here.

- [getting-started/installation.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/getting-started/installation.md)
- [building-in-unity/layers.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/layers.md)
- [reference/performance.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/reference/performance.md)
- [building-in-unity/publishing.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/publishing.md)
