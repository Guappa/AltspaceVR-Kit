---
name: publish-a-world
description: "Use before building or uploading a world: Builder checklist, baked-light checks, asset uploads on altvr.app, caching and choosing the right target world."
metadata:
  sdk-checked: "4.0.37"
  sdk-checked-on: "2026-12-08"
---

# Publish a world

## Publishing

Build and upload go through the Builder window, signed in with the user's SideQuest account (https://altvr.app/link).
Uploading publishes to the world's `https://<address>.<world host>` (the address the Builder shows): confirm with the user before every upload. New
worlds start Private; changing who can join is done on altvr.app and is the user's call. Assets the page loads (music as .mp3, .ogg or .wav, images, JSON) go in `Assets/WebRoot` and the World Builder uploads them (Upload web files for page-only changes). altvr.app's Edit world > Assets is for deleting files or for uploads made outside the Builder; a Builder upload replaces a same-named file uploaded there.
- The Assets list shows only the first 20 files in reverse name order and has no next page: delete old files before
  uploading new ones that sort after them, or the old ones drop out of reach. Stay on the page until an upload's files
  are listed; leaving early drops the rest.
- The host caches a missing file's 404 for a while (the SDK's [troubleshooting](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/reference/troubleshooting.md) page says how long; the page and script are never cached): check an upload only after it has finished, and with a query on the address (the kit's `pageFile` adds a `visit` one, so the game never reads a plain
  address).
- Save the scene immediately before starting a build. With unsaved changes (a bake leaves the scene dirty) the Builder
  opens a modal save prompt that blocks the editor: every UnityMCP call then times out with "ping not answered", and
  nothing moves until someone clicks it. The checklist itself takes a few seconds, so a build that has stalled longer than
  that is waiting on a dialog. Even with the scene saved, Build & upload opens a confirmation (Build anyway when issues remain) that someone has to click. After a scene upload the app may keep its copy of the scene for a few minutes (the SDK's [publishing](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/publishing.md) page): wait, then rejoin.
- Before a build, every enabled light set to Baked must report itself baked (`Light.bakingOutput.isBaked`) in the scene
  as reopened from disk: one that doesn't ships as a live light on Quest. Right after a bake every light reads baked in
  memory even when the saved scene won't keep it. A light inside a prefab instance never keeps it (Bakery's lighting
  data doesn't reach it), so a prop lamp's Unity light stays switched off and its Bakery light alone bakes it.
  Rebuilding or recreating lights clears the marking too; rebake after.
- Before confirming, read the Builder's selected world and check its id, slug and space URL, not only its name. The slug
  (the world's web address) can be changed on altvr.app.

## SDK docs

The SDK's own pages are the source of truth for component fields, limits and APIs; read the page before relying on an API fact here.

- [building-in-unity/publishing.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/publishing.md)
- [building-in-unity/builder.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/builder.md)
- [reference/troubleshooting.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/reference/troubleshooting.md)
