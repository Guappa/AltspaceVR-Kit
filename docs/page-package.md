# The page package

The shared code under every world's page script: a SideQuest world's page is TypeScript bundled into one script the app
loads, and most of what it needs is the same from world to world. The kit holds that part, and the checks each world
runs, so a world keeps only its own tables, its look and its rules.

This file is the tour of that page package. The kit is also what a creator's agent builds a world with: the skills in
`skills/`, the world template in `template/` and the tools in `tools/`, all mapped in [AGENTS.md](../AGENTS.md).

## Areas

Each area imports only the ones below it, and Biome fails the lint on an import that points the other way.

| Import | Holds | May import |
| --- | --- | --- |
| `altspacevr-kit/math` | Plain maths every page computes alike: vector and quaternion maths, readers for numbers off the wire, a seeded random, fades eased at a capped rate, wall-clock cycles that put every page at the same moment, a day's shared seed, timelines of cues from one start, an aim filter for a shaking laser, big numbers named by scale (12.5M, 1.23e45), unbiased crypto picks and shuffles, hashes, and deterministic 2D circle physics in whole numbers. No SDK. | nothing |
| `altspacevr-kit/sdk` | With `ui`, the only code that touches `BS.*`: the app's type declarations, the space-state store and its key limits, which player this page is, settings kept on the device, presence in a trigger zone, one-shot parsing, whether the local player owns the world, what the app has of the undocumented component bridge (renderer colours, particle stop and play), pools of scene-built effects and sounds, areas that change how the player moves, and the reader of the objects Unity's scene export marks. | `math` |
| `altspacevr-kit/ui` | Everything a world draws on a panel or the radial menu, in one theme: panels, cards, titles, read-outs, buttons, toggles, sliders, offer cards, menus of them, boards and radial options; and the world's words in the player's language. | `math`, `sdk` |
| `altspacevr-kit/net` | Progress players share with no host, host election over the newest build in the room, silence takeover, the alive stamp and the empty-room reset, updates while people play, the snapshot link and its phase beat, a schema that packs, reads and checks what a snapshot carries, requests that resend until answered, are capped per sender and say whether the world's owner sent them, the host's guard over the keys it owns, and deterministic sessions: one page plays, the rest replay its inputs. | `math`, `sdk` |
| `altspacevr-kit/features` | Features many worlds share: version boards, HTML screens on the world's browser texture, the score server link, play credits and dealt secrets on it, arcade stations, the drop-and-merge template, tables of seated players taking turns with hands sealed by their host, mounts one player rides at a time, the room's look switched between presets and faded by a graph, controller and keyboard input as named intents, shows and rides played from one shared start, each player's own comfort choices, XP rewards, and objects shown only to the world's owner or a room's admins, or only in some instances. | `math`, `sdk`, `ui`, `net` |
| `altspacevr-kit/checks/*` | The shared Biome config, the style rules, the boot check, the jscpd base and a CI template. | |

Nothing in the kit names a world or a world's things; the world passes in what is its own. A game that needs a host, say:

```ts
import { guardOwned, watchForUpdates, wireBuilds, wireObjectHost, wireRequests, wireSnapshots } from "altspacevr-kit/net";
import { createStore, sharedStateAvailable } from "altspacevr-kit/sdk";

const store = createStore(scene);
const link = wireSnapshots(scene, game, { tag: "game-snapshot", read: readGameSnapshot });
const channel = { tag: "game", read: readGameRequest, answered: requestServed };
const requests = wireRequests(scene, game, channel, { heartbeat: link });
store.shared = await sharedStateAvailable(scene, "game.host", "the board and the score");
const owned = guardOwned(store, game, [{ path: "game.score", feature: "Score", current: () => game.score }]);
const builds = await wireBuilds(store, game, { buildsPath: "game.builds", build: GAME_BUILD });
await wireObjectHost(scene, store, game, builds, { objectId: "game-host" });
watchForUpdates(game, builds, { scriptUrl: new URL("script.js", location.href).href, onUpdate: showUpdateNotice });
```

`game` is the world's `HostedRoom`: who hosts, whether this page only watches, who is in the room. Its `me()` returns
`localPlayer(scene)?.uid`, which finds this page's player in the room's list when the app's `localUser` carries only a
session id or the not-joined placeholder, and is undefined until the app names the player. The host writes the
keys it owns through `owned.write`, so the guard tells its own writes from anyone else's, and calls
`link.beat({ id, elapsedSeconds })` between rounds, which `phaseElapsed(link.heardPhase(), id, Date.now())` reads back on
every page whatever its clock says. Beat about once a second: a newer build counts a beat as the game it could carry on
only for 2.5 s after it, so a world that beats slower leaves a newer joiner waiting for a snapshot or the old host's
handover. A host that leaves and comes back while another runs the game follows that one at its first beat. When a
connection hangs long enough for the room to elect another host, the page that was cut off gives the game up once it
hears the new host for 6 s. A host missing from the others' player list for a few seconds may never notice, so the new
host gives the game back after hearing it for 12 s. The host that goes on writes its `guardOwned` records again.
Whenever a page stops hosting, its store's watchers get the room's values again. Giving up after a hang takes a beat
or snapshot at least every 3 s, and records written through `owned.write`: a plain `store.write` the cut-off page made
late stands over the new host's value.

Most games need no host: `skills/share-state-and-sessions/SKILL.md`, Who runs a game, has the order to try. For one that
does, everything that takes a `HostedRoom` reads its `host` and `isHost()`, whoever sets it. First choice first:

| Who runs the room | Fits | What it leaves to the world |
| --- | --- | --- |
| The match's host, `wireMatchHost(scene, store, game, builds)` | A world set up as a matchmade game ([Matches](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/matches.md)). While the host is away or only watches, the lowest player id present stands in | A page that freezes keeps the role. Outside a match nobody hosts, so an open world or a Play test calls `wireObjectHost` where `scene.GetMatch()` finds no match |
| The owner of a hidden synced object, `wireObjectHost(scene, store, game, builds, { objectId })` | Any world. The app passes the object on when its owner leaves ([who owns it](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/multiplayer/overview.md#who-owns-it)), and the next in line asks for it once the owner's page has been silent for about 6 s | A game left behind in space state (`wireAliveStamp` and `roomWasEmpty` tell). A newer build doesn't take the role from an older one that can still follow the room |
| The kit's vote, `wireRoom` | A world where a newer build must take over from an older one, or one already on it | Nothing: it hands over before leaving, lets the newest build host and resets a game left behind |

Call one of the three, once. `wireTables` runs the election for each of its tables whichever the world picks. Two players
in the SDK's local multiplayer played each case with `wireObjectHost` twice, and one host was left every time:

| The host | What the other player and the room saw |
| --- | --- |
| Leaves and comes back after 15 s | The other hosts within about 3 s and keeps the role |
| Page freezes for 20 s | The other hosts after about 6.5 s, and the woken page follows |
| Page freezes for 4 s | The other hosts about 2 s after it wakes, as a page back from a stall waits 3 s before it hosts again |
| Connection drops for 10 s | The other hosts after about 1 s. The page cut off can't tell, so it runs its own game until about 1 s after it is back; what it changed meanwhile is dropped |

**Needs an app test:** both native hosts in the app, on a headset and with lag, and `wireMatchHost` in a real match.

Progress players make together needs none of them. `wireSharedProgress(scene, store, { path, feature, rules, onChange })`
gives each named value a rule (`highest`, `lowest` or `total`) that every page merges by, and `startOver()` begins a new
round, which outranks anything written in the one before. It waits for the room's values before it reads or writes. A page
that hears a value behind its own writes its own back within a second. `skills/share-state-and-sessions/shared-progress.md`
says what it fits and what it doesn't.

A page runs from the loading screen on, and the app hands it the room's values once, before the world has loaded. A store
made after that starts from the app's own copy of them, so a page that starts late, or on a slow device, misses nothing.
A world can therefore start in two steps:

1. From `bs-loaded`: make the store, ask the world's server for saves, start a web page's sound or video, and after
   `roomJoined(scene)` read what the room holds. Until then the room answers as an empty one does. It resolves
   to false, with a console line, when the room can't be joined within 20 s of the world loading: the page then plays on
   without sharing.
2. After the app's own `await scene.WaitForUnityLoaded()`: whatever touches the scene's objects or graphs, or runs the
   game (`wireRoom`, the features). Read a shared value again here, as others may have changed it meanwhile; the store has
   it, so that costs no wait.

```ts
window.addEventListener("bs-loaded", async () => {
  const scene = BS.Scene.GetInstance();
  const store = createStore(scene);
  const saves = loadSaves();
  store.shared = (await roomJoined(scene)) && (await sharedStateAvailable(scene, "game.host", "the board and the score"));
  startMusic(await store.read("game.track", "Music"));
  await scene.WaitForUnityLoaded();
  await startWorld(scene, store, await saves);
});
```

All three hosts wait by themselves until the player is in the room, so a page that calls one from the loading screen neither
runs a second game beside the room's host, nor resets the game, nor takes the role from a host that is well. They wait for
nothing once the player is in, and up to a second after the player gets into an empty room. `wireTables` and
`wireAreaTravel` share that wait. When the room can't be joined within those 20 s, the page goes on with a console line, and a
player who gets in later than that can still end up beside the room's host. Await the call before reading who hosts.
**Needs an app test:** that wait, on a slow join.

A watcher added after the room was handed over is still told once, as not live, what its key holds.
The world's own download takes as long as before; what the page fetches no longer waits for it. **Needs an app test:**
sound started in the loading screen, and the order of the two steps on a headset.

`sharedStateAvailable` asks again for up to 20 s while the page is still joining, and answers no at once where nothing
holds shared state, as in Play mode alone. A page that goes on without shared state runs its own game for the visit.

After applying a map change, call `room.deferSilence()` so delayed messages get a fresh silence grace. Long frame stalls
and pending store writes get that grace automatically. Rate-limited writes retry with the latest queued value per key;
owned writes stop when this page loses the host role.

The store refuses a write whose key, or any member name of the object written, breaks the app's key limits
(`STATE_KEY_LIMITS`, from the SDK's scene API page: the length of a dotted part, tighter for characters the app
encodes, of the whole key and the number of parts, and no empty part), warning once per key with the part at fault,
so Play mode catches what the app would refuse with `invalid_path`. `stateWriteProblem(path, value)` is the same check
for a test. A part built from a player's id or a name goes through `keyPart(text)`, which keeps text that fits and
turns longer text, or text with a dot, into the same short hash on every page; the value carries the original:

```ts
import { keyPart } from "altspacevr-kit/sdk";

await store.write(`game.progress.${keyPart(uid)}`, { uid, progress }, "Progress");
```

A world's menus and boards are the SDK's own [UI Panel](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/ui-system.md)
and [UI Kit](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/ui-kit.md), used directly.
`altspacevr-kit/ui` draws with those same controls and adds what they leave to the world: words fitted to a painted face,
values kept on the device, menus that circle a spot, radial slots that never clash. Use it for those, beside controls of
the world's own. A world that wants every panel to come from `altspacevr-kit/ui`, so one theme covers them all, can add
the optional style rule `constructsUi` to its test: it names each `new BS.UI...` and `new BS.WorldOption` outside it.
Each primitive takes a `Theme` (colours, the type step per role, card padding and radii, spacing, sizes, fades):
`DEFAULT_THEME`, or `themeWith({ colours: { ink: "rgb(20, 40, 60)" } })` for a world that asks for its own look, and
`styles` on a single call for one control. Panels take no CSS transitions, so a card, a button or a row fades by a
handful of opacity steps (the theme's `fades`), and a fade cut short turns round from where it got to. A menu that
serves a spot orbits the spot's centre and faces every viewer (`spotMenu(holder).place({ centre, home })`), so it reads
and takes presses from any side; a world opts one out with `spotMenu(holder, { orbit: false })`. The radial menu
hands out the app's two slots in the order options are added, an owner-only option waits for the role token, and an
option that applies only some of the time hides with `show(false)` and keeps its slot:

```ts
import { board, openPanel, radialMenu, DEFAULT_THEME } from "altspacevr-kit/ui";

const radial = radialMenu(ownsWorld(scene));
radial.add({ label: "Start a round", press: () => requests.send({ kind: "start" }) });
radial.add({ label: "Reset the game", ownerOnly: true, press: () => requests.send({ kind: "reset" }) });
const opened = await openPanel(scene, "InfoSign", "the sign at the room's entrance", [400, 475]);
if (opened) {
  const layout = [
    { kind: "line", key: "score", variant: "title" },
    { kind: "line", key: "players", variant: "body", gapAbove: 8 },
  ] as const;
  const sign = board(opened, DEFAULT_THEME, { face: "painted", layout });
  const players = { names: game.playerNames(), compose: (names: readonly string[]) => `Played by ${names.join(", ")}` };
  sign.set({ lines: { score: `${game.score} points`, players } });
}
```

A board keeps its words inside the face's canvas, the face less its frame: a painted face's frame is a share of the face
(`faceInset`), a paper face's is its drawn border and padding. `fitBoard` wraps the words, then shrinks the text a step
at a time to the theme's readable size, and only then shortens players' names (`NamedWords`) with an ellipsis, never a
world's own words; the canvas clips whatever its estimate of the app's text (Inter's own glyph widths) misses. A world's
test runs `fitBoard` over its worst cases with `boardCanvas(pixels, face, theme)` to prove its own words fit.

`card` takes `fit: "top" | "center" | "bottom"` to fit its content, centred horizontally at that anchor, within the
panel's fixed resolution. The surrounding panel stays clear. `menu` fits at the bottom by default; its fourth argument
`{ fit: false }` keeps a screen at its frame's size. `board` and `versionBoard` accept the same fitted anchors for free-standing
paper surfaces, without clipping their canvas. Keep panel resolutions large enough for the largest content, including
the theme's `offerWordRows`, and leave painted boards at their frame's size.

A request's handler gets `(request, by, fromAdmin)`. `fromAdmin` is the app's mark that the world's owner sent the
one-shot, the one thing about a sender a host can trust. A press made on the host's own page has no one-shot, so a
channel whose handler decides by `fromAdmin` sets `needsAdmin: true`: the host's own presses wait for `ownsWorld(scene)`
(as a non-owner's once they would otherwise expire) and are served with its answer, so an owner-only check holds for
the host as for anyone. A channel passing `ownership` gets that promise's answer instead, `false` until it resolves. Any
other channel serves the host's own press at once with `fromAdmin` null, for its handler to judge the host itself. `isSpaceAdmin` comes from each player's own app, so it decides only what a page
shows. A space still loading names no room and refuses the role token, so `ownsWorld` asks again for up to a minute
before it answers no. SDK Play mode never gives a token; there the world owner picked in the local multiplayer window counts.

Lookups hand every caller the same object for a name, and the SDK keeps one transform watch per object, so a page watches
through `watchTransform(object, properties, handler)`, which shares it and returns a stop for that handler alone; the
`watchesTransformDirectly` style rule fails a direct `WatchTransform` call. A click reaches the page only on the object holding the collider, and only if it carries a
BS Object Id; `childrenOf(scene, object)` lists the children that do, for a control whose colliders sit on its parts.

A snapshot is declared once as a schema, a field per key with its rounding and its check, and packing and reading both
come from it. Rows travel as bare arrays, and a row that fails any check turns the whole snapshot down:

```ts
import { FIELDS, packRecord, readRecord, type Schema } from "altspacevr-kit/net";

const LIGHT: Schema<Light> = { id: FIELDS.count, glow: FIELDS.decimal(2), colour: FIELDS.oneOf(COLOURS) };
const GAME: Schema<GameSnapshot> = { t: FIELDS.decimal(3), lights: FIELDS.listOf(FIELDS.rowOf(LIGHT)) };
const readGameSnapshot = (message: unknown): GameSnapshot | null => readRecord(message, GAME);
link.send(packRecord(snapshot, GAME));
```

Each build knows itself: the world's build script stamps a `BuildStamp` (`id`, `builtAt`, a `compatibility` number
the world bumps whenever shared state, one-shot formats or rules change in a way older code can't follow, and the
`version` players read, which decides nothing), passes it to the bundle and writes `buildBanner(stamp)` as the
bundle's first line, which every page reads back from the live script once a minute. A page never reloads itself: the
app reloads the whole space, leaves the room and keeps the loading cage shut, and a room that empties comes back as a
fresh instance with no state. So every update reaches `onUpdate` for the world to ask its players to rejoin, a
compatible one with the page playing on, an incompatible one with the page set watch-only and out of the line of hosts.
The notice names the newer build's version. Only pages on the room's highest compatibility host; a newer build takes the role from an older one
only once it has heard the game it would carry on, and only if it is the build the live script serves: any page can
write an announcement, so one newer than the live build goes to the back of the line of hosts. Every interval and limit is a parameter with a named default.

Under the stamp, `buildBanner` adds one line crediting the kit, its version and repository read from the installed
kit's `package.json`: `/*! Built with AltspaceVR-Kit v<version> - github.com/Guappa/AltspaceVR-Kit */`. It is a legal
comment, so a minifier keeps it, and the stamp stays the first line every reader takes. A world that wants no credit
builds with `buildBanner(stamp, { credit: false })`. `buildPage` then names the SDK the world builds against, read from
the Unity package lock the world commits (or an embedded copy's own `package.json`):
`/*! Built against com.sidequest.creator-sdk 4.0.48 */`, so a player's log or a downloaded `script.js` shows both
versions. Without a lock, or with an SDK from a git source, the line is left out.

Every build shows its version on a board, over a few notes in players' words from a hand-written notes file keyed by
minor version. A patch keeps its minor's notes and adds at most one line; a pre-release version (`0.3.0-test.<id>`)
previews the newest notes, the draft of the release it leads up to. One `versionStatus` drives the board and any notice
the world shows, so they always agree: a newer build the page plays on beside until its game ends, one it can't
follow, or a loaded scene that
isn't the one the page was built with (built scenes stay cached for minutes after an upload, pages never are) each swap
the notes for the world's message, and a stale page never shows its old notes again. The scene generator names an object
after its build, the page carries the same name, and `carriesSceneBuild` says whether the loaded scene has it:

```ts
import { versionBoard, versionStatus } from "altspacevr-kit/features";
import { watchForUpdates } from "altspacevr-kit/net";
import { carriesSceneBuild, placeBeside } from "altspacevr-kit/sdk";
import { vec } from "altspacevr-kit/math";
import { DEFAULT_THEME, floatingPanel } from "altspacevr-kit/ui";

const status = versionStatus(GAME_WORDS.version);
if (!(await carriesSceneBuild(scene, SCENE_STAMP))) status.holdForScene();
watchForUpdates(game, builds, { ...watching, onUpdate: (notice) => status.follow(notice, () => game.phase !== "playing") });
const opened = await floatingPanel("VersionBoard", [380, 400]);
placeBeside(opened.holder, sign, vec(1.8, 0, 0));
versionBoard(opened, DEFAULT_THEME, { version: GAME_BUILD.version, notes: GAME_NOTES, words: GAME_WORDS.version, status });
```

A notice the world shows offers a way to keep playing only while `status.playsOn()`: beside a compatible build the
page plays on, so the player may dismiss the notice and rejoin later. Beside an incompatible build, or a scene the page
wasn't built with, the page only watches, so the notice offers only to rejoin and stays up; no page can make its player
rejoin, so a dismissed notice would leave them in a game that no longer answers.

Raise `compatibility` only for a release an old page would get wrong if it stayed in the room: a renamed or reshaped
space-state key or saved record, a one-shot an old page would misread, or a rule both builds must agree on (scores,
prices, a deal). Everyone inside then watches until they rejoin, and the newer build hosts. A release that only adds
what an old page ignores (new content, a new key old pages never read, a look) keeps the number, and players finish
on the old page.

`bundleStampReport(bundlePath)` in `altspacevr-kit/checks/bundle-stamp` is an optional report a world's test or upload
step may log before an upload: one block when the bundle's first line is no build banner, or a banner whose stamp
doesn't read (an id, `builtAt` and `compatibility`), and nothing when it carries one.

The build script stops on `notesProblem(notes, version)`: notes missing for the version, not one-line texts, or more
than a board holds (`NOTES_FIT`, or a world's own fit for a board of another size).

## The build script

Every page build checks `Assets/WebRoot/index.html` for `world-asset` on `<html>`, bare or an absolute HTTPS URL, before writing any bundle,
including builds redirected with `--out`. An output inside another WebRoot also checks the page beside it.
Skill sync supplies `template/WebRoot/index.html` only when the page is missing, warns about an invalid existing page,
and `--check` fails on one. World CI checks the page before sync can create it. The Unity build guard also rejects an
invalid existing page and a spawn without a nearby solid floor; see [publish-a-world](../skills/publish-a-world/SKILL.md).

`buildPage` in `altspacevr-kit/build` is a world's whole `page/build.mjs` around esbuild, which a world installs
beside the kit (an optional peer dependency, so the world picks its version and the page bundle never carries it). It
bundles `src/main.ts` into `../Assets/WebRoot/script.js` as an `iife` for `es2020` in UTF-8 with names kept, writes
`buildBanner(stamp)` first when given a stamp (`credit: false` drops the credit line, and a world's own `banner.js`
follows it), and writes an external source map to `page/.maps/`, which keeps itself
out of git: a map inside `WebRoot` would be reported at every upload as a file worlds can't serve, so a build also removes
the one an older kit left there. A bundle built outside a `WebRoot` keeps its map beside it.
The kit credit includes its version and repository even without a world stamp. Sync `--check` and world CI fail
when the shipped `script.js` lacks that credit or differs from the release pinned in `page/package.json`.
Use the synced `template/page/build.mjs`; template drift checks warn about missing HTML attributes or script tags,
workflow tags that disagree with the page pin, and a build that does not call `buildPage`. World content is preserved.

Optional `liveHost: "https://<world>.worldspace.host"` rewrites only the scene's `world-asset`, the page's `script.js`
source and the head's base URL; snippet sections stay intact. The default does not rewrite HTML. `--verify` checks
these URLs without writing them. See [publish-a-world](../skills/publish-a-world/SKILL.md) for the scene/script pair
and the cross-host clone behaviour that still needs an app test.

The bundle stays readable, so an error in a player's log names a line as written. Only when the readable build
outgrows `minifyAboveBytes` (`MINIFY_ABOVE_BYTES`, 512 KiB, unless the world passes its own) does it build again
minified: a readable page under that size loads in a moment on Quest at each join, and past it the smaller download
and parse earn the harder log, which the source map then places. The build logs which it chose and the size.

Two arguments of the build script are read: `--out <file>` builds into a scratch file instead of the shipped bundle,
and `--verify` builds in memory and fails when the shipped bundle differs from what its source builds. Verify builds
with the `id` and `builtAt` the shipped bundle's banner carries and the source's own `compatibility` and `version`, in
the banner and in any `define` whose value is `JSON.stringify(stamp)`, so unchanged source verifies whatever the clock
and a changed `compatibility` or `version` fails until the bundle is built again. The stamp is written in one fixed
property order wherever it lands, whatever order the world gave it in. `esbuild` takes the world's own settings
(`define`, `plugins`, `footer`, `tsconfig`, a different `target`):

```js
import { buildPage } from "altspacevr-kit/build";

const stamp = { id, builtAt, compatibility: 1, version };
await buildPage({
  root: import.meta.dirname,
  stamp,
  minifyAboveBytes: 256 * 1024,
  esbuild: { define: { BUILD_STAMP: JSON.stringify(stamp) } },
});
```

## Using it from a world

`pageScreens` draws several HTML screens on one `asset_browser_world` texture. Keep one rectangle table for the
scene and page. `pinSheet(size, { scene, name })` returns `{ root, toClient, dispose }`, pins the viewport, turns back
retained zoom on the body using visible dimensions/page offsets, and sends the named scene message once. A scene
OnJsReturnValue graph handles that message with Set World Browser Size after the SDK's default-size reset.
`scaledSheet` and `scaledScreen` apply one budget scale; `screenArea(sheet.root, region, design)` keeps design pixels
and scales them into the region. All presses use `wireScreenClicks(quad, region, handler, sheet)`, including the
turn-back before DOM hit testing. `across` is 0..1 within the selected `data-act` element.

A world composes page parts and supplies content, fonts and its skin:

```ts
import { pinSheet, screenArea, screenPacer, wireScreenClicks } from "altspacevr-kit/features";
import { canvasTextMeasure, pageTitle, pagePurse, pageOfferCard, pageCardRow, pageBoardFrame,
  pageBoardKey } from "altspacevr-kit/ui";

const sheet = pinSheet(layout.size, { scene, name: layout.message });
const area = screenArea(sheet.root, layout.region, layout.design);
const measure = canvasTextMeasure();
const title = pageTitle(measure, skin.title);
const purse = pagePurse(measure, skin.price);
const offer = pageOfferCard("buy", measure, skin.offer);
pageBoardFrame(area, layout.design, {
  header: [title.root, purse.root], body: pageCardRow([offer.root]),
});
const refresh = screenPacer();
refresh.register(() => {
  const content = menuContent();
  return { key: pageBoardKey(content), write() {
    title.set(content.title); purse.set(content.readout);
    const choice = content.offers[0];
    if (choice) offer.set(choice.face, choice.action());
  } };
});
wireScreenClicks(quad, layout.region, () => {
  const choice = menuContent().offers[0];
  if (choice?.action().open) choice.press();
  refresh.force();
}, sheet);
refresh.force();
```

`MenuContent.current` optionally supplies the current panel's image, name, line, tier/tiers and health.
`pageCurrent` and `pageFooter` can join the assembly; header/body/footer slots can be omitted or supplied by the world.
Each part retains its nodes and compares fields before writing. `pageChanges` skips repeated per-board keys.

Words a player reads come from the world's language files, a JSON file per language of keyed rows: text with `{name}`
placeholders, or a plural row with a form per count the language tells apart, picked by `count`.

```ts
import { catalogProblems, pageWords } from "altspacevr-kit/ui";
import en from "./words/en.json" with { type: "json" };
import sv from "./words/sv.json" with { type: "json" };

const words = pageWords({ en, sv }, { fallback: "en" });
title.set(words.say("points", { count: game.score }));
const odds = words.number(pick.chance, { style: "percent" });
const writeTitle = words.fitted(titleElement, skin.title, measure);
writeTitle("welcome", { name: player.name });
onAppLanguage((language) => words.useLanguage(language) && refresh.force());
// in the world's test
assert.deepEqual(catalogProblems({ en, sv }, "en"), []);
```

`pageWords` picks the app's language, then the browser's, then the fallback, by tag, by the same language of another
region or by a language's name (the app names it, such as `English`); `useLanguage` takes the app's when it arrives
later and says whether the words changed. `say` reads the fallback's row for a key the language lacks and warns once,
and formats every number for the language with `Intl`. `fitted` writes a row through `fittedPageText`.
`catalogProblems` lists every key a language lacks or adds, every row whose placeholders differ from the fallback's and
every plural form a language needs and lacks.
`screenPacer` defaults to a 250 ms beat, a 100 ms change request and three changed faces per animation frame;
call `request()` after changes and `force()` after a press. `register()` returns an unregister callback; dispose
the pacer and sheet when removing the UI. Canvas measurements are memoised and invalidated when fonts finish loading.

Any large number reads through `formatBigNumber` in
`altspacevr-kit/math`: three significant figures with a short-scale name (`1.00k`, `12.5M`, `456B`, `1.23Dc` for a
decillion, `1.23UDc`, `1.23Vg`, `1.23Ce` for a centillion, on to the 999th -illion at 10^3000), then scientific
notation (`1.23e3003`). Rounding carries into the next name, so 999,950 reads `1.00M`.

```ts
import { formatBigNumber } from "altspacevr-kit/math";

formatBigNumber(gold); // "12.5M"
formatBigNumber(gold, { style: "long" }); // "12.5 million"
formatBigNumber(gold, { style: "scientific" }); // "1.25e7"
formatBigNumber(10n ** 400n); // "10.0DTgCe": a BigInt or a string of digits passes Number's 1.8e308
const SCALES: Record<string, readonly string[]> = { sv: [" tn", " mn", " md"] };
const point = new Intl.NumberFormat(words.language).formatToParts(1.5).find((part) => part.type === "decimal")?.value;
const shown = formatBigNumber(gold, { suffixes: SCALES[words.language], decimalSeparator: point });
writeTitle("goldHeld", { gold: shown });
```

A world in more than one language keeps its scale names per language beside its words and passes the formatted text
as a string value, which `say` leaves as it is; past a language's last name the number reads in scientific notation.
Negatives keep their sign, infinities read `∞`, and NaN or a string that isn't whole digits throws, saying why.
The text fit shortens a board's long numbers with it too.

The `long` style spells the scale out (`1.23 quadrillion`), from thousand to vigintillion by the dictionary and past
it by Conway and Wechsler's system (`1.23 centillion`, `1.23 sexcentillion`), with a language's own words as
`names`, each written after a space. On a board, `fitBigNumber(value, style, measure, options)` in
`altspacevr-kit/ui` picks the longest style whose row fits near the board's size, in the order long, short,
scientific, so the name reads in full while there is room and shortens as the board narrows. `row` builds the line
the number sits in; the result goes to a `fittedPageText` writer, which still shrinks it to the floor if even scientific
notation runs wide.

```ts
const NAMES: Record<string, readonly string[]> = { sv: ["tusen", "miljoner", "miljarder"] };
const writeGold = fittedPageText(goldElement, skin.title, measure);
writeGold(
  fitBigNumber(gold, skin.title, measure, {
    names: NAMES[words.language],
    suffixes: SCALES[words.language],
    decimalSeparator: point,
    row: (shown) => words.say("goldHeld", { gold: shown }),
  }),
); // "Gold: 1.23 quadrillion", or "Gold: 1.23Qa" on a narrow board
```

The neutral skin uses solid `--board-background`, `--board-title-background`, `--board-card-background`,
`--board-plaque-background` and `--board-action-background` tokens, with corresponding ink
tokens, `--board-font`, `--board-card-width` and `--board-gap`. Use opaque colours behind text. Override tokens or
add world CSS; decorations, pictures, words and fonts are world inputs. Titles, prices and buttons shrink to their
configured minimum and then ellipsise without reading layout. Bundle HTML, CSS and fonts with uploaded page files.
Scene quads stay active at load with a BS Object Id, UI-layer collider and pointer range; UV v runs from the bottom.

A page that drives what a player sees by themselves (their own light levels, colours and sound volumes) keeps its
settings with `savedChoices` (on `deviceStorage`) and writes scene lights (`BS.CT.Light`), sound volumes and graph messages directly: each
change reaches only that player. `objectsUnder(scene, "Room/Lights")` finds a holder's family by path from the object
table with no bridge call, `hexColour` packs a colour for a graph, `cyclePhase` and `cycleBlend` give every page the same
moment of a slow wall-clock drift, and `stepFade` eases each channel at a capped rate, turning round from where it got to
when a player changes their mind. The page steps fades a few times a second, never per frame.

A page that binds scene objects by role reads them from the scene export instead of paths and positions typed into
its code. In Unity, GameObject > AltspaceVR-Kit > Mark for the page as puts an EditorOnly child named
`PageExport:<kind>[:<name>]` under each object (the Builder leaves EditorOnly objects out of the world, so marking
ships nothing), and Tools > AltspaceVR-Kit > Export scene objects to the page, or `SceneExport.Export()` from MCP or a
generator, writes `page/src/sceneExport.ts`: format, scene file, and per object its name, kind (`button`, `seat`,
`spawn`, `screen`, `sound`, `custom`), path, world position and rotation, sorted by name and rounded to four places so a
rerun on an unchanged scene changes nothing. It refuses, writing nothing, a scene that is unsaved or open beside
another, a marked object without a BS Object Id on it and on every parent (the page builds paths from those alone), one
switched off at load or EditorOnly (itself or a parent), and a name two objects share or a path the page would see twice
(counted as the page counts: objects active at load with an id, each path restarting below a parent without one).

```ts
import { bindSceneExport, sceneExportProblems } from "altspacevr-kit/sdk";
import { sceneExport } from "./sceneExport.ts";

// waits for Unity to load the scene, so a page calls it once as it boots rather than at module load
const objects = await bindSceneExport(scene, sceneExport);
for (const button of objects.byKind("button")) button.object.On("click", () => press(button.name));
const door = objects.one("Door");
// in the world's test, with any names the page reads from data rather than code
assert.deepEqual(sceneExportProblems(sceneExport, layout.screenNames), []);
```

`bindSceneExport` waits for `WaitForUnityLoaded`, then resolves every entry from the object table the SDK hands the page,
building each path once with no bridge call. The app can report the scene loaded while that table is still filling, so
while an exported path is absent it looks again every `ARRIVAL_CHECK_MS`, for up to `ARRIVAL_LIMIT_MS`, telling the
log once that it waits (both are options, with a clock a test can drive). An entry whose path the table lacks lands in `missing`, and one whose path
two loaded objects share lands in `ambiguous` rather than on either of them, each list with one warning; `byKind` leaves
them out and `one` throws naming the path. `one` takes only names the
export holds, so a typo or a name unmarked since is a type error. `sceneExportProblems` is what can be checked without
Unity: the format this kit reads, the file as the export writes it (sorted, no shared names or paths, known kinds,
numeric poses) and the names the page passes; whether the scene still matches the file is the export's to say, rerun
in Unity.

A world whose scores or saves must hold against a modified page sends them to a server of its own with
`scoreServer(scene, { url, tell })` (`altspacevr-kit/features`), which proves the player with a single-use role token on
every request; the server to copy is `template/score-server/` (`share-state-and-sessions` says when and how).
`loadSave(slot)` answers `{ data, savedAt, now }`, the last two by the server's clock, so `now - savedAt` is the time
the player was away without trusting the device's clock. `save(slot, data)` waits for a two-second pause
(`saveAfterMs`), or ten seconds while saves keep coming, and `flushSaves()` sends what waits at once.
A save that fails goes again with the page's next save unless the server turned its data down. Pass `latestSave(slot)`,
returning what the page holds for the slot now, and it also goes again by itself, after 30 seconds and then less often,
up to every 5 minutes. It asks for the current state because the server dates a save when it arrives, so old data sent
late would get the next save refused. Keep one link for the whole visit: a link per save each retries on its own. A
request gives up after 30 seconds, and a slot whose `loadSave` hasn't succeeded yet takes no saves, so a blank start never replaces
stored progress. Each save of a loaded slot also names the stored save it grew from, so when another device or tab has
saved since, or a backup was put back, the server keeps what it has and refuses the older page. That page then saves nothing more of
the slot until `loadSave` answers again, and the player is told to rejoin, or the world decides in `onSaveBehind(slot)`.
A slot saved without ever being loaded is simply replaced. A slot the world lists in the server's `src/world/saves.ts`
is checked on every save and may feed save boards: `readSaveBoard(board)` reads one with no token, and `onSaved` hands
the page the player's own place after each save.

The same server answers which access lists the world keeps a player on (a VIP area, a members' perk), from the role
token alone: `hasAccess(list)` answers `{ allowed, until }` and `accessLists()` every list in one request with the
server's `now`. The lists
live in the server's `src/world/access.ts` and its `/access/admin` route, which an admin or a membership platform's
webhook fills. `wireVisibility` takes `who: { access: "<list>" }`, and `wireAccess(scene, scores, visibility)` hands
it the server's answer now, when the local player joins and every five minutes (`refresh()` for at once). Hiding
something in the page only tidies each player's own view; whatever is worth protecting is served by the server
(`share-state-and-sessions`, Access for some players).

Play credits and secrets dealt a seat at a time ride on the same server and the same proof. The server keeps every
balance and draws every outcome from the world's own tables (`src/ledger.ts`, `src/deals.ts` in the template), and the
page only names what it wants:

```ts
import { creditLedger, serverDeals } from "altspacevr-kit/features";

const credits = creditLedger(scene, { url: SCORES_URL });
const shown = await credits.balance();
if (shown.ok) oddsBoard.set(shown.value.games["colour-wheel"]!);
// the table's host starts the round and puts its id and closesAt in the table's record
const round = await credits.round("colour-wheel");
await credits.stake({ game: "colour-wheel", roundId: table.state.roundId, pick: "gold", amount: 10 });
// every staker, once closesAt has passed
const settled = await credits.settle("colour-wheel", table.state.roundId);
const deals = serverDeals(scene, { url: SCORES_URL });
// the host, from the account each seated page published: one entry a seat, null for an empty one
const dealt = await deals.start("number-tiles", table.state.accounts);
const mine = await deals.items("number-tiles", table.state.dealId, mySeat);
```

Rounds and deals are the server's: `round` (the table's host) gets a round id that takes stakes until its `closesAt`,
the game's `stakeSeconds` after the start, and settles only after it, so no staker can close a round early or stake on
one the server never issued. `stake` and `settle` are each taken once per player and round, so a page resends either
after a fault; the outcome is drawn on the first settle after the window, the same for every player in it. `balance()`
carries every game's odds (each pick's chance, what it pays and its average return) for the page to show beside the
stake, and the top-ups left in the last 24 hours, or `topUp: "off"` where the world gives none. `account()` is this
player's account id as the server knows it; each seated page publishes it, and the host's `start` names those accounts
in the deal's roster and gets the deal id. `items` deals a seat only to the account the roster names, on the first ask
and the same after, `show` shows that seat at the end and `shown` reads every shown seat from the server. Each answer
is `{ ok, value }` or `{ ok: false, reason, message }`, as the score server's are.

## Music, sound groups and ambience

For a fixed stream or hosted M3U/HLS playlist use the native Audio Stream directly. For a page-owned list with
track selection and transport, bind one or two scene-built streams, each with the native envelope graph described
in [make-sounds](../skills/make-sounds/streamed-music.md#native-deck-envelope):

```ts
import { audioStreamDeck } from "altspacevr-kit/sdk";
import { musicPlayer } from "altspacevr-kit/features";

const deck = await audioStreamDeck(scene, musicHolder, { graph: "music" });
const music = musicPlayer([deck], {
  tracks: worldTracks, order: "in-order", fadeSeconds, loadTimeoutMs, volume,
  warn: showMusicProblem,
});
music.play();
const poll = setInterval(() => void music.update(performance.now()), pollMs);
// on leaving or removing the feature
clearInterval(poll);
await music.dispose();
```

Tracks have `id`, absolute HTTP(S) `url`, and optional `seconds`. Pass `[first, second]` for crossfades and
`order: "shuffled"` for a no-replacement bag. The page polls stream status; all ramps run in the native graph,
whose completion acknowledgement is required. `play`, `pause`, `next`, `previous`, `choose(id)` and `volume(value)`
set intent, applied on `update(nowMs)`. `view()` gives wanted/playing/loading and the selected track. Native Audio
Stream has no pause or seek, so resume restarts the selection. Known track durations permit an early transition;
unknown ones advance when the native stream stops. The default order has no world-specific categories or track names.

`wireSoundGroups(scene, store, room, { path, tag, groups, mayChange, ownership, changed })` keeps a mute record
through the host's guard and authenticates owner requests using the existing request channel. `mayChange(uid, owner)`
is the world's permission rule, called on the host. `view().mayAsk` drives local controls, `setMuted(name, value)`
requests a change (several at once go to the host in turn, the last wish for each group), `muted(name)` reads it,
and `changed(mutedNames)` restores the world's sound bindings on every page, including late joiners. `dispose()` stops requests and resends. For owner/moderator-only settings with no custom
host policy, use native protected state as the skill describes. This is room mute; personal preferences remain in
`savedChoices`.

`shuffleBag(items, below?)` in math supplies `next()` and `reset()`. `cueScheduler(cues, minimumGapSeconds, below?)`
in features admits one sound decision at a time: each cue has `id`, positive `seconds`, and non-negative
`cooldownSeconds`. `next(nowSeconds)` returns a cue or null; `readyAt()` tells a graph when another decision can
be attempted. `finish(nowSeconds)` ends the current reservation early, then starts its gap/cooldown; `reset()`
clears the visit after the world stops playback. Time is injected and must use one monotonic clock.

For ambience geometry use `pointsAlongPath(points, spacing, closed?)` and `nearestOnPath(point, points)` in math.
The former preserves spacing around corners and does not duplicate a closed seam; the latter returns null on an
empty path. These are geometry helpers, not a page listener-pose loop. The sound skill supplies the native graph
method for correlated-emitter normalization, area weights and spatial blending.
`wireAmbience(scene, [{ name, graph, gain }])` sends initial levels; `set(name, gain, muted?)` changes a channel,
`restore()` resends current effective levels and `dispose()` silences them. All content, paths, groups and timing
come from the world. The native envelope and spatial graph methods are marked **Needs an app test**.

## Following panels and assigned grabbables

`wireFollowingPanel(scene, { graph, allowed })` sends `summon`, `pin` and `dismiss` intent through its
`summon()`, `pin()`, `dismiss()` methods. `refreshPermission()` dismisses after a grant is revoked; the world calls
it on permission changes. `mode()` reports dispatch state. `dispose()` dismisses and prevents further summons.
Input binding and permission belong to the world. The native graph keeps the panel level, follows smoothly with
distance/height tuning and a dead zone, and preserves a pinned pose. Read the required
[graph method](../skills/write-the-page-script/following-panel.md), marked **Needs an app test**.

`wireAssignedGrabbable(scene, { graph, assignedTo, me })` sends an initial local grant and supplies `refresh()`
for assignment/identity changes, `respawn()` for an assignee's home request, and `dispose()` to revoke the grant.
Its boolean respawn result means dispatch, not successful ownership or motion. The existing game/host record
supplies the assignment; native Synced Object arbitrates hands and the graph releases, takes ownership and moves
the body. Build and verify the [grabbable graph method](../skills/make-grabbables-and-seats/assigned-grabbables.md)
before using it in a world. No scene objects or graphs are created by these page adapters.

## Readiness, buffered zones and page controls

`waitForLocalSession(scene, { purpose, signal?, timeoutMs?, recheckMs? })` in sdk waits for a uid and non-placeholder
session, with join events and periodic rechecks. It rejects on cancellation, departure or timeout and cleans up
every listener/timer. `sessionPresent(scene, { uid, session })` matches both fields against currently joined users;
a new session under the same uid does not revive an old record. It is a presence check, not an authorization proof.

`zoneReports(names)` retains the latest report for each configured zone until `listen(name, handler)` attaches,
then returns that listener's unsubscribe. `report(name, inside)` accepts a boolean or 0/1 and ignores unknown zones,
malformed values and duplicate states. `installZoneReports(target, callbackName, names)` installs it as a graph's
fixed callback; disposal restores the previous descriptor unless someone replaced the callback afterward.
Install at bootstrap. Reports before JavaScript exists need a graph-held snapshot sent after the page's ready message.

`pageSlider({ action, label, min, max, step, valueText, change })` and
`pageTransport({ actionPrefix, label, words, press })` in ui expose `root`, `set` and `dispose`, with native
labelled range/button keyboard behavior. `slider.set(value, disabled?)` and `transport.set(playing, disabled?)`
update without invoking actions. `slider.press(action, across)` accepts the projected screen position;
`transport.press(action)` accepts `<actionPrefix>:play`, `pause`, `next` or `previous`. Pass them the actions from
`wireScreenClicks` and use the standard page-board style. Only enabled, visible controls act. The world supplies
every label, callback, size and layout; test large translations at the board's reading distance.

`releaseStatusDisplay({ version, notes, words, status })` in features creates a page-board root subscribed to
the existing `versionStatus`; it uses `pageReleaseStatus()` in ui. Current notes give way to the same status
message the update notice reads, as plain text with a polite live region. Dispose each display to unsubscribe,
then dispose the shared status when no consumer needs it. `versionStatus.onChange` also returns an unsubscribe.

## Shows, effects and small helpers

A show or a ride every player sees at the same moment is a `Timeline` of cues at seconds after one shared start. The
page that starts it writes `{ stampedAt, leadSeconds }` through the host; every page, a late joiner included, turns the
record into a start and plays it:

```ts
import { runShow } from "altspacevr-kit/features";
import { timelineStartedAt, type Timeline } from "altspacevr-kit/math";

const LIGHT_SHOW: Timeline<"rise" | "burst" | "glow"> = {
  cues: [{ name: "rise", at: 0 }, { name: "burst", at: 12 }, { name: "glow", at: 14.5 }],
  lastsSeconds: 40,
};
const startedAt = timelineStartedAt(record, heardLive, Date.now());
const show = runShow(LIGHT_SHOW, {
  startedAt,
  onCue: (cue, secondsInto) => {
    if (cue.name === "burst") bursts.burstAt(stageTop);
    else void lights.CrossFadeInFixedTime(cue.name, 0.2, 0, secondsInto);
  },
  onEnd: () => bringRiderHome(),
});
```

A page joining mid-show gets the cue under way with the seconds into it, which an Animator takes as its offset; each
later cue fires on time, and a page whose timer ran late gets every cue it slept through, each with how late it is.
`show.stop()` ends it. A start heard live counts from this page's clock and one read on joining from its stamp, since a
sender's clock may be off this one's; the SDK's shared clock is read only in the scene, never by a page. The SDK's
Sync Loop and Spline Clock Rider run on that clock for loops that need no start.

### Shared events

A page has no shared clock: the SDK's is read only by scene components and graphs, and each page's `Date.now()` can be
seconds or minutes off another player's. A one-off or repeating event every player plays in step is a
`SharedEventRecord`: its start on the sender's clock, who sent it and when, and who timed it. Every page moves it onto
its own clock as it arrives, and plays it from there:

```ts
import { runSharedEvent } from "altspacevr-kit/features";
import { newSharedEvent, onMyClock, readSharedEventRecord, stampEachSend } from "altspacevr-kit/math";
import { timesSharedEvent } from "altspacevr-kit/net";

// the page that times the door opens it two seconds from now, stamped as each try is sent
if (timesSharedEvent(game, builds, current))
  void store.write("door.opening", stampEachSend(newSharedEvent(game.me()!, Date.now(), 2)), FEATURE);

store.watch("door.opening", (value, live) => {
  const record = readSharedEventRecord(value);
  if (!record) return;
  current = onMyClock(record, live ? "live" : "snapshot", game.me()!, Date.now());
  opening?.stop();
  opening = runSharedEvent(DOOR_OPENING, { schedule: { startsAt: current.startsAt }, lateJoin: "catch-up", onCue });
});
```

- `stampEachSend` restamps the record's send time at each try of the write, so a write the store retries is never
  read as clock skew. `store.write` and `store.share` call any function value afresh for each try.
- `onMyClock` shifts a live arrival by the time since it was sent, and takes this page's own echo and the snapshot read
  on joining as they stand. That snapshot is on its sender's clock, so a joiner can be that skew off until the next
  live write; a host that sends joiners a snapshot one-shot passes the record through `onMyClock` as it sends, which
  makes it live.
- `lateJoin` is the world's choice for a page arriving mid-event: `"catch-up"` joins in step, `"wait-for-next"` sits
  it out until the next run, `"from-start"` plays it from the top on its own. A start no more than
  `LATE_JOIN_GRACE_SECONDS` back plays in step under every choice, and a finished one-off plays for nobody.
- `{ everySeconds, epoch }` repeats an event from one stamped epoch, with nothing stored between runs;
  `sharedEventPlan` and `runStartAt` are the maths under it.
- `timesSharedEvent(game, builds, record)` is true on the one page that times the event: whoever timed it while they
  are present and in the line of hosts (never left watch-only), else the room's host, so a newcomer never re-times one
  under way.
- A request from another player is timed from when this page heard it.
- `deviceClockReport(root, files)` in `altspacevr-kit/checks/style-rules` is an optional report a world's test may log:
  one block naming each line that shares or schedules a device time (`deviceClockTiming` is the rule under it), with
  `shared-clock-exception: <why>` for a line that is right as it is.

Effects and sounds come from pools the scene holds. `effectPool(effects, lastsMs).burstAt(point)` takes a free member
(else the one playing longest), moves it, switches it on, which restarts its clips and particles, and off after
`lastsMs`; `dispose()` switches off every effect still on. `soundPool(sources, { clipMs }).playAt(clip, point)`
gathers the sounds asked for in one turn of the page, a clip asked twice within `mergeMetres` played once and never
more at once than the pool holds, and moves each source with an awaited `SetPosition` before its `PlayOneShot`.

```ts
import { effectPool, soundPool } from "altspacevr-kit/sdk";
import { comfortSettings, wireScreenAim } from "altspacevr-kit/features";
import { dailySeed, seededRandom, shuffled } from "altspacevr-kit/math";

const bursts = effectPool(sparkObjects, 1500);
const chimes = soundPool(chimeSources, { clipMs: 2000 });
const stopAim = wireScreenAim(quad, layout.region, (point) => moveCrosshair(point));
const comfort = comfortSettings();
comfort.watch(({ reducedFlashing }) => lightFlicker(!reducedFlashing));
const todays = seededRandom(dailySeed(Date.now(), "route"));
const todaysRoute = shuffled(STOPS, (bound) => Math.floor(todays() * bound));
```

`wireScreenAim(face, rect, aim)` follows the laser on a page screen in
sheet pixels through `aimFilter`, a 1€ filter that holds a resting aim still and keeps up with a sweep, and hands
`null` when the laser leaves; the function it returns stops following. `comfortSettings({ defaults, resetAt, storage })`
keeps a player's turning, reduced flashing and reduced motion on their device, reads back only the fields that still
check out (a snap turn held between 1 and 180 degrees), hands out choices that can't be changed in place, and tells
each watcher at once and on every change, one that throws logged without keeping the change from the rest.

Settings a player keeps on their device are versioned through `savedChoices({ storage, key, defaults, resetAt })` in
`altspacevr-kit/sdk`, which `comfortSettings` and a slider's `rememberAs` use too. Only the fields a player chose are
saved, each with the world's default it was chosen against and the settings version: `chosen()` hands back a choice
only while that default is unchanged, so a default the world changes reaches everyone who left the field alone and
replaces a choice made against the old one. A field whose meaning changes while its default stays is listed in
`resetAt` with the next version (`{ glow: 2 }`), which drops older saves of it and keeps every other choice; the
highest version there is the one new saves carry. A save from before versions is read by the `unversioned` option
into the fields that still read right, and each one away from today's default is kept as a choice made against it;
without that option such a save keeps nothing. `resetAt` takes whole counts and throws on anything else. `chosen()`
returns what the device kept, unchecked, for the caller to read as it reads anything untrusted. A field left out of
`defaults` keeps its choice until the world gives it a default.
`dailySeed(ms, salt)` is the same for everyone on one UTC day. `fairRandomInt(bound)` and `shuffled(items)` draw from
`crypto.getRandomValues` with rejection sampling, so no number is favoured; `shuffled` takes a seeded `below` where
every page must shuffle alike.

## Owner-only and room-admin objects

An owner's tools (a reset panel, a settings board) belong to the world's owner, while a room's tools (a kick or a
start button) may belong to whoever runs the room. In a private instance its creator is the room's admin (`isAdmin`,
`isSpaceAdmin`) but not the world's owner, so a panel shown by `isSpaceAdmin` reaches them too. `wireVisibility` reads
the difference from the room:

```ts
import { wireGrants, wireVisibility } from "altspacevr-kit/features";

const visibility = await wireVisibility(scene, [
  { name: "ownerPanel", object: "Admin/OwnerPanel", who: "owner" },
  { name: "startButton", object: startButton, who: "roomAdmins", where: "private" },
  { name: "lobbySign", object: lobbySign, who: "everyone", where: ["public", "event"] },
  { name: "resetLever", who: "owner", apply: (allowed) => lever.setEnabled(allowed) },
  { name: "lightDesk", object: "Stage/LightDesk", who: "granted" },
]);
// a key only the owner and moderators write, holding the granted players' uids
wireGrants(store, "world.granted", visibility);
visibility.onChange(({ room, allowed }) => showNote(allowed.ownerPanel ? words.ownerTools : ""));
```

Each rule names one `object` (a scene object, or its hierarchy path, found in the scene's table first and by
`FindByPath` after), switched with `SetActive`, or an `apply` given true or false for anything else (a button's
interactivity, a collider). `who` is `"owner"` (`world.isOwner`), `"roomAdmins"` (`isAdmin`: the owner and moderators
in every room, and a private instance's creator inside it), `"granted"` (the owner, and each player whose uid is in the
list last passed to `setGranted(uids)`, which the world keeps in a protected key) or `"everyone"`; `where` is `"any"`
(the default), `"public"`, `"private"`, `"event"` or a list of them. `wireGrants(store, path, visibility)` passes that
key to `setGranted`: the list already there when it is wired, then every change, dropping a first read that answers
after a newer change. Everything is hidden at wiring and stays hidden until the app
names the room (`roomKind` empty means not joined yet), and a `"granted"` rule stays hidden from every player but the
owner until a `setGranted` call names them, and is read again when the local player joins, so a list that arrives
before the player's uid still counts; the rules are read again on every `instances`/`room` event, which the app raises after each join and reconnect, and that event outranks the reply to the first `GetRoomInfo`. Each object
is switched only when its answer changes; `current()` is `{ room, allowed }` and `onChange` hears each change.
SDK Play mode has no room (`app_unavailable`), so every rule is hidden there; `playMode: "shown"` shows them all for
testing in the editor, and since an app too old for room info answers the same, a world drops it before publishing.
Without the app's `roomInfo` capability every rule stays hidden, said once. Bad rules throw with every problem named;
the lines read from `TEXT.visibility`. `dispose()` stops listening and leaves each object as it was.

These flags come from the player's own app: right for what a page shows, never proof. A modified app can show itself
any object, so anything that changes shared or server state checks the player again where it lands: the host carries
out an owner's request only with the one-shot's `fromAdmin` (`wireRequests`), and the world's server only with a
verified role token ([World Roles](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/world-roles.md),
Verifying on your server).

## XP rewards

A world grants XP by event keys, each paid by a rule set on altvr.app
([share-state-and-sessions](../skills/share-state-and-sessions/xp-rewards.md), XP rewards). The page names every key once and
grants through the scene's one Grant XP component, which the Unity package's `Tools/AltspaceVR-Kit/Add the XP rewards
holder` adds as `XpRewards`:

```ts
import { roundsHeldHere, wireXpRewards } from "altspacevr-kit/features";

const xp = await wireXpRewards(scene, game, ["round_won", "game_finished"], {
  onWeeklyLimitReached: () => showNote(words.weeklyLimit),
});
const held = roundsHeldHere();
xp?.onStatus(() => lightGlow(xp.canEarn("game_finished")));

function roundFinished(gameId: string, round: number, rounds: number): void {
  held.roundDone(gameId, round);
  xp?.grant("round_won");
  if (round === rounds && held.heldShare(rounds, 2 / 3)) xp?.grant("game_finished");
}
```

`wireXpRewards(scene, room, keys, { holder, onWeeklyLimitReached })` throws on a key the app would refuse (anything but
1 to 64 of `a-z 0-9 _ . -`) or on more keys than the app names, and is `null`, said once in the log, where the app lacks
Grant XP or the scene lacks its holder. It listens for the app's status before asking for it, so a status event always
outranks the first reply, and `status()` is the newest: `loaded`, `signedIn`, `xpLimitReached`, `weeklyLimit` and each
named key's `canEarn`, `state`, `xp` and limits, every field missing from the app read as can't earn.
`onWeeklyLimitReached` runs once, the first time the player is at their weekly limit. `grant(key)` answers `"sent"`,
`"watching"` (the room's `watchOnly`, which sends nothing), `"too-soon"` (the same key within `XP_GRANT_GAP_MS` of its
last grant) or `"unnamed"`; the holder's own cooldown is 0, since it counts every key together. Whether a sent grant pays
is the key's rule, and the app shows the rule's toast when it does. `roundsHeldHere()` counts the rounds this page saw
finish in the current game, a new game id or a lower round starting it over, so a reward for the whole game pays only
those present for `heldShare(rounds, share)` of it. `xpRewards({ scene, room, keys, grantKey })` is the same with the
grant given, for a test.

## Arcade machines

A machine one player plays while the room watches runs a pure, deterministic game on every page: the player's page
plays it live, every other page replays its inputs a little behind, and the score server can replay a finished run.
The world gives the game as a `DeterministicGame<State, Input>` (`altspacevr-kit/net`): `newGame(seed)`, a fixed-tick
`step`, `accepts` (whether an input would change anything now, so the page never sends one the rules refuse),
`applyInput`, `save` and `load` as plain JSON, `hash`, `tick`, `readInput` for an input off the wire, `over`, `score`
and `mostTicks`, the tick cap where every page ends a run and the score server's replay stops. The kit's drop-and-merge template is one, built on the circle physics in `altspacevr-kit/math`:

```ts
import { dropAndMergeGame, dropAndMergeScreen, dropAt, scoreServer, wireScreenClicks, wireStations } from "altspacevr-kit/features";
import { watchLocalPresence } from "altspacevr-kit/sdk";

const rules = {
  width: 600, height: 800, lineHeight: 680, overAfterTicks: 150, dropEveryTicks: 24, ticksPerSecond: 60, gravity: 1500,
  mostTicks: 20 * 60 * 60,
  sizes: [14, 19, 25, 31, 38, 46, 55, 64, 75, 88, 102].map((radius, index) => ({ radius, score: 2 + index * (index + 3) })),
  dropSizes: 5,
};
const dropAndMerge = dropAndMergeGame(rules);
const near = [false, false];
zones.forEach((zone, machine) => watchLocalPresence(zone, (inside) => (near[machine] = inside)));
const machines = await wireStations(scene, store, game, {
  path: "game.machines", tag: "game-machines", count: 2, game: dropAndMerge, tickMs: 1000 / rules.ticksPerSecond,
  near: (machine) => near[machine]!,
  scores: { server: scoreServer(scene, { url: SCORES_URL, tell }), game: "drop-and-merge" },
});
const screen = dropAndMergeScreen(screenArea(sheet.root, layout.machine, layout.design), layout.design, rules, look, "drop");
wireScreenClicks(quad, layout.machine, ({ across }) => machines.input(0, dropAt(rules, across)), sheet);
requestAnimationFrame(function draw() {
  screen.draw(machines.view(0).state, aim);
  requestAnimationFrame(draw);
});
```

`claim`, `again` and `leave` go to the host as requests naming the run they mean; the host keeps one record per machine
under `path` as keys it owns, serves one machine a player, and frees a machine after a game over
(`overFreeAfterSeconds`), when its player leaves the world, sends nothing (`silentFreeAfterSeconds`) or, with
`idleFreeAfterSeconds`, drops nothing; a player whose `near` stays false for `awayFreeAfterSeconds` leaves by their own
page. Anyone can write a record, so a page plays or watches the run the host names by one-shot on `${tag}:host` as it
serves it and every few seconds after, and the player's page the run the record shows served for its own request.
`view(machine)` gives the record (`idle`, `playing` or `over`, the player, the run, the seed, the score), the
state this page plays or watches, and `scoreChecked`: whether this page's own copy of the run ended on that score, since
the score in the record is the one the player's page reported. A run that reaches the game's `mostTicks` ends where it
stands and scores what it has. `dispose()` stops the stations' timers and sessions.

Under the stations, `wireSessions(scene, room, { tag, game, tickMs })` runs any number of sessions on one one-shot
tag. Inputs go out numbered with their tick (applied before that tick's step on every page); the player's page sends a
beat with its hash at every `beatEvery` ticks (30, so twice a second at 60 ticks); watching pages run `delayTicks` (18,
0.3 s) behind, keep a checkpoint every `checkpointEvery` ticks (10, the last 30 kept, five seconds), roll back to one
for an input that arrives after its tick, ask the player's page for inputs they lost, and load a snapshot when they
join mid-run, fall twenty beats behind or find a hash that differs. A snapshot travels in parts under the one-shot
limit, one part every 100 ms, at most 64 parts and one snapshot every three seconds; a page in step ignores a snapshot
another page asked for. A page too slow to keep up slows its game rather than jumping it (`mostStepsPerAdvance`).

With `scores`, a claim starts the run on the world's score server and plays the seed it issues, and the game over
submits the run's inputs; `template/score-server/` lists the drop-and-merge game as an example in `src/games.ts`, and
replays it with the kit's own files copied into `src/kit/`. Copy them from the tag the page pins: the kit's test fails
when the template's copy differs from `src/`, and a world's copy that differs from its page's kit scores runs wrong.

The circle physics (`stepWorld(world, physics, merge)`) works in whole fine units: the template uses 1024 to a layout
unit, four substeps a tick, and a position-based solver (move, push apart, take each speed from how far the body
moved) with sleep, a mass ratio cap so a small body isn't crushed, merged bodies that grow into their gap, and a merge
hook over touching pairs in a fixed order. Every busy machine costs every page: a full container of the example's sizes
(about 80 pieces) measured about 0.1 ms a tick in Node on a desktop, unmeasured on Quest; measure a room of busy
machines there before adding machines.

## Seats, turns and tables

Tables where seated players take turns run on `wireTables` (`altspacevr-kit/features`). The world gives its game as a
pure `TableGame<State, Action>`: `fresh()`, `readState`, `readAction`, `act(state, seat, action)` returning the next
state and whether the turn ends (or null to turn it down), and `timeUp(state, seat)` for a player out of time:

```ts
import { wireTables } from "altspacevr-kit/features";
import { watchLocalPresence } from "altspacevr-kit/sdk";

const near = [false, false];
tableZones.forEach((zone, table) => watchLocalPresence(zone, (inside) => (near[table] = inside)));
const tables = await wireTables(scene, store, game, builds, {
  path: "game.tables", tag: "game-tables", count: 2, seats: 4, game: race,
  rules: { minPlayers: 2, turnSeconds: 20, freeAfterMissedTurns: 3 },
  near: (table) => near[table]!,
});
seatObjects[0][1].On("click", () => tables.sit(0, 1));
pushButton.On("click", () => tables.act(0, { steps: 2 }));
const { seats, actor, myTurn, secondsLeft, state } = tables.view(0);
```

The SDK's Seat component raises no events, so the world calls `sit` from the seat's click (or its own join button,
which calls the seat's `Sit()`) and `stand` when the player gets up. Each table keeps one record under
`${path}.${table}.record`, a key its host owns: the seats, whose turn it is, a `move` count every action names so a
repeat is stale, a `turn` count, each seat's missed turns in a row and the game's state. `sit`, `stand` and `act` go
to the table's host as requests, and the host serves an action only from the seated player whose turn it is. Turns
run in seat order once `minPlayers` sit; a turn past `turnSeconds` runs `timeUp` and passes on, a player who leaves on
their turn gets the same, a player who lets `freeAfterMissedTurns` turns run out is stood up, and a table everyone
leaves returns to `fresh()`. `view(table)` gives every page the same seats, actor, turn and state, with `secondsLeft`
counted from the host's beat.

Every table runs the room's own election (`wireRoom`) over its own candidates: its seated players in seat order, or
with nobody seated the players near it (each page writes its own `near` flag under `${path}.${table}.near`), within the room's line of
hosts. A table with nobody at it stays with the room's line. So busy tables spread over their own players' pages, a
silent table host is taken over from by the next player at that table alone, and the new host carries the turn on with
the clock it heard in the old host's last beat (`${tag}:${table}:beat`, once a second), so the old host's silence
isn't charged to the player. `hosted()` lists the tables this
page hosts. Each table host also writes the table's alive stamp, so a room arriving empty starts every table fresh.
`hostChange(table, change)` runs an async change to the game's state on the table's host alone and keeps it as a move
only if nothing moved while it awaited, for work `act` can't do, such as sealing a deal.

A game whose dealer may know every hand but nobody else may seals them in the table's state. Each page keeps a key
pair on its device, under the world's own name, and publishes the public half in its own user state; the host commits to each seat's items and
seals them to that seat's key, each player opens their own, and every page checks the openings shown at the end:

```ts
import { checkShowdown, dealSealed, openSeat, publishSealKey, sealContext, sealKeyOf, sealKeys } from "altspacevr-kit/features";
import { shuffled } from "altspacevr-kit/math";
import { deviceStorage } from "altspacevr-kit/sdk";

const keys = await sealKeys(deviceStorage(warn), "game");
await publishSealKey(scene, keys);
const context = (seat: number): string => sealContext("game-tables", 0, dealId, seat);
await tables.hostChange(0, async ({ seats }) => {
  const pile = shuffled(TILES);
  const hands = new Map<number, { items: string[]; publicKey: string }>();
  for (const [seat, uid] of seats.entries()) {
    const publicKey = uid === null ? null : await sealKeyOf(scene, uid);
    if (publicKey) hands.set(seat, { items: pile.splice(0, 5), publicKey });
  }
  const dealt = await dealSealed(hands, context);
  return { ...tables.view(0).state, dealId, sealed: dealt.seats };
});
const mine = await openSeat(keys, view.state.sealed[String(view.mySeat)]!, context(view.mySeat!));
const { held, broken } = await checkShowdown(view.state.sealed, shownOpenings, TILES);
```

`readSealedSeats(value, seats)` reads them back in the game's `readState`, a deal with no sealed seat as `{}`. An
opening the player shows travels any way the world likes (an action, a request), since one that doesn't match its
seat's commitment, repeats an item another seat's commitment holds or names one the pile never held breaks that seat
in `checkShowdown`. The dealer still reads every hand; where nobody may, the score server deals them (`serverDeals`).

## The room's look

A world's look (fog, ambient, the sun, global shader values, the sky, particles) switches between named presets the page
holds as data, and the scene's environment graph (built by the Unity package's `EnvironmentGraph`) fades it, as
`skills/switch-the-world-look` lays out.

```ts
import { wireEnvironment } from "altspacevr-kit/features";

const look = await wireEnvironment(scene, store, game, {
  path: "game.look", tag: "game-look", graph: "environment",
  skies: ["clear", "stars"], particles: ["snowfall"], effects: ["fireworks"],
  base: { fog: { colour: "#9fb4c8", density: 0.012 }, sky: "clear", shaderFloats: { _Frost: 0 }, particles: { snowfall: false } },
  presets: { day: {}, night: { fog: { colour: "#0b1020" }, sky: "stars" }, winter: { shaderFloats: { _Frost: 1 }, particles: { snowfall: true } } },
  initial: "day",
  switchers: { ownerGrants: true },
  schedule: { entries: [{ preset: "night", hours: ["20:00", "06:00"] }], otherwise: "day" },
});
const answer = look.switchTo("winter"); // { sent: false, refusal, explanation } when this player may not
look.fire("fireworks");
const { preset, previous, progress, switchers, mayAsk } = look.view();
```

The host keeps one record at `path`: `serial` and `change` (counts of writes and switches), `preset`, `previous`,
`from` (the look players saw when the switch landed, four numbers a channel in `compileLooks`' order), `fadeStartedAt`
(the host's clock) and `fadeSeconds`, `scheduled` (the schedule entry last applied, -1 for `otherwise`), `effect`
(the count of effects fired), `effectsServed` (each player's own count of effects the host served them, the last 64
players kept), and `grants` and `switchers`. Requests travel as `${tag}:ask`, each naming the count it follows (an
effect names the asker's own count, so two players firing at once are both served), so a repeat is stale; a page sends one request of each kind at a time, the next once the record shows the
last answered, so presses made together never name the same count. Every page sends its graph `${graph}:look` with `lookPayload`'s text: the
blend at this moment, the seconds left and where in them skies and particles switch, so a late joiner lands where
everyone else is and a switch mid-fade turns round from the blend on show. The host announces each effect it serves, and each
change to `switchers`, as a one-shot on `${tag}:host`; a page fires `${graph}:effect` (the effect's index) and
`onEffect` only for an effect whose sender is the host the room knows, never from a record anyone could write. The
host decides from the switchers it served or heard so announced, never from the record's list, so a record written
over the handover can't grant anyone; each announcement carries the whole list and its `grants` number, and a page that
never heard the number the record shows hosts with no granted switchers, so a missed revoke never comes back. The host serves a switch
or an effect from the owner (`fromAdmin`, or `ownsWorld` on its own page) unless `switchers.owner` is false, a uid in
`switchers.uids`, or one the owner granted with `grant` where `switchers.ownerGrants` is set; `grant` and `revoke` are
the owner's alone. With a `schedule`, the host switches at each boundary (`scheduledEntry`: the first entry whose `hours`
and `days` hold on the host's clock moved by `utcOffsetMinutes`), and a switch by hand holds until the next. A switch
asked while one is still unanswered waits and goes once it is, the latest kept; effects, grants and revokes wait their
turn and all go. Bad options throw with every problem
named; refusals and turn-downs read from `TEXT.environments`. `LOOK_CHANNEL_KINDS` and `LOOK_PAYLOAD` are the layout
`unity/Editor/EnvironmentGraph.cs` parses, and a test holds the two to it.

Presets may also name `season` and `weather`, arbitrary non-empty world-defined labels. `view()` includes both
(omitted labels are `null`). `subscribe((current, previous) => ..., field?)` immediately supplies the current
`EnvironmentState` (`preset`, `season`, `weather`) with `previous: null`, then only changes to `field`: `"preset"`
by default, or `"season"` or `"weather"`. It returns an unsubscribe; disposal clears listeners. Labels follow the
target preset when its shared record arrives, while the existing graph carries the fade. No second weather record
or graph is needed. The [season/weather method](../skills/switch-the-world-look/seasons-and-weather.md)
shows dependent graph hooks, initialization for late joiners and timing limits.

The coat the Unity package's shaders lay over a world's own surfaces reads named globals a preset sets through
`shaderFloats` and `shaderColours`, which zero leaves off: `_KitSnowAmount`, `_KitSnowSoftness`, `_KitSnowNoise`,
`_KitWetness` and `_KitGlow` as floats, `_KitSnowColour`, `_KitTint` and `_KitBakedTint` (the night tint on baked light)
as colours whose alpha is how much applies. They live in `unity/Shaders/KitCoat.hlsl`, which `Coat Lit` uses and a
world's own shaders include; a test holds the skill's table to the include. Snowfall that follows each player is a
particle system the Unity package's `PlayerSnowfall` attaches to the local player, named in `particles` like any other.

## Travel between areas

A world with several areas follows one current area the host decides, as `skills/make-scene-transitions` lays out.

```ts
import { travelVeil, wireAreaTravel } from "altspacevr-kit/features";

const veil = await travelVeil(veilShell, { sounds: veilShell.GetComponent(BS.CT.AudioSource) });
const travel = await wireAreaTravel(scene, store, game, {
  path: "game.area", tag: "game-area", initial: "hall",
  areas: {
    hall: { arrival: { point: vec(0, 0, 0), yaw: 0 }, zone: hallZone },
    yard: { arrival: { point: vec(40, 0, 12), yaw: 90 }, zone: yardZone, veil: { tint: dusk, glow: amber } },
  },
  doorway: yardDoorway, veil,
});
travel.decide("yard", { carry: true }); // on the host; false and nothing changes on any other page
travel.openDoorway(true);
const { area, standing, doorwayOpen, decision } = travel.view();
```

The host keeps one record at `path`, `guardOwned` putting it back over anyone else's: `serial` (a count of writes),
`decision` (the deciding host page's own count of its decisions in its session), `area`, `carry`, `resetAt` (the host's clock when the decision was a `decide(area, { reset: true })`,
0 when not) and `doorwayOpen`. Every page moves its spawn point to the record's area's arrival whenever the area changes. A
carry happens only on the host's own one-shot on `${tag}:host`, believed from the host the room knows, never from a
record anyone could write: once per decision, known by the sender's session as the app reports it and its `decision`, and only for a player standing in an area's zone (`watchLocalPresence`)
other than the decided one, when the decision says `carry`. A reset carries everyone standing in an area to the
arrival once, like any other decision; a joiner takes one only when it was not in the record read on loading
and is newer than its join, less a minute for clocks that disagree. No record or other host feeds a page's count, and
a page that stops hosting stops repeating its word. A joiner is weighed once when the room has settled (`ROOM_SETTLE_MS`, or `settleMs`) against the record then:
carried if it stands in another area. A player in no zone is between areas and is never carried. The doorway carries a
player on each entry while the record holds it open, unless they already stand in the current area. A carry plays
behind `veil` where both it and the area's `veil` look are given; a failed one warns with Respawn and rejoining to try.
The host repeats its latest word every 2 s for 10 s after each change, so a page that missed one is still carried, once,
and says its current state every 3 s, never with a carry past those 10 s, so a page that missed every repeat still follows the area and doorway.
A word names its page's tenure (the times it has become host in its session) and revision: a guest takes only a word outranking all
it heard from that session, and a page hosting again carries nobody until it is heard in a tenure above the last one its guests knew.
A new host that heard no host word since joining takes a record landing just after the handover; otherwise it starts from the last word it took.
Without the app's `teleport` or `spawnPoint` capability nothing moves, said once at wiring. A watch-only page carries
nobody and decides nothing. Bad options throw with every problem named; the lines read from `TEXT.areaTravel`.

An area given its `scenery`, the object holding all that needs to run only there, is switched on and off with
`SetActive` on this page alone; `skills/make-scene-transitions/switched-areas.md` says what may go under it. On are the area this
player stands in (or stood in last, between zones) and the area a respawn lands in: the room's current one, once its spawn point has moved; everything is on until a
zone reports the player, and again after `dispose()`. A carry switches the far area on, waits for the app's answer, then
moves the player; the area left goes off once the new zone reports them. A failed switch warns, moves nobody and is tried again at
the next change. A world that moves a player itself awaits `travel.ready(area)` first.

Where no one area is the room's, `wireAreaScenery` does the switching alone:

```ts
import { wireAreaScenery } from "altspacevr-kit/features";

const areas = wireAreaScenery(scene, {
  town: { zone: townZone, scenery: townScenery },
  cave: { zone: caveZone, scenery: caveScenery },
});
areas.setRespawnArea("town");
await areas.ready("cave"); // before the world's own teleport there
areas.standing(); // "town", or null between areas
```

An area made ready stays on until the player next changes area. Wiring throws for a zone inside scenery, which could never report
a player arriving, and for scenery inside another area's; it sees only as far as every object between them has a BS Object Id.

### Areas loaded on demand

An area too heavy to stay loaded comes in as its own encrypted bundle, on this page alone; how to build and host one and how heavy it
may be is in `skills/build-a-large-world/rooms-on-demand.md`.

```ts
import { onDemandAreas, wireAreaScenery } from "altspacevr-kit/features";

const loaded = onDemandAreas(scene, {
  page: document,
  areas: {
    cave: {
      title: "Cave", asset: () => "https://files.example/cave.bee", position: vec(300, 0, 0),
      marker: "CaveMarker", floor: "CaveFloor", landing: [vec(300, 0, 0), vec(300.4, 0, 0), vec(299.6, 0, 0)],
    },
  },
  onChange: (area) => showProgress(loaded.view(area)),
});
const areas = wireAreaScenery(scene, {
  town: { zone: townZone, scenery: townScenery },
  cave: { zone: caveZone, onDemand: loaded.part("cave") },
});
areas.setRespawnArea("town");
await areas.ready("cave"); // rejects with the reason when it didn't load; then the world's own teleport
```

`view(area)` is `absent`, `loading` with its progress from 0 to 1, `ready`, `removing` or `failed` with a reason to show. Ready means the
one `marker` under this request's own object and, under every `landing` point, this copy's own `floor` within 0.3 m of the point's height, found by a
ray that sees only layers players stand on and never pick things up from. A prefab gets 5 s to show itself after the app calls
it loaded, and a download with no progress for 60 s is given up. An area with no landing points throws at wiring.

`standBy(area)` switches a loaded area off, so it is neither drawn nor run but is quick to bring back, and `wake(area)` switches it on
and is true once its floor is proven again. Its view is `ready` with `isWaiting` meanwhile, and its memory stays in use. Load an area and
let it wait while a player decides at a doorway, then wake it under a closed view; `load` and an area's `ready` wake it too.

An area with an `onDemand` part is absent until something asks for it. `ready(area)` loads it, the player's arrival in another area takes it out, and
changing area while it loads cancels it. The wiring takes out only what it brought in: an area the world itself loaded to wait is the world's to remove until `ready` has been called for it. `dispose()`
leaves it as it is. Without the wiring, call `load(area)` and `remove(area)` yourself, the player moved out first. `asset()` is
read at each load; a call for another version while one still stands is refused with a warning.

In `wireAreaTravel` the same `onDemand` goes beside an area's `arrival`. Each page loads the room's area, then moves its spawn point there, and a
carry waits for the load before its veil closes. A failed load moves neither the player nor the spawn point, and the host's next decision tries
both again. The doorway carries only a player still in it once the area is there. The `initial` area can't be on demand, since players join before the page
could load it.

## Rounds, draws and player groups

A game in rounds, as `skills/run-game-rounds` lays out.

```ts
import { wirePlayerGroups, wireRounds } from "altspacevr-kit/features";
import { drawn } from "altspacevr-kit/math";

const rounds = await wireRounds(scene, store, game, {
  path: "game.round", tag: "game-round",
  roles: { red: { knownTo: "everyone" }, blue: { knownTo: "everyone" } },
  minPlayers: 4, roundSeconds: 300,
});
const groups = wirePlayerGroups(scene, {
  groups: { lobby: { spots: lobbySpots }, field: { spots: fieldSpots } }, arrivesIn: "lobby", earshotMetres: 60,
});
rounds.subscribe(({ standing, seed, phase, me }) => {
  if (standing === "playing" && me) void groups.put("field", me.number - 1);
  else void groups.put("lobby");
  if (phase === "playing") showCrates(drawn(seed, "crates", crateSpots, 6));
});
joinButton.onPress(() => rounds.join());
```

The host keeps one record at `path` through `wireHostedRecord`. `start()` answers at once with a refusal and its
explanation when the round is under way or too few have joined; the owner may start with `ownerMinPlayers`, and
hears `ownerUnknown` when they try before the app has said who they are. `gatherSeconds`
null waits for a press. `putOut` and `finish` work on the host only and return false elsewhere. A player gone from the room
for `absentSeconds` is out; a round none of its players are present for is dropped. After `resultSeconds` the next round opens with an
empty list of players, and those who joined meanwhile are in its queue. `view()` hides the roles this page's player isn't to
know; `roleOf` doesn't. Roles that can't be dealt for every count from `minPlayers` to `maxPlayers` throw at wiring.

`put` moves only this page's player. The last of several quick calls wins, and a step the app refuses warns and lets the
others go on.

### One value the host decides

`wireHostedRecord(scene, store, game, { path, tag, feature, initial, read, readRequest, answered, serve, step })`
(`altspacevr-kit/net`) is what the rounds stand on. The value travels as one text, so it arrives whole and keeps its nulls. `serve` and
`step` return the same object to change nothing. `now()` is the room's clock, which the host says every 3 s under `${tag}:clock`, so times compare across
pages whose devices disagree. `pack` gives the value a shorter stored form, which `read` takes back, and `dropped` hears of each request
that is sent no more.

## Items players hold

Who holds what, as `skills/make-an-inventory` lays out.

```ts
import { wireRoomItems } from "altspacevr-kit/features";
import type { ItemActions, ItemRules } from "altspacevr-kit/math";

const rules: ItemRules = {
  kinds: { potion: { most: 5 }, coin: {} },
  containers: { backpack: { slots: 12 }, purse: {} },
};
const actions: ItemActions = {
  drink: ({ by }) => [{ do: "take", from: { holder: by, container: "backpack" }, kind: "potion", count: 1 }],
};
const items = await wireRoomItems(scene, store, game, { path: "game.items", tag: "game-items", rules, actions });
items.onAction(({ by, action, refused }) => {
  if (refused) showMessage(refused);
  else if (action === "drink") heal(by);
});
drinkButton.onPress(() => {
  const answer = items.act("drink");
  if (!answer.sent) showMessage(answer.explanation);
});
```

`wireOwnItems({ rules, actions, starts })` gives the same calls with the player's own page as the keeper, under the
holder `OWN_HOLDER`, with no room and no shared state. `act` answers at once with the page's own check; in a room the
host decides, and a refusal it gives later comes to the asker alone through `onAction`. `change` and `reset` work only
where the items are kept: on the host in a room, always on an own page, never with a server. `itemsAfter(rules, holdings, changes)`,
`roomFor`, `slotsOf` and `countOf` are the pure rules, for menus and tests; `packHoldings` and `readHoldings` are for saves, and
`sameStoredValue` tells whether two items' data is the same. All of these are in `altspacevr-kit/math`.

`wireServerItems(scene, { url, name, rules, actions, starts, shared, partners })` gives the same calls with the world's
score server as the keeper, for items that last between visits. It answers `notReady` until the server has, adds
`refresh()` for a fresh copy and `account()` for the id another player names in a gift, and does nothing on `change` and
`reset`. The definition is a `ServerKept` that the server runs too, from its `src/world/items.ts`.

A refusal is `full`, `atLimit`, `notAccepted`, `notEnough`, `nothingThere`, `notAllowed` (the action's own words),
`tooMuch` (the shared record can't grow), `notKeptHere`, `notReady`, `ownerUnknown` (the app
hasn't said yet whether this player owns the world), `watchOnly`, or `badRequest`, a slip in the world's code or a
request no menu makes, whose explanation is for the creator. Rules with a limit that isn't a whole number of 1 or more, and `starts` too large to share, throw at wiring. An action or a listener
that throws is warned about; the action counts as turned down.

## Where players stop

Optional, with the world's own score server: anonymous totals of how far visits get, as `skills/share-state-and-sessions`
(`stop-counts.md`) lays out.

```ts
import { wireStopCounts } from "altspacevr-kit/features";

const stops = wireStopCounts(scene, { url, name: "main", edition: "1", steps: ["arrived", "first-tool", "finished"] });
stops.reached("arrived");
```

`reached(step)` counts a step and the ones before it once a page load and starts the minutes on it. `furthest()` is the place
to keep in the player's save, `carryOnFrom(place)` marks what an earlier visit counted, and `dispose()` stops it. Steps that can't work throw at wiring; a step that isn't listed is
warned about. The definition is a `StopSteps`, which the server lists too, in its `src/world/stops.ts`.

## Hold actions

A timed hold on a thing, as `skills/make-hold-actions` lays out.

```ts
import { wireHoldActions } from "altspacevr-kit/features";

const holds = wireHoldActions(scene, game, {
  tag: "game-hold", graph: "hold", holder: bar,
  actions: { pump: { zone: pumpZone, seconds: 4 }, flag: { zone: flagZone, seconds: 6 } },
  offered: (name, uid) => (name === "pump" ? pumpIsBroken() : ownerOfFlag() !== teamOf(uid)),
  onDone: (name, uid) => (name === "pump" ? repairPump() : giveFlag(teamOf(uid))),
  onOffer: (name) => placeBar(name),
});
```

The graph is `unity/Editor/HoldGraph.cs`'s, on the `holder`; `HOLD_MESSAGES` holds the words the two share, and a test holds
them together. The page says who works on what under `${tag}:work` once a second, and asks the host under `${tag}:done` until it
answers. The host allows 1.5 s for the way over, checks `offered` again and calls `onDone` once for each hold. Between a
finished hold and the host's answer nothing is offered.

## Things that give way and delayed switches

As `skills/make-parts-and-switches` lays out, both on one record of named things.

```ts
import { wireDelayedSwitches, wireGivingWay } from "altspacevr-kit/features";

const hatches = await wireGivingWay(scene, store, game, {
  path: "yard.hatches", tag: "yard-hatches",
  things: { cellar: { tries: 3, pauseSeconds: 1.5, forgetSeconds: 10 }, safe: { tries: 1, waitSeconds: 8 } },
  allowed: (name, want, uid) => want !== "open" || hasKey(uid, name),
});
hatches.subscribe((name, { standing }) => {
  if (game.isHost()) void store.write(`parts.${name}`, standing === "open" ? "1" : "0", "Hatches");
});
const areas = await wireDelayedSwitches(scene, store, game, {
  path: "yard.areas", tag: "yard-areas",
  switches: { lamps: { startsOn: true, offDelaySeconds: 15 }, sprinkler: { returns: { to: "off", afterSeconds: 60 } } },
});
areas.subscribe((name, { isOn }) => void areaRoots[name].SetActive(isOn));
```

Times are the room's (`net/hostedRecord.ts`), so a change under way survives the host leaving. A press names the turn of the
state its player saw: two at once count once. `subscribe` hands over how things stand first, with `live` false. A state the
page can't read counts as the start.

`unity/Editor/MovingParts.cs` moves the parts: under a part's `Key`, space state holds the number of its position as text,
0 for the first. A missing, deleted or too large number is the first or the last. In the first 5 s after a part appears it
shows at its place without moving there.

## Followers

Characters that find their way, as `skills/make-followers` lays out.

```ts
import { wireFollowers } from "altspacevr-kit/features";

const followers = wireFollowers(scene, store, game, {
  tag: "park-reached", followers: { dog, guide },
  onReached: (name, reached) => {
    if (name === "guide" && "place" in reached) followers.order("guide", { place: (reached.place + 1) % stops });
  },
});
followers.order("dog", { only: [ownerUid] });
```

`order` works on the host and returns false elsewhere. It is text in space state under `followers.<name>`, which
`unity/Editor/Followers.cs`'s graph reads by itself; `FOLLOWER_WORDS` holds the words the two share, and a test holds them
together. The page of the player whose copy walks it tells the host through `wireHostNotices` (`altspacevr-kit/net`), which
sends again until the host answers and counts each notice once. One reached under an order that has changed since is dropped,
and so is the same arrival told again by a player who takes over walking it. The host puts back an order anyone else writes.

## Bots

Characters that decide for themselves by the world's own rules, as `skills/add-bot-players` lays out.

```ts
import { botsToFill, wireBots } from "altspacevr-kit/features";

const bots = wireBots(scene, store, game, {
  tag: "park-bots", eyes: botsObject, bodies: { Ash: ashObject, Birch: birchObject },
  playing: () => botsToFill(["Ash", "Birch"], 6, game.room().size),
  onPlaying: (name, isPlaying) => models[name].SetActive(isPlaying),
  begin: () => ({ stop: 0 }),
  think: (bot, { players }) => (players[0]?.inSight ? { only: [players[0].name] } : null),
});
```

It wires the followers itself, so a bot's object isn't given to `wireFollowers` as well. Every 0.25 s the host sends the
scene one question with the sight lines of the bots whose turn it is; `unity/Editor/Bots.cs`'s graph answers with every
player's head, every bot's place and which lines are clear, and `BOT_WORDS` holds the words they share. Other pages ask
nothing. An order is sent only when it changes, a new `spot` only from half a metre away. A new host clears each bot's
order for a second and calls `begin` again. An error in `think` is warned about by the bot's name and stops no other bot.

`wireRounds` takes `bots: { names, fillTo }`; a bot is a player in `view()` with `isBot`, and `botUid(name)` names it to
`putOut` and `roleOf`.

## A wardrobe

Clothes players put on over their avatars, as `skills/dress-avatars` lays out.

```ts
import { wireWardrobe } from "altspacevr-kit/features";
import { deviceStorage } from "altspacevr-kit/sdk";

const wardrobe = await wireWardrobe(scene, store, game, {
  name: "Wardrobe", sets: 12, garments: { Bowler: "head", Coat: "top", Jeans: "legs" },
  storage: deviceStorage((reason) => console.warn(`Your clothes sizes aren't kept: ${reason}`)),
  carried: [lantern], mayChange: (uid) => rounds.roleOf(uid) === null,
});
wardrobe.subscribe(({ wears, sizes, isFull }) => drawBoard(wears, sizes, isFull));
```

`unity/Editor/Wardrobe.cs` builds the sets and prints these options. The host keeps one record through `wireHostedRecord` under
`wardrobe.<name>`. A press sends the player's whole outfit, and only the last one is sent again, so quick presses never undo each
other. Each change answers at once with a refusal and its explanation when it can't be asked for. The page attaches the joints of
its own player's set, tries again when the app refuses, and every 1.5 s tells the graphs what all sets show;
`WARDROBE_WORDS` holds the words the two share, and a test holds them together. `sizes` counts the steps the scene was built with.
`dispose` takes its own player's clothes off and hides everyone's on that page.

## Mounts and controls

A mount (a horse, a cart, a boat) is scene-built: a synced physics body with an SDK seat on it and a drive graph that
moves it and reads the rider's VR controller, as `skills/make-grabbables-and-seats` lays out. The page holds the rider
lock and passes on what the desktop keys and the world's own controls want; it never moves the body.

```ts
import { CONTROL_SCHEMES, rebindControls, wireMounts } from "altspacevr-kit/features";
import { findObjects } from "altspacevr-kit/sdk";

const graphs = ["Mount1", "Mount2"];
const bodies = await findObjects(scene, graphs, "a mount's body");
const scheme = rebindControls(CONTROL_SCHEMES.steer, { buttons: { jump: [] }, keyButtons: { jump: [], exit: ["Delete"] } });
const mounts = await wireMounts(scene, store, game, {
  path: "game.mounts", tag: "game-mounts", graphs, bodies, scheme,
  timing: { homeAfterSeconds: 120 },
});
mountTargets.forEach((target, mount) => target.On("click", () => mounts.ride(mount)));
const { rider, riderName, mine, asking } = mounts.view(mount);
```

`ride` and `leave` go to the host as requests naming the ride they mean; the host keeps one record per mount under
`${path}.${mount}` (`ride`, a count, and `rider`) as keys it owns, and serves a mount to one rider, one mount a rider.
The granted page sends the mount's graph every intent at 0, then `${graph}:ride` 1 (the graph takes ownership and
sits the player), then `${graph}:claim` 1 once a second while riding (the graph takes ownership again), and blocks
the app's own use of the controls its one `scheme` (the default `steer`) takes over, each the app has, except a trigger
the scheme reads (`blockWhileRiding`, on by default); getting off sends `ride` 0 and every intent at 0 and lifts the blocks, as every load
does first. `mayRide(mount, uid)`, left out for anyone, names who may ride each mount (its spawner, say): a page
doesn't ask for one it may not ride and the host turns down anyone who asks anyway. `MountGraphMessage` is every
message the page sends a drive graph, the intents among them in `DRIVE_INTENTS`. A list of schemes throws: mounts steered another way take their own `wireMounts`. `bodies` holds each
mount's root object in the order of `graphs` (it must be as long; a missing one is `null`), and its drive graph's Send
Page Message `${graph}:left` gets the rider off, as the seat tells the page nothing when they jump off. The lock is
released when the rider gets off (`dismount()`, the `exit` intent or `${graph}:left`), leaves the world, sends no beat
(`${tag}:beat`, every `beatSeconds`, 5) for `silentReleaseAfterSeconds` (20), or is teleported off the seat more than two seconds after getting on; a page
that finds its player riding from before it loaded sends `ride` 0 and every intent at 0, then lets go. A rider's page
acts on a record that drops them only once it has stayed two seconds, as any player can write it and the host puts its
own back, and gets back on if the host's record returns. A new host takes on a record with a higher ride written in its
first three seconds, as its predecessor's last grant. `sendsPerSecond` must be a positive finite number. A mount ridden
and then left free for `homeAfterSeconds` (90) is sent `${graph}:home` once, from the host's page. The drive graph
reads the VR controller itself; `wireMounts` watches only the scheme's desktop keys (`watchControls` with
`devices: "keyboard"`) and steers with them. `steer(intents)`, which the keys feed and a world's own control can call
too, passes `moveX`, `moveY`, `turn`, `jump` and `action` to the ridden mount's graph as
`${graph}:<intent>`, each only when it changes and at most `sendsPerSecond` (10) times a second, the latest value
landing last; a page that rides nothing sends nothing. The graph takes these beside its own controller read.
`holdTurn(turn)` holds a turn (a wheel the rider holds) that replaces the keys' `turn` in every send until it is
`null`, while `moveX`, `moveY` and the buttons stay the keys'.
`view(mount)` gives the ride count, the rider and their name, whether this page's player rides it and whether it is
still asking; `riding()` names the mount this player rides, and
`onRidingChange(listener)` hears them get on (the mount) and off (null) however it happened, returning its unsubscribe.

Not yet confirmed in the app: a new host also takes on a free record its predecessor wrote at the ride it saw, the
host writes every record again every `timing.resendSeconds` (10), and `await mounts.newVisit()`, in the world's
`resetGame`, gets this page's player off, drops a ride it is still asking for (a late grant is handed back), has the
host free every ridden record and sends each graph `${graph}:home`, settling once those writes land and the messages
are sent so a leaving page stays alive for them. `SendToVisualScripting` settles once a message is sent, not once the
graph acts, and a graph whose seat is still taken may ignore that home, so the host's idle home `homeAfterSeconds`
after the record went free sends it again. A call during a running reset gets that same reset. It resolves `true`, or `false`
with one warning when the app turned a free record down twice, so the mount may stay held until the next host's resend.

`watchControls(scene, { scheme, onChange })` turns the app's `key-press`, `key-release`, `button-pressed`,
`button-released`, `controller-axis-update` and `trigger-axis-update` events (only the first two with
`devices: "keyboard"`) into `ControlIntents`: `moveX`, `moveY` and `turn` from -1 to 1 in tenths, and `jump`, `action`
and `exit` held or not, told to `onChange` only on a change. A scheme names its bindings as the SDK's enums do
(`BS.KeyCode`, `BS.ButtonType`, `BS.HandSide`), read once the app has loaded, and a name the app lacks is warned about once. `steer` is the default (left stick and W and S drive, its
sideways and A and D turn), `twin-stick` moves on the left stick or W, A, S and D and turns on the right stick or U
and O, and `throttle` drives with the left trigger; all three jump on the right A or Return,
act on `TRIGGER_ACTION` (the right hand's only in `throttle`) or 4, and get off on B, Y (which also opens the app's
menu) or Backspace.
`takenControls(scheme)` names the app's controls a scheme takes over. A scheme with `jump` bound takes the right A,
which stops a jump from getting a headset rider off the seat, so a ride that doesn't use jump leaves it unbound
(`jump: []`). `rebindControls(scheme, changes)` replaces only
the entries named. `APP_DESKTOP_KEYS` names the app's own desktop keys and what it does on each, and the mapper throws
on a scheme binding one (`appKeyBindings(scheme, leftStickBlocked)` lists them), naming each key, its intent and the
app's use. W, A, S and D are the desktop standard for driving: blocking the app's left stick also stops walking on
desktop, so `wireMounts`, which blocks it while riding, frees them, and `watchControls` takes `leftStickBlocked: true`
from a page that blocks it itself. The mapper underneath (`createIntentMapper`) is pure, so anything else a player steers
can take the same intents.

```ts
import { wireSteeringWheels } from "altspacevr-kit/features";

const wheels = wireSteeringWheels({ mounts, wheels: [{ mount: 0, wheel: cartWheel }] });
```

`wireSteeringWheels({ mounts, wheels, shape })` steers a mount from a wheel its rider grabs and turns. Each wheel names
its `mount` and the grabbable `wheel` on its hinge, a child of a column fixed to the mount at the wheel's centred
rotation, and optionally the hinge's `axis` in the column's space (default +Z). The rule: the axis points away from the
rider, and the rim's top turning to their right steers right. While this page's player rides that mount and holds the
wheel (either hand, or both), the page watches the wheel's local rotation, which the mount turning leaves alone, reads
its twist about the axis (`wheelAngle`) and maps it to a `turn` from -1 to 1 (`wheelSteer`): nothing inside
`deadZoneDegrees` (5), full at `rangeDegrees` (135, under 180, the hinge's limit), in steps of one over
`stepsPerUnit` (10). That turn goes to `mounts.holdTurn`, which merges it into the keys' intents (`withWheel`) at the
mounts' rate, so throttle and buttons stay the scheme's; once the rider lets go it holds `null` and the keys steer
again. In VR the drive graph reads the controller itself, and the wheel's turn arrives as the page's `turn` intent, which
the graph takes when it is further from zero than the stick. A grab from a
player not riding that mount is let go at once (`ReleaseGrab`) and steers nothing, and a rider who gets off holding
the wheel lets go of it, by exit, `dismount()` or anything else (`onRidingChange`). `turn()` gives the wheel's current turn, or null while nobody on this page holds it.

The kit ships as built JavaScript with type declarations (`prepare` runs `tsc` on install, since Node won't strip types
inside `node_modules`). A world pins a tag, so a kit change reaches it only when the world moves its pin. Use the newest tag
(`git ls-remote --tags --sort=-v:refname <kit repo> | head -1`, or the repository's Tags page):

```sh
npm install altspacevr-kit@git+https://github.com/your-account/AltspaceVR-Kit.git#vX.Y.Z
```

then set the dependency to the shorthand, which the lockfile resolves the same way:

```json
"dependencies": { "altspacevr-kit": "github:your-account/AltspaceVR-Kit#vX.Y.Z" }
```

Then copy that tag's skills into the world, where agents look for them, and again after every pin move, in `page/`
(`--no` runs only the kit installed there, never a package of that name fetched from the registry):

```sh
npx --no altspacevr-kit-skills
```

The same command wires the kit's skill hooks into the world's `.claude/settings.json` (Claude Code) and
`.codex/hooks.json` (Codex), merged with the world's own hooks and settings. At the start of a session they add the
kit's status line, its core rule and, at most once a day, news of a newer kit release. With each request they add a
skill check: the skills that may match, each for the agent to answer yes or no and open before acting, and, where a kit
feature fits, what the app has for it and what the kit's adds. The status line also counts new console warning/error
groups from Editor.log with the Unity audit's shared rules. The guard hooks read what the kit's Unity tools write to
`Library/AltspaceVRKit/guard-status.json`: before a shell or MCP call they refuse a bake with a baker other than the
world's, and a build while the lighting guards report a fault or the scene was saved after its last
`KitRuleReport.Report()`; at the end of a turn that saved the scene they ask once for those checks
([light-a-world](../skills/light-a-world/SKILL.md) has the lighting guards). Claude Code's settings also get
`skillListingBudgetFraction`, so its skill listing keeps every kit skill's description, unless the world sets its own.
Agents load hooks and skills when a session starts in the world root, so start a
fresh session there after the first sync. `npx --no altspacevr-kit-skills status` prints the same status line at any
time. Every rule the kit enforces has its own switch, listed below.
the sync takes out the kit's wiring and leaves the world's own. Codex runs a project's hooks only once the project is
trusted and the hooks are reviewed in `/hooks`.

### Switches

Each rule the kit enforces is on by default and has its own switch in the page's `package.json`, read by the agent
hooks, the page build and the kit's Unity tools alike. Set one to `false` to turn that rule off, for example
`"altspacevr-kit": { "skillCheck": false, "staleBakeGuard": false }`; `skillHooks` takes effect after the next sync, the
others at once.

| Switch | What it holds back |
| --- | --- |
| `skillHooks` | every agent hook the sync wires (status line, skill check, guard hooks); the sync takes out the kit's wiring and leaves the world's own |
| `skillCheck` | the yes/no skill check with each request; a plain list of the skills that may match is added instead |
| `bakerGuard` | a bake or build with a baker other than the world's ([light-a-world](../skills/light-a-world/SKILL.md)) |
| `compileGuard` | a bake while scripts or packages wait to compile |
| `staleBakeGuard` | a build whose lightmaps no longer match the scene |
| `checkedBuildGuard` | an agent's build while the saved scene hasn't had `KitRuleReport.Report()` since its last save |
| `checksBeforeDone` | ending an agent's turn after a save before the checks ran |
| `worldAssetGuard` | a page or world build whose page lacks its `world-asset` attribute ([publish-a-world](../skills/publish-a-world/SKILL.md)) |
| `spawnFloorGuard` | a build whose spawn has no floor |
| `unbakedLightGuard` | a build shipping a Baked light without its bake (it ships switched off) |
| `askBeforeBake` | an agent's bake before the creator says yes; off, the session start tells the agent it may bake without asking, and the guards above still apply |
| `handEditGuard` | a generator's rebuild over objects edited, added or deleted by hand since its last run; off, the run goes on and logs what it may replace, so save and commit the scene first ([generate-geometry](../skills/generate-geometry/SKILL.md)) |

A switch set in `~/.altspacevr-kit.json` (for example `{ "askBeforeBake": false }`) holds for every world on that
computer, whichever agent runs, and a world's own setting wins over it.

The agent app has its own permission check, which no kit switch reaches: it can still ask before running the bake
command. A creator who wants it not to adds an allow rule for that command themselves, never an agent for itself:
[Claude Code permissions](https://code.claude.com/docs/en/permissions) and
[Codex rules](https://developers.openai.com/codex/rules) say how.


The world's checks build on the kit's:

- `biome.jsonc`: `"extends": ["altspacevr-kit/checks/biome-base.jsonc"]`, then the world's own `files` and one `overrides`
  entry per area with `noRestrictedImports`.
- The style test imports `altspacevr-kit/checks/style-rules` (`stackedComments`, `jsDocBlocks`, `moduleScopeMutables`,
  `singleLetterNames`, each taking the root and the files to read) and adds the world's own rules.
  It may also log the optional reports, which never fail it: `deviceClockReport` (Shared events, above) and
  `kitFeatureReport`, one block naming each line of page code that hand-rolls a kit feature (an owner check beside
  `SetActive` instead of `wireVisibility`, a one-shot request loop that writes shared state instead of `wireRequests`),
  as a suggestion ("the kit has `wireVisibility` for this; see skill share-state-and-sessions") that the agent passes
  under WORLD.md's core rule, for the creator to choose; `kit-feature-exception: <why>` records an intentional exception.
  `reimplementsKitFeature` is the rule under it. `npm run check` runs the test, so both show before every upload.
- `node node_modules/altspacevr-kit/checks/check-boot.mjs src --entry src/main.ts --bundle <built script>` loads every module
  without `BS` under Node's type stripper, then evaluates the bundle against a stub window.
- `jscpd --config node_modules/altspacevr-kit/checks/jscpd.json --threshold <what the tree meets> <folders>`.
- `checks/world-checks.yml` and `checks/sdk-watch.yml` are the CI to copy once: each calls the kit's own workflow at the tag it names, so moving that tag with the page's pin updates the world's CI. The world checks also have a `secrets` job: it scans each pull request's and push's new commits for keys and tokens with gitleaks, and the run summary says what it found and how to fix it.
