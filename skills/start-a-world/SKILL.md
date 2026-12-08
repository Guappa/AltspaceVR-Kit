---
name: start-a-world
description: "Use when creating a new Altspace world or checking the platform's hard limits: Unity version, SDK registry, URP, layers, upload rules, Quest budgets, object-id limits."
metadata:
  sdk-checked: "4.0.37"
  sdk-checked-on: "2026-12-08"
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

- **Unity 6000.3.21f1 exactly**, with Android + Windows build support. Other versions may not load in the app; 6000.4 is
  unsupported.
- **SDK registry**: scoped registry `https://greenfield-registry.sdq.st` (scopes `com.sidequest.*`, `com.basis.*`). The host
  is a CNAME to `custom.bonto.run`; a DNS filter (a Pi-hole) blocks it unless `greenfield-registry.sdq.st` is on its allow list.
- **URP**, Linear color space, Forward on Quest (Vulkan), at the URP version the SDK's installation page names. Keep
  reflection-probe blending and box projection on in every URP asset: the app has them on,
  and a variant stripped in our asset is missing in the app.
- **The World Builder uploads `index.html`, `script.js` and every other file directly in `Assets/WebRoot` of type .html, .js, .css, .json, .png, .jpg, .jpeg, .webp, .ico, .mp3, .ogg or .wav (50 MB each at most).** Folders, other types (.gif, .svg, fonts, video) and module imports of files other than `script.js` work in Play mode but not once published. Capitals make no difference and `_` matches any character, so `tile_1.png` and `tile-1.png` collide. Keep `ProjectSettings/BSWorldWebFiles.json` in git.
- **Layers are fixed by the client.** Clickable = UI (5) or Menu (22). Grabbable = 20 (or UserLayer8 = 12); in Play mode only 20 can be grabbed. Don't use 23/24
  or 25+. A world's own collision matrix is ignored, so a layer can't be repurposed for rendering tricks without changing
  physics. A Visual Scripting graph can still change pairs at runtime with `Physics.IgnoreLayerCollision`; they reset when the world unloads. Ignore Raycast (2) suits trigger volumes that pointer and teleport rays must pass through. A collider on
  UserLayer9–15 (13–19), Grabbable or Invisible (21) stops the teleport line with a red cross, so a blocker the page
  switches on (or an object it moves to such a layer) shuts off teleporting onto an area at runtime; the SDK's
  `Docs/building-in-unity/layers.md` has the full table of what each layer allows.
- **No scene cameras drawing to screen, no Audio Listeners**: the player brings both.
- **Shaders**: URP only; built-in/surface shaders render pink. `Animation` components play Legacy clips;
  `Animator` components play controller states with Generic or Humanoid clips.
- **No custom runtime scripts.** Use an `Animator` controller for page-driven animation, with the page's JS or Visual
  Scripting deciding when it changes. Legacy `Animation` remains suitable for automatic single-clip playback.
  Editor-only scripts (bake guards, merge tools) are fine. Unity's Occlusion Portal needs C# to open and close, so doors
  can't drive one.
- **Quest budget**: about 1M triangles and 1024 MB textures per world, Android textures at most 2048 px and compressed,
  audio over 10 s compressed (see performance.md's Audio before streaming it). Quest: max 4 extra lights per object, only the main directional light casts
  (hard) shadows, realtime reflection probes don't update. Bake lighting and probes. Mirrors and BS Browsers are expensive.
  See [measure-performance](../measure-performance/SKILL.md) for frame budgets.
- **About 5,000 BS Object Ids per scene.** Past roughly that many page-visible objects (on at load, with an id), the
  page's `scene.Find` silently comes back empty for the rest, by id order: whole families of buildings, enemies and the
  gate vanish with no error. Measured, not documented. Keep a scene well under it (4,500 leaves room); give an id only
  to what the page drives, and reach a model's parts through its root rather than an id on each part.
- The Builder's checklist (Creator SDK > Builder) is the source of truth before any build; fix what it lists. It runs
  from code too: `BS.SDKEditor.BuildChecks.BuildChecklist.Run(scenePath, null, false)` returns its issues and a
  `Summary` ("All checks passed"). Run it on the saved world scene after every Build Scene and before reporting work
  done or committing it.

## SDK docs

The SDK's own pages are the source of truth for component fields, limits and APIs; read the page before relying on an API fact here.

- [getting-started/installation.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/getting-started/installation.md)
- [building-in-unity/layers.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/layers.md)
- [reference/performance.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/reference/performance.md)
- [building-in-unity/publishing.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/publishing.md)
