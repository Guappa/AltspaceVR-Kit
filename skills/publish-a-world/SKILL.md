---
name: publish-a-world
description: "Use before building or uploading a world (is it ready to upload): Builder checklist, baked-light checks, asset uploads on altvr.app, caching, choosing the right target world, and the pre-release gate a release passes first. Also a board in the world showing what's new in this version (patch notes), and telling players in the room a new version is up."
metadata:
  category: "testing"
  sdk-checked: "4.0.45"
  sdk-checked-on: "2026-12-11"
---

# Publish a world

## Publishing

Build and upload go through the Builder window, signed in with the user's SideQuest account (https://altvr.app/link).
Uploading publishes to the world's `https://<address>.<world host>` (the address the Builder shows): confirm with the user before every upload. New
worlds start Private; changing who can join is done on altvr.app and is the user's call. Assets the page loads (music as .mp3, .ogg or .wav, images, JSON) go in `Assets/WebRoot` and the Builder uploads them (Upload web files for page-only changes). altvr.app's Edit world > Assets is for deleting files or for uploads made outside the Builder; a Builder upload replaces a same-named file uploaded there.
- The Assets list shows only the first 20 files in reverse name order and has no next page: delete old files before
  uploading new ones that sort after them, or the old ones drop out of reach. Stay on the page until an upload's files
  are listed; leaving early drops the rest.
- The host caches a missing file's 404 for a while (the SDK's [troubleshooting](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/reference/troubleshooting.md) page says how long; the page and script are never cached): check an upload only after it has finished, and with a query on the address (the kit's `pageFile` adds a `visit` one, so the game never reads a plain
  address).
- The build checklist ([builder](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/builder.md)) is
  the source of truth before any build; fix what it lists. It runs from code too:
  `BS.SDKEditor.BuildChecks.BuildChecklist.Run(scenePath, null, forBuild)` (null targets for the default platforms;
  measured on SDK 4.0.44) returns a `BuildChecklistResult` (`Issues`, `Blockers`, `Summary`, which reads "All checks
  passed"); read the method in the installed SDK after an SDK update. Run it on the saved world scene after every scene change or Build Scene, before reporting work done or
  committing it, and before a build.
- A Builder build can leave the editor's quality settings stripped: only the PC level, no Mobile level for Android and
  no per-platform defaults. The Setup panel then warns "doesn't render with URP everywhere" (Android: no active quality
  level), and the next project save writes the stripped copy over `ProjectSettings/QualitySettings.asset`. The file on
  disk stays right until then: restart Unity to reload it, and never commit a QualitySettings diff that drops the
  Mobile level. Toggling a Player Setting and saving assets count as that save, so after a build restart Unity before
  either, and before entering Play mode.
- Save the scene immediately before starting a build. With unsaved changes (a bake leaves the scene dirty) the Builder
  opens a modal save prompt that blocks the editor: every UnityMCP call then times out with "ping not answered", and
  nothing moves until someone clicks it. The checklist itself takes a few seconds, so a build that has stalled longer than
  that is waiting on a dialog. Even with the scene saved, Build & upload opens a confirmation (Build anyway when issues remain) that someone has to click. After a scene upload the app may keep its copy of the scene for a few minutes (the SDK's [publishing](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/publishing.md) page): wait, then rejoin.
- Before a build, every enabled light set to Baked must report itself baked (`Light.bakingOutput.isBaked`) in the scene
  as reopened from disk: one that doesn't ships as a live light on Quest. Right after a bake every light reads baked in
  memory even when the saved scene won't keep it. A light inside a prefab instance never keeps it (Bakery's lighting
  data doesn't reach it), so a prop lamp's Unity light stays switched off and its Bakery light alone bakes it.
  Rebuilding or recreating lights clears the marking too; rebake after.
- Before confirming, check the selected world's ID, slug, space URL and current visibility, not only its name or what
  was true on the last upload. If the destination or visibility has changed, stop and confirm it with the creator.
- Before a page upload, log the kit's optional `bundleStampReport("Assets/WebRoot/script.js")`
  (`altspacevr-kit/checks/bundle-stamp`): it names a bundle without the build banner and its stamp
  ([write-the-page-script](../write-the-page-script/SKILL.md) owns the banner). Without one, a copy of the old page a
  player still runs from cache can't learn it is stale, keeps hosting and takes requests meant for the new one.
- For page changes, compare the page's referenced local files with the Builder confirmation's upload list and
  review skipped files in the log. Follow [What gets uploaded](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/publishing.md#what-gets-uploaded)
  for the installed SDK. A file loading in Play Mode or existing on disk is not proof the Builder will publish it.
- If an editor call times out or returns a warning after dispatch, inspect the original command, Builder log and
  output before retrying. Record the saved scene and build result, then the destination and upload result separately.
  Verify the published page or changed behaviour in the app; do not report an upload or a device pass from a local
  bundle alone, or a scene rebuild from a page-only upload. For stale page assets, check the exact URLs the page
  requests (including query strings) and compare their contents with the intended files. Report cache headers when
  they help explain a mismatch, rather than assuming a fresh page means every asset is fresh.

## The pre-release gate

A release that players will see passes these in order, each pass or fail, and stops at the first fail; store platforms
fail apps most on frame rate and comfort
([common review failures](https://developers.meta.com/horizon/resources/publish-common-vrc-failures/)), and a world is
no different:

1. The build checklist is clean on the saved world scene (Publishing, above).
2. Every error and warning in the console is accounted for ([test-in-play-mode](../test-in-play-mode/SKILL.md)).
3. The page's QA hooks print `[QA] DONE` with no `[QA] FAIL` in the uploaded test world
   ([test-in-the-app](../test-in-the-app/SKILL.md)).
4. The multiplayer test matrix passes ([test-multiplayer-locally](../test-multiplayer-locally/SKILL.md)).
5. A Quest 2 holds its frame rate with no stale frames in the busiest moments
   ([measure-performance](../measure-performance/SKILL.md)).
6. The comfort pass holds ([design-for-comfort-and-access](../design-for-comfort-and-access/SKILL.md)).
7. The destination world and its visibility are confirmed with the creator, with the patch notes.

## SDK docs

The SDK's own pages are the source of truth for component fields, limits and APIs; read the page before relying on an API fact here.

- [building-in-unity/publishing.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/publishing.md)
- [building-in-unity/builder.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/builder.md)
- [reference/troubleshooting.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/reference/troubleshooting.md)
