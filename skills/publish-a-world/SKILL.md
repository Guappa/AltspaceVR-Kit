---
name: publish-a-world
description: "Use before building or uploading a world (is it ready to upload, wrap it up so I can upload): Builder checklist, baked-light checks, asset uploads on altvr.app, caching, choosing the target world and the pre-release gate. Also when players fall forever, the world loads empty or the scene does not load: world-asset and spawn-floor checks. Also a board showing what is new in this version (patch notes), release status display, update notices and telling players in the room a new version is up."
metadata:
  category: "testing"
  sdk-checked: "4.0.50"
  sdk-checked-on: "2026-12-25"
---

# Publish a world

## Publishing

- `Assets/WebRoot/index.html` must carry `world-asset` on `<html>`, bare for this world's scene or an absolute HTTPS
  URL for the live original ([page attributes](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/publishing.md#page-attributes)).
  The page build, `npx --no -- altspacevr-kit-skills --check`, world CI and Unity's `WorldAssetBuildGuard` enforce it.
  Plain skill sync warns about an invalid existing page and never replaces it. If the scene doesn't load, check this
  before rebuilding geometry; the SDK's [troubleshooting](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/reference/troubleshooting.md)
  covers the "made nothing within about 30 seconds" message.
- Before upload, run **Tools > AltspaceVR-Kit > Check spawn floors**, or
  `AltspaceVRKit.SceneChecks.SpawnFloorCheck.Report()`, on the saved world scene. The read-only check casts down from
  every active SDK Spawn and any authored Scene Settings `SpawnPoint`, or the origin if neither is set. Each needs an
  enabled non-trigger collider on a standable layer within 0.5 m below it; the Unity build guard fails otherwise.
  A Spawn's random radius and `SpawnPoint` set by page script cannot be verified here: test those arrivals and Respawn
  in the app. Follow the SDK's [Spawn](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/player-setup.md#spawn)
  and [Scene Settings](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/scene-settings.md) guidance.
  The installed SDK's `BSSettings` may expose no authored spawn field; in that version the check uses Spawn objects
  or the origin, while the runtime `BSSceneSettings.SpawnPoint` still requires an app test.
- To keep copied assets following the live original, set `liveHost: "https://<world>.worldspace.host"` in `buildPage`.
  It writes that absolute `world-asset`, the live `script.js` URL and `<base href>`, retaining snippet sections and
  other content. With the option omitted, the template stays bare. Scene and scripts ship as a pair: a clone gets both
  from the live host, so publish compatible scene and page changes together. **Needs an app test:** loading world-asset
  from another host, and whether a clone's own editor placements survive. Do not promise either from a local build.
- After every build and Play run, the agent runs the audits and explains the findings as WORLD.md requires;
  [drive-unity-with-mcp](../drive-unity-with-mcp/SKILL.md) owns the console method. The new audits never block a build.
- The lighting guards stop a build whose lightmaps came from a baker other than the world's, or no longer match the scene
  (something baked was moved, added or removed since the bake): finish the moves, bake the whole scene once, check it,
  then build ([light-a-world](../light-a-world/SKILL.md) has the guards and their off switch). An agent's build call is
  refused too while the saved scene hasn't had `KitRuleReport.Report()` since its last save.

Build and upload go through the Builder window, signed in with the user's SideQuest account (https://altvr.app/link).
Uploading publishes to the world's `https://<address>.<world host>` (the address the Builder shows): confirm with the user before every upload. New
worlds start Private; changing who can join is done on altvr.app and is the user's call. Assets the page loads (music as .mp3, .ogg or .wav, images, JSON) go in `Assets/WebRoot` and the Builder uploads them (Upload web files for page-only changes). altvr.app's Edit world > Assets is for deleting files or for uploads made outside the Builder; a Builder upload replaces a same-named file uploaded there.
- The Assets list shows only the first 20 files in reverse name order and has no next page: delete old files before
  uploading new ones that sort after them, or the old ones drop out of reach. Stay on the page until an upload's files
  are listed; leaving early drops the rest.
- The host caches a missing file's 404 for a while (the SDK's [troubleshooting](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/reference/troubleshooting.md) page says how long; the page and script are never cached): check an upload only after it has finished, and with a query on the address (the kit's `pageFile` adds a `visit` one, so the game never reads a plain
  address).
- The [build checklist](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/builder.md#the-build-checklist)
  is the source of truth before any build; fix blockers and account for each warning. For a call from code, read the installed SDK's method
  signature rather than copying one between versions. Run it on the saved world scene after every scene change or
  Build Scene, before reporting work done or committing it, and before a build.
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
- If the sign-in indicator disagrees with the available worlds, reopen just the Builder and have the creator
  verify the account. Never substitute a world by name or list position.
- Before a page upload, log the kit's optional `bundleStampReport("Assets/WebRoot/script.js")`
  (`altspacevr-kit/checks/bundle-stamp`): it names a bundle without the build banner and its stamp
  ([write-the-page-script](../write-the-page-script/SKILL.md) owns the banner). Without one, a copy of the old page a
  player still runs from cache can't learn it is stale, keeps hosting and takes requests meant for the new one.
- For page changes, compare the page's referenced local files with the Builder confirmation's upload list and
  review skipped files in the log. Follow [What gets uploaded](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/publishing.md#what-gets-uploaded)
  for the installed SDK. If a required file is missing from the list, verify the intended copy is already hosted
  or stop. A local deletion doesn't prove the hosted file is gone.

## What shipped

- Keep each platform's report and log before another run replaces them. Record the saved scene, platform, final
  result, error and warning counts and a short first error together. A success with errors isn't a clean build.
  Match each output to this run by path, time and hash. On a timeout or warning, check the original command,
  log and output. If completion is unclear, report it as unknown and don't retry.
- Record the destination and upload outcome separately. Compare the hosted page and the files it actually requests
  (including query strings) with the intended files by content or hash. Keep relevant cache headers. A page-only
  upload doesn't rebuild the scene.
- Check [publishing](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/publishing.md) for
  scene caching. Rejoin and verify [what each client loaded](../test-in-the-app/SKILL.md) before calling the
  change live. Don't upload again to diagnose a stale copy.

## The pre-release gate

A release that players will see passes these in order, each pass or fail, and stops at the first fail; store platforms
fail apps most on frame rate and comfort
([common review failures](https://developers.meta.com/horizon/resources/publish-common-vrc-failures/)), and a world is
no different:

1. The build checklist, page-attribute check and spawn-floor check pass on the saved world scene (Publishing, above).
2. Every error and warning in the console is accounted for ([test-in-play-mode](../test-in-play-mode/SKILL.md)).
3. The page's QA hooks print `[QA] DONE` with no `[QA] FAIL` in the uploaded test world
   ([test-in-the-app](../test-in-the-app/SKILL.md)).
4. The multiplayer test matrix passes ([test-multiplayer-locally](../test-multiplayer-locally/SKILL.md)).
5. A Quest 3 or 3S holds its frame rate with no stale frames in the busiest moments
   ([measure-performance](../measure-performance/SKILL.md)).
6. The comfort pass holds ([design-for-comfort-and-access](../design-for-comfort-and-access/SKILL.md)).
7. The volumes are comfortable with the app's sliders untouched ([make-sounds](../make-sounds/SKILL.md)).
8. The destination world and its visibility are confirmed with the creator, with the patch notes.

## Release status on a page board

Use `releaseStatusDisplay({ version, notes, words, status })` (features) for the page-texture form of the existing
version board. It reads the same `versionStatus` as the update notice, showing the loaded version and notes while
current, then the world's rejoin/after-game/scene-behind message. It never reloads the room or invents a second update
poller. `pageReleaseStatus` (ui) is the DOM part; words are plain text and changed status is a polite live region.
Dispose a display to unsubscribe; dispose the shared status only after its last display/notice is removed.
An update notice offers to keep playing only while `status.playsOn()`: a raised `compatibility` leaves the old page
watching, so its notice offers only a rejoin. Raise the number only when an old page would misread shared or saved
data or rules (the kit's `docs/page-package.md`, Each build knows itself).
Check current, compatible update during play, incompatible update, scene mismatch and disposal. Test builds show
the release whose notes they preview. This is page-owned release content; no native scene component owns it.


## SDK docs

The SDK's own pages are the source of truth for component fields, limits and APIs; read the page before relying on an API fact here.

- [building-in-unity/publishing.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/publishing.md)
- [building-in-unity/builder.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/builder.md)
- [reference/troubleshooting.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/reference/troubleshooting.md)
- [components/player-setup.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/player-setup.md#spawn)
- [javascript-api/scene-settings.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/scene-settings.md)
