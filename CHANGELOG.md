# Changelog

What each release of AltspaceVR-Kit holds. Work merged since the last release waits under Unreleased until the next
tag. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow
[Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added

- A wardrobe for players: `wireWardrobe` (`altspacevr-kit/features`) keeps who wears what and in which size, hangs the clothes on
  their player for everyone to see, remembers the sizes for the next visit and frees the set of someone who leaves.
  `Tools > AltspaceVR-Kit > Build a wardrobe` makes the sets from the creator's own garments, with the graphs that fit them to
  each avatar, bend them with the body and keep sleeves on the arms in the wearer's own mirror.
- Skill `dress-avatars`: how to cut, size and check clothes worn over any avatar, and what a world can't do, such as
  hiding what the avatar already wears.

### Changed

- The page build keeps its source map in `page/.maps/`, which stays out of git, and removes the one an older kit left in `Assets/WebRoot`.
  Uploads no longer report `script.js.map` as a file worlds can't serve.

### Fixed

- A host that lost its connection for a moment, came back and found that the room had gone on with another player gives way to that player
  within moments. Since 0.81.0 the two often ran the game side by side for seven seconds or more.
- Two pages that take the game from the same silent or departed host settle on one of them within about 20 seconds. Before, neither ever gave way.
- The environment graph still shows looks once its scene has been saved and opened again. The number its format check compared with was
  lost on saving, so no season, fog, sun or sky changed. A world that has the graph builds it once more with
  `Tools > AltspaceVR-Kit > Build environment graph on selection`, with the object that carries it selected, or with its own call to `EnvironmentGraph.Build`.

## [0.82.0] - 2026-12-31

### Added

- A world built before the kit went in gets one comparison: the agent reads what the world built itself, says what the app or
  the kit has for it, what is worth switching and what to leave, and converts only what the creator picks.
- The world rules every session loads now list what the kit already solves, by need, and say where to look each one up.
- 12 features the skill index left out are in it, among them pools of sounds and effects, a player's saved choices, a daily
  seed and presence in a zone.
- `npm run check:names`, part of `npm run check`: fails when a skill or doc names a kit file or function the kit doesn't hold.
- A session's start line, and `npx --no altspacevr-kit-skills status`, say when the page asks for another kit release than the one
  installed on this computer, as after pulling a moved pin, and how to install it. The update note then counts from the release asked for.

### Changed

- The lowest headsets to build for are now Quest 3 and 3S, in the world rules and every skill, as Meta is ending updates for Quest 2
  and Quest Pro. A world that still wants to serve older headsets gives them a lighter version with the SDK's Platform Filter.
- The ten longest skills are now short, with their details in files beside them, one topic each, and each skill says when to
  open which. An agent reads less for each task. No method was dropped. A link to a section of one of them may need its new file.
- The skill sync points the SDK links in every file of a skill at the docs of the SDK the world has installed, not only in `SKILL.md`.
- `npm run check` fails on a skill over 20,000 characters and on a file beside a skill that the skill never links.
- Skill `cull-what-cannot-be-seen` is a shorter method that no longer names editor tools the kit never held.
- Skill `build-a-snippet` starts from the SDK's one `.bee` file for both platforms instead of two plain bundles.

### Fixed

- The kit update note reaches the agent whole from a world many releases behind. Claude Code cut it to a short preview before,
  which left out the breaking changes and in some worlds the note itself. Breaking changes now come first with all their
  migration steps, then a few lines from every release.
- Skills no longer say what the SDK or the kit's own code contradicts. Among them: switching SSAO off does change the world on Windows,
  a browser's rolloff has no effect on Quest, the desktop laser isn't limited to about 3 m, `padding` takes a shorthand, the
  app can stop a player moving, page gravity needs scripts allowed to change physics, held objects can be handed from player to
  player, and Play mode has a world owner to test with.
- Skills no longer send an agent to scripts, functions and tools that exist in no kit release.
- `template/score-server` installs `ws` 8.23.4, which closes four high-severity advisories. Only `npm run dev` uses it; a deployed server
  never runs it. A server already copied from the template gets it by adding the template's `overrides` to its `package.json` and running `npm install`.

## [0.81.0] - 2026-12-31

### Added

- `onDemandAreas` brings an area in from its own file while players are in the world, checks its floor before anyone is moved there, and
  takes it out again so its memory comes back. Given to an area's `onDemand` in `wireAreaScenery` or `wireAreaTravel`, it
  loads before the player goes there and leaves once they are elsewhere, beside areas that are only switched. The loader it
  comes from ran in the app on a Quest 3S with one player; this version passed in the editor's Play mode.
  Its join with those two is tested in simulated rooms only.
  A loaded area can wait switched off (`standBy`, `wake`), as at a doorway where a player is still deciding.
- Skill `build-a-large-world`: `rooms-on-demand.md` now says where to host an area's file, what an area costs on a Quest 3S in
  memory, frame time and triangles, and what is untested. `template/area-files/` is a small Cloudflare Worker that hosts them.
- Skill `measure-performance`: compare GPU times at one clock, and read frame rate and memory over ADB.
- `wireBots` runs characters by rules a world writes: the host's page thinks for all of them in steps, seldom when nobody is near, a
  follower graph walks them, and the next host carries on. `botsToFill` gives their places up as players arrive, and `wireRounds`
  takes `bots` to fill a round. Tools > AltspaceVR-Kit > Make selection bots builds the scene side. New skill
  `add-bot-players`. Tested in simulated rooms; untested in the app.
- `wireFollowers` takes two more orders, `spot` to walk to any point and `stand` to be there at once, and `orderOf` says which order one
  is under. Run Make selection a follower again on characters from an earlier version to use them.
- Every room mirrors itself by default. On PC some shaders, players' own mirror items among them, never read a room's reflection probe,
  only the scene's one default picture. Tools > AltspaceVR-Kit > Lighting > Make reflections follow the player's room builds a graph
  that keeps that picture on the room the player stands in, on their own device. Run it after a bake. Untested in the app.
- `KitRuleReport` has four new rules: `room-reflections` names glass, metal and polish that mirrors another room, the outdoors
  or nothing, `indoor-probes` those without Box Projection, `probe-pictures` those without a picture, and `default-reflection` a
  default picture that doesn't follow the player.

### Changed

- Skill `light-a-world` no longer recommends a neutral gradient as the scene's default reflection, which leaves those shaders
  showing no room at all. Its reflection method, box projection indoors included, is now in `reflections.md`.

### Fixed

- A host whose connection dropped and came back could keep showing the round, or any other shared record, it had carried on
  alone, until the new host next changed it. With `wireRoom`, a page that stops hosting now always takes on what the room
  holds. Tested in simulated rooms; untested in the app.
- A host the room lost from its player list for a few seconds, without its own page noticing, could go on hosting beside the one the
  others had chosen until somebody left, so players saw the game jump between two versions or stop. With `wireRoom`, a page that took
  the game from a host the room had lost now gives it back once it has heard that host for 12 seconds, and the host that goes on
  writes the records kept through `guardOwned` again, so everyone ends on its values. A player's announced build now stays for a
  minute after they leave, as one dropped at once kept a returning host from ever hosting again. Tested in simulated
  rooms; untested in the app.
- Two players who took over from each other at almost the same moment could each go on following the other, so nobody ran the game.
  With `wireRoom`, a page that withdraws its claim now hands the game over to the host it withdraws for. Tested in simulated rooms;
  untested in the app.
- `findObject` and the lookups beside it could return an object already taken out of the scene once another came in under the same
  name, as in an area loaded a second time. They now return the one that is there.

## [0.80.0] - 2026-12-28

### Added

- What players hold: stackable items, ammo, currencies, equipment slots, chests and things on the ground, with the new skill
  `make-an-inventory`. A world names its item kinds, containers and actions; the kit moves items whole or not at all, so
  none double or vanish. `wireRoomItems` lets the room's host keep them for everyone, `wireOwnItems` the player's own page;
  neither needs a server. Menus, prices and spawning stay the world's. Untested in the app.
- Optional: `wireServerItems` keeps items on the world's own score server, for collections, wallets and shops that last
  between visits and hold against a changed page. The server runs the same rules and actions from `src/world/items.ts`, does
  each ask once however often it arrives, and moves things between two players whole or not at all. `/items/forget`
  drops what it keeps for one account. A server that is updated needs the new `src/world/items.ts`; a world without lasting
  items leaves it empty. Untested in the app and on a deployed Cloudflare server.
- `make-an-inventory` has tested examples of selling back to a merchant and of a stall where players sell to each other, for
  the room's host and the server alike (`trading.md`). Untested in the app.
- Optional: `wireStopCounts` and the score server count at which step visits end and how long players stay on one, to
  rebalance a world by. Only totals are kept, never who, where or when, and nothing is counted until a world lists its steps in
  `src/world/stops.ts`. `npm run stops` prints them. A server that is updated needs the new file, empty if nothing is
  to be counted. Skill `share-state-and-sessions`, `stop-counts.md`. Untested in the app and on a deployed Cloudflare server.
- `wireHostedRecord` takes `pack`, a shorter stored form, and `dropped`, which hears of a request that is sent no more.
- Areas far apart can switch off whole, graphs included, on each player's copy while they are elsewhere: give an area in
  `wireAreaTravel` its `scenery`, or use `wireAreaScenery` alone. The far area is on before the player moves, and the old one goes
  off only once they have arrived. In a trial with two areas the editor's frame went from about 15 to 8 ms; memory stays the
  same. Untested in the app and on a headset. Skill `make-scene-transitions`, `switched-areas.md`.
- Games in rounds, with the new skill `run-game-rounds`. `wireRounds` runs them for any world: players join, roles or teams
  are dealt in any number, secret or open, players go out, and the world's own rule or the last side left decides.
  `drawn(seed, name, items, count, fits)` picks the same things on every page, with limits such as one per area.
  `wirePlayerGroups` keeps a lobby, teams or players who are out in separate places, with their respawn point and settings,
  and names groups close enough to hear each other. Untested in the app.
- Hold to complete an action (revive, repair, capture, open, disarm), with the new skill `make-hold-actions`:
  `wireHoldActions` on the page, and a graph and progress bar the Unity package builds from Tools > AltspaceVR-Kit > Build
  hold graph on selection. It works with either hand, on a keyboard and by press-to-start. Untested in the app.
- Parts that move between saved positions (drawers, lids, levers, hatches, bridges), from Tools > AltspaceVR-Kit > Moving
  parts, with no page script: one shared graph, contents that show only while a part is open,
  something that is there only at rest, a sound for each way it moves, and parts that move together.
  `wireGivingWay` is for things that take several tries or a wait before they open, and `wireDelayedSwitches` for a switch
  that changes an area some time after the press. New skill `make-parts-and-switches`. Untested in the app.
- Characters that find their way to a player or a place (pets, chasers, guides, patrols), with the new skill
  `make-followers`: `wireFollowers` for the orders, and a graph from Tools > AltspaceVR-Kit > Make selection a follower.
  Untested in the app.
- `wireHostedRecord` keeps one shared value the host decides on: players ask, the host answers, and the next host carries
  it on, its times on one clock for the room. Untested in the app.
- Skill `build-a-large-world`, `rooms-on-demand.md`, covers loading a room on demand, checking its floor and getting back
  safely before unloading it. Tried in the Windows editor; untested in the app. The skills also cover dark vertex colours
  turning white, item swaps, joining a full game when a slot opens, round endings with spectators, reopening saves and
  checking playback after reconnect.
- The score server keeps a player's newer progress when one account is open on two devices. Every kept save has an id and names
  the save it grew from; one that grew from an older save is refused (`save-behind`), and that page stops saving the slot
  until it loads again. `onSaveBehind(slot)` on `scoreServer` lets the world decide what the player sees. A lost answer never
  counts as falling behind, and a page open since before a restored backup can't write over it. To update a world with a
  server, copy the template's `src/core/` and `scripts/`, deploy the server, then move the page's pin; saves are kept, and
  pages from before this keep working as they did. Untested in the app.

## [0.79.0] - 2026-12-27

### Changed

- The kit now teaches an order for who runs a shared game: nobody where the values can merge, else the page of the player
  using the thing, and only then a host, the app's object ownership (`wireObjectHost`) before the kit's vote
  (`wireRoom`). It is in `share-state-and-sessions`, Who runs a game. `wireRoom` works as before, and no world has to change.
- **Breaking:** F, J and L count as the app's own desktop keys: F drops a player into free fall once they turn that
  shortcut on, and J and L sway the hips. A control scheme that binds one now throws. The kit's schemes act on 4 instead
  of F, and `twin-stick` turns on U and O instead of J and L. Move a world's own bindings, and any on-screen help that
  names these keys, to others.
- **Breaking:** `wireMatchHost` returns a promise. A world that calls it before its player is in the room must now await
  it before reading who hosts. Called with the player already in the room, it needs no change.
- The page package's docs say what two players in the SDK's local multiplayer saw with `wireObjectHost` when the host
  left, froze or lost the connection. The app, a headset and `wireMatchHost` in a real match are still untested.

### Added

- `wireSharedProgress` (`altspacevr-kit/net`): things players clean, dig, build or collect together, shared with no host. Late
  joiners, two players at once, a lost connection and a wrong clock all end on the same values. Skill
  `share-state-and-sessions`, `shared-progress.md`, says what it doesn't suit. Untested in the app.
- Unity package: `Tools/AltspaceVR-Kit/Measure graph cost` lists what each kind of script graph costs a frame in Play mode, costliest
  first. Skill `author-creator-graphs`, `resting-graphs.md`: how a graph rests while no player is near and still hears its events.
- Skill `make-sounds`, `player-voices.md`: a place the whole room hears, with a switch, and an echo on voices that belongs to one
  room. Both work in the app; not measured on a headset.
- Skill `build-game-props-and-effects`, `hold-a-player.md`: hold a player still in a pose for a moment (freeze tag, a stun, knocked
  out, caught) with a hidden seat. Works in the app with two players.
- The rules every agent reads first now say to build for VR first with a PC way wherever it applies, and to support seated,
  one-handed, colour-blind and hard-of-hearing players where the design allows. Skill `design-for-comfort-and-access` says
  how: a plan of each action's VR, PC and one-handed way, a check for colour-blind players, and what to do when a design
  can't fit a point. Its access points now follow the design instead of being absolute; the flash limit always holds.
- Claude outside Claude Code (a normal chat, Cowork or a cloud session) now tells the creator, before any setup, to use
  Claude Code in the world's folder, and how to get there. Other agents skip this. It is in the steps for an agent given
  the kit's link, the skill `onboard-a-new-creator` and the README's quick start.
- Skill `write-the-page-script`, `taken-buttons.md`: how to check in the app whether a key or controller button is
  already taken, where the known ones are listed, and which of them a page can block.
- `roomJoined(scene)` tells a page started in the loading screen when the room's values are there to read. The page
  package's docs show how a world starts in two steps, so saves, shared values and web sound no longer wait for the
  world to load. Untested in the app.

### Fixed

- A page that calls `wireRoom` from the loading screen no longer runs a second game beside the room's host. Until the
  player is in the room, the app answers as an empty room does, so the page named itself host, and when the room's
  values came late it kept the role. The two hosts then undid each other's records: another player's arcade game went
  back to its start screen in the middle of play. `wireRoom` now waits until the player is in the room. Nothing
  changes in a world's own code, and a page whose player is already in waits for nothing. A player who gets in more than
  20 s after the world loads can still end up beside the room's host. Untested in the app.
- `wireObjectHost` and `wireMatchHost` wait the same way. A page calling `wireObjectHost` from the loading screen heard no
  host there, and on arrival it took the object from the one running the room. A match's host still loading ran the game
  before it had the room's values. Untested in the app.
- `wireTables` and `wireAreaTravel` start counting once the player is in the room, so a slow load can't make them act on
  what the last group left behind.
- `roomJoined` no longer takes an empty snapshot for an empty room before the player is in it, and it resolves once the
  store's watchers have heard the room's values rather than just before.
- A page that starts after the app handed over the room no longer misses what the room holds. It found single values but
  no objects, so a mount's rider, a machine's or table's state, the players' builds and the alive stamp stayed unknown
  until they next changed. That could leave two hosts, or reset the game of a player who was alone and came straight
  back. `createStore` now starts from the app's own copy of the values, and a watcher added later is told once, as not
  live, what its key holds. Nothing changes in a world's own code.

## [0.78.0] - 2026-12-26

### Changed

- The app's own features come first. The world rules, the agent hooks, the template and the skills now tell an agent to
  start from what the SDK has, and to offer the kit's version only where it adds something the world needs, naming what.
  The creator chooses. The skill index says for each kit feature what the app has and what the kit adds.
- Menus and boards start from the SDK's UI Panel and UI Kit. `constructsUi`, which fails a world's direct use of them, is
  now an optional rule for worlds that want every panel in one theme. A world whose style test runs it can drop it.
- What `write-the-page-script` said about screens drawn in HTML is in its own file, `page-screens.md`.
- A world's `AGENTS.md` made from an older template still says to use the kit's solution first. Replace that paragraph
  with the one in `template/AGENTS.md`.

### Added

- Who runs the room is a choice. `wireObjectHost` lets the owner of a hidden synced object host, `wireMatchHost` the
  host of the app's own match, and `wireRoom`'s election stays as it is. Mounts, stations, looks, sound groups and area
  travel take any of them. The page package's docs compare them. The owner's behaviour was seen with two players in the
  SDK's local multiplayer; both are untested in the app.
- Skill `light-a-wall-from-a-video`: a glow behind a video screen that follows the colours of the video, as one even
  strip that doesn't flicker with subtitles or credits. It holds the shader code and the settings to start from. It is
  tested in the editor's Play mode; the averaged map in the released app and all of it on a headset are not.
- `make-scene-transitions`: one graph for the whole world that keeps a held object in the player's hand through any
  teleport. Without it the object stays behind, flies after them and can drag them into a wall. Walk-through
  portals work in the app; the other teleports are tested in the editor only.
- A `handEditGuard` switch, on by default, lets a creator turn off the stop before a generator rebuilds over hand edits,
  per world or for every world on a computer. With it off the run goes on and logs which objects it may replace.
- Skill `make-doors-and-lifts` has a Moving platforms section for decks, moving floors, turntables and lift cars: always
  add a Ride Zone, or other riders lag behind on the platform. It also says how a platform carries its riders by friction
  and when a lift still needs `TeleportTo`.

### Fixed

- A host who leaves and comes straight back no longer runs the room beside the player who took over, for good. The new
  host now writes its own name as host, as the leaving page can close before its write goes out, and a page that comes
  back to its own name follows the next in line at that host's first beat or snapshot, and anyone else after 6
  seconds. Every version with `wireRoom`'s handover has the fault, 0.76.0 and 0.77.0 included. Nothing changes in a
  world's own code.
- A handover that a hung connection delivers late, or two that cross, no longer leave two hosts: one of the two pages
  gives way within about 18 seconds after they hear each other.
- A host whose connection drops long enough to be taken over from no longer gets the game back the moment they return.
  Their page saw everyone else leave meanwhile and dropped their builds from the room's list, the new host's with them, so
  the new host passed the game on. A page now drops a player's build only once it knows its writes reach the room. A world
  that calls `builds.prune()` itself passes the time its last answered write was sent.
- A host who leaves and is back within about 3 seconds no longer runs the room beside the player who took over. Any
  host whose page reconnects now follows the next in line at that host's first beat, as one that reloads does.
- A new host no longer waits up to a minute to take over in a room where the game changed hands often. Every handover
  counted as a lost claim and made the next wait longer; now only a claim that was overwritten does. The console says
  that this page takes over only when it does.

## [0.77.0] - 2026-12-25

A world with a score server updates both: redeploy the server first, then publish the page. The page alone fixes
everything but the refused saves and the blanked names. Its README's new Update a server that has saves has the steps.

### Added

- `scoreServer` takes `latestSave(slot)`, which returns what the page holds for a slot now. With it a failed save goes
  again by itself, after 30 seconds and then less often, up to every 5 minutes. Give it when a page may save nothing
  more after a failure.
- Score server: backups and restores, closed until `npm run set-backup-secret` gives the server a secret of its own.
  `npm run backup` copies every table to a file, `npm run deploy` takes one first, `npm run restore` puts one player's
  saves or everyone's back, and `npm run check-backup` runs a backup's saves through a new build's rules. A server
  already live needs one deploy of this version first.
- `generate-images`: a skill for making pictures (card and header images, logos, posters, textures) with whichever image
  tool the creator has, such as Codex, Antigravity, Grok Build or an image API. It covers what a run costs, prompts with
  reference screenshots, transparent backgrounds and checking the result.
- Two shaders in the Unity package, Deep Box Panel and Deep Box Object, make a flat panel show a deep box with real
  objects moving inside. The windows skill says when to use them, when the SDK's own portal, Stereo or Parallax fits
  better, and how to set them up. The frame time on a headset is not yet measured.

### Fixed

- A request or role token that never answers no longer holds back every later save for the rest of the visit: each
  gives up after 30 seconds.
- Saves made while the server was silent go up as one, the newest, when it answers again. They used to go up one after
  another, so a server that checks saves refused them and every later one of the visit.
- A save is no longer dropped when the app has no role token yet or the server's settings are briefly wrong; it waits
  for the page's next save. A run's submission is tried twice more when the server can't be reached.
- A page whose `loadSave` failed no longer saves its blank start over the player's stored progress: the slot takes no
  saves until it has loaded, a save made before the first `loadSave` is dropped, and the player is told. A page has to
  ask again after a failed load.
- An error in the page's `onSaved` no longer loses the other slots saved with it.
- Score server: `boundedGain` no longer refuses honest saves for the rest of a visit after one that travelled slowly.
  Time a field didn't use carries over, up to a minute, and each field starts with that minute once. It also starts a
  field added to an existing slot at its `allowance`.
- Score server: a save sent before the page knows its player's name keeps the name the boards had.
- `savedChoices` keeps a choice of a field that has no default instead of dropping it on the next visit.
- The score server's guide says to give each world its own Worker name, since two worlds under one name share their
  saves, what never to change once players have saves, how to update a live server, how often to save on a free plan
  and how to copy a running server's database.

### Changed

- **Breaking:** the skill `build-a-low-poly-landscape` is now `build-a-landscape`; run `npx --no altspacevr-kit-skills`
  after moving the pin, and update any link to the old name in a world's own docs.
- Landscape guidance picks the world's style first instead of assuming low-poly, keeps the low-poly method as one
  option, and says plainly that the kit has no proven method for realistic landscapes yet. Foliage, surface and particle
  advice in the other skills names the style it suits.
- Vehicle guidance keeps the seat's own jump exit on and turns it off only when jump does something on the vehicle; then
  it asks for an exit button riders can see, with teleporting as a second way off. A vehicle that doesn't use jump leaves
  `jump` unbound in its control scheme, or headset riders can't jump off.

## [0.76.0] - 2026-12-25

### Fixed

- Two pages no longer go on hosting the same room for good after the host's connection hangs for about 9 seconds or
  more. The page that was cut off follows the host the room chose meanwhile, about 6 seconds after it hears it, and
  shows that host's game; what it did while cut off is lost. A page that took the role hands it back after 12 seconds
  to a host that never gives way, such as one on an older kit. Two pages that are both on an older kit stay split.
- `sharedStateAvailable` asks again for up to 20 seconds while a page is still joining, instead of leaving it running
  its own game beside the room's for the whole visit after one failed read.

### Added

- `Store.catchUp()` hands every watcher the room's current value again. A hand-written stand-in for `Store` needs it.
- The skills follow SDK 4.0.50: making players tiny or giant, taking avatars along in a black-and-white look, walk
  styles in place of an avatar's own walk clips, and the Builder's Mesh memory warning. `SetPlayerScale`,
  `SetPlayerHeight` and `SetAvatarSaturation` are declared for page scripts.

## [0.75.0] - 2026-12-25

### Fixed

- `bindSceneExport` looks again while an exported object is absent from the page's object table, for up to a minute,
  instead of reading the table once and naming every object it hasn't seen yet missing for the rest of the visit.

### Added

- An `askBeforeBake` switch lets agents bake without asking first, set per world or for every world on a computer in
  `~/.altspacevr-kit.json`, which now holds any switch; a world's own setting wins. The bake guards stay on either way.

### Changed

- Lighting guidance builds every soft shadow card from its piece's own outline, sharing the work with live shadows
  where they draw, and the skills that build moving or resting pieces point to it.
- Page script guidance chains scene updates so one failed update can't stop the rest, and saves wait out the gap
  between the page's clock and the server's before sending, and compare a device copy with the server's save by
  content rather than stored text.

## [0.74.0] - 2026-12-24

### Breaking

- Every control scheme drives on W, A, S and D on desktop instead of the arrow keys (`twin-stick` turns on J and L),
  and `appKeyBindings` and `createIntentMapper` take whether the left stick is blocked, which frees the walk keys.
  `watchControls` refuses a scheme on W, A, S or D unless given `leftStickBlocked: true`. Migration: a world that
  watches controls itself while blocking the left stick passes `leftStickBlocked: true`; one that rebinds to the
  arrow keys moves those bindings to W, A, S and D.

## [0.73.0] - 2026-12-22

### Added

- `versionStatus(...).playsOn()` says whether a page still plays beside a newer build, so an update notice offers to
  keep playing only for a compatible one and only a rejoin after a compatibility break; the page-package guide names
  when to raise `compatibility`.
- `buildPage` writes the SDK version the world's package lock resolved under the kit's credit in `script.js`, and
  leaves the line out when the lock doesn't name one.

## [0.72.0] - 2026-12-22

### Added

- The skills follow SDK 4.0.48: Gaussian splats as `.rigs` files through BSSplat, from the bundle or streamed from an
  address, handing a held object to another player's hand (`takeFromHand`), and the trigger and grip a 2D player sends
  while holding something. `BS.Splat` and a synced object's `takeFromHand` are declared for page scripts.
- `formatBigNumber` names every scale up to the 999th -illion (10^3000): the dictionary names through vigintillion,
  Conway and Wechsler's names past it (centillion at 10^303), and short suffixes such as `UDc`, `Vg` and `Ce`.
- Trace a Visual Scripting event from the button to the object it changes, and check the graph's ports before rewiring.
- Check a custom avatar before upload and narrow down why a variant looks different to another player.
- `BS.Scene` declares `OpenGroup`, `OpenWorld` and `OpenEvent`, and the page-script skill opens the app's own group, world or event page from a player's press.

### Changed

- The SDK and bridge guides check which project and package copy are in use. Testing guides separate what worked in the Editor, the build and each player's app.
- Sound guidance sets comfortable starting volumes for ambience, music, effects and voice lines, adjusted by each clip's loudness, and offers an optional sound panel where each player sets their own levels; the pre-release gate checks the volumes.
- The seats guidance names how a seat forces its own pose on everyone over a player's saved pose, and an ask finds it.
- A radial world button with its own icon is a World Option placed in the scene, its press sent on to the page's code.
- Lighting guidance covers reflection probes in depth: a baked box probe in the centre of each room with its box on the walls, floor and ceiling, resolution and capture settings by room, and outdoor probes with or without box projection.
- Grabbables guidance covers a wall that stops objects but lets players through, by taking the body and hand layers out of its collisions from a world graph.
- An inventory item's shake is detected on the owner's copy whenever anyone holds it, so another holder's shake is shared with the room; remote shakes take a lower threshold, and another holder's button presses stay invisible to the owner's copy.
- Inventory objects learned from bubbles, lens orbs, a mirror ball and a cage: looks that hold at Safe (matcaps carried by a custom shader, reflections, seams, worlds without probes), glass that warps the view on PC and Quest, hollow shells from convex tiles, a slow floaty bounce by graph, and what grabs and ownership rule out.

### Fixed

- The skill sync check names missing or changed supporting files, rules and skill indexes without rewriting them.
- A world that saves to its score server more often than every two seconds uploads its players' progress at least every ten seconds, so a player who leaves loses no more than that.
- A save that fails slowly no longer replaces a newer save of the same slot on the score server.
- Two pages on different builds that both host after a failed live check end on one host, the live build's, once the older page reads the live build again.
- A page watching a session gets the snapshot it asked for while it also misses inputs, instead of staying out of step.
- A host's snapshot whose own field named `beat` is 1 reaches every page instead of being taken for a beat.
- The score server deals past a dealer's sixteenth hand in twelve hours by dropping that dealer's oldest deal, instead of refusing with `too-many-deals`, which is gone.
- A table state that carries a deal with no sealed seat reads as no seats, instead of making the whole table unreadable.
- A forged opening at showdown breaks only the seat that shows it, not the honest seat whose items it names.
- `ownsWorld` waits for the room to be joined, so the owner's controls no longer stay hidden when a page asks while the space loads.
- A rider can get off one mount and straight onto another.
- A quick click on two mounts no longer leaves the first one held by a player who isn't on it.
- A click on a busy arcade machine no longer blocks the next claim for half a minute; the page logs that the machine is in use.
- Every page follows the host's muted sound groups again after someone writes a record with a higher serial.
- Several sound groups muted or unmuted at once all change, instead of only the first.
- A world's `onEffect` that throws no longer stops the environment's later switches and effects; the page warns and goes on.
- The two-deck music player keeps playing past one broken track instead of stopping the whole playlist.
- The baker guard also refuses Unity's baker started through the MCP server's graphics tool or named after `-executeMethod` on the command line.
- In Claude Code the kit's hooks keep guarding the world the session started in after a command changes folder; a session
  started outside any world has the world of its current folder guarded.
- The page build's `--verify` passes in a checkout that turned the page's line ends into CRLF.
- `GeneratorLedger` asks again when an object is edited by hand between the creator's choice and the rerun, instead of
  clearing the new edit.
- A reimport of the lightmaps doesn't count as a bake, so moved objects stay reported as stale until the scene is baked.
  Opening a baked scene rewrites the hashes in its `ProjectSettings/AltspaceVRKitBakes/` record once; commit that file.
- `PlacementCheck.Hung` passes a piece whose point lies exactly on its support.
- The console audit reads a log with thousands of lines without stacks in seconds.

## [0.71.0] - 2026-12-20

### Added

- `make-a-landing-page`, a skill for the page a world's link shows in a browser: hidden inside the app, link previews, a header music player and a picture gallery.

### Changed

- An inventory item's movement (held, thrown, physics) is shared for everyone by the app, so only what a script adds or changes needs a synced value.
- Inventory items are built shared by default: every change a script makes goes through the owner's synced value, and a two-player app check covers what the SDK docs don't say about movement, animation and browser panels.
- Sound guidance covers an audio visualiser: a graph reads the spectrum, drives one object per band and avoids the overlay and empty-input sum traps.
- Inventory objects react to a pickup through a holder watch every copy hears and to a knock from their own motion, since a click and On Collision Enter never reach them in the app; sound fades to zero at its max distance, and Safe copies stay silent.
- Inventory objects learned from a snow globe: a shake read relative to the holder's head, synced-value traps (the same value never fires, one value per event, only the owner sets), one particle system for steady snow and a burst, snow that falls through water and stays in the glass, and lights tiny enough for a hand-sized body. Code-built meshes normalise small normals by hand, code-built graphs feed constants from Invoke nodes, an editor without MCP renders previews from a request file, and a side grip wraps a round base.
- Agents driving Unity keep a Play test running in the background and test a code-built graph in the app.

## [0.70.0] - 2026-12-19

### Added

- Every rule the kit enforces has its own switch, on by default, in `page/package.json` under `"altspacevr-kit"`, read by the agent hooks, the page build and the Unity tools: `skillHooks`, `skillCheck`, `bakerGuard`, `compileGuard`, `staleBakeGuard`, `checkedBuildGuard`, `checksBeforeDone`, `worldAssetGuard`, `spawnFloorGuard` and `unbakedLightGuard`. With `skillCheck` off, each request gets a plain list of the skills that may match instead of the yes/no check.

### Breaking

- The lighting guards' `"guards": false` in `ProjectSettings/AltspaceVRKitLighting.json` is gone; that file keeps only the baker. Migration: set `"bakerGuard": false` and `"staleBakeGuard": false` under `"altspacevr-kit"` in `page/package.json` instead.


## [0.69.0] - 2026-12-19

### Added

- A configurable streamed music player with ordered or shuffled playlists, one or two native decks, graph fades, volume and failure recovery.
- Named sound groups with host-checked permissions, mute requests and late-join restoration.
- A shuffle bag and cue admission scheduler with configurable minimum gaps and cooldowns.
- Path and outline emitter geometry, ambience channel controls and a native graph method for overlap normalization and area blending.
- A summonable following panel with pin/dismiss controls and a native graph method for smooth, level movement with a dead zone.
- Assigned grabbable permissions and respawn commands backed by native grab, ownership and physics graph methods.
- Lighting guards in the Unity tools: a build stops when the scene's lightmaps came from a baker other than the world's, or when a baked object or light was moved, added, removed or changed since the last bake. Bakery is opt-in under `Tools/AltspaceVR-Kit/Lighting` (expected by default only where it is installed); `"guards": false` in `ProjectSettings/AltspaceVRKitLighting.json` turns the guards off. Commit that file and `ProjectSettings/AltspaceVRKitBakes/`.
- Guard hooks for Claude Code and Codex: a bake with the wrong baker, or a build while a lighting guard reports a fault or the saved scene has not been checked, is refused with what to do; a turn that saved the scene asks once for `KitRuleReport.Report()` and the console audit before it ends. A bake also waits while scripts or packages changed since Unity last compiled, since a reload mid-bake kills it; Unity's own bake is cancelled while it compiles.

### Changed

- The kit's status line names a newer kit release on every session start and status run until the pin moves, and the status command checks for one too.
- Inventory objects play a sound when pressed and particles when they hit something from their graph, within the safety-level limits.
- Skills follow SDK 4.0.47: Gaussian splats ship in the world's bundle through the SDK's component, VFX Graph effects for worlds on PC and Quest 3, and neither on inventory objects.
- An object reads as glowing on Quest from an emissive material together with an additive gradient quad behind it on a billboard.
- Attached objects take their look from a graph on the object, with the page sending the data and resending it every few seconds.
- Saves stay valid across a rule change for a transition period, a device copy backs the server up on rejoin, and each board labels what it counts and serves all its views from one snapshot.
- Environment presets carry world-defined season and weather labels, with current-state subscriptions and filtered change events for dependent systems and late joiners.
- Local-player helpers support cancellable multiplayer readiness and rejection of stale session records.
- Page boards include accessible range sliders and play, pause, next and previous transport buttons.
- Version status supports disposable page-board release displays alongside the existing update notice.
- Presence helpers buffer graph zone reports until listeners attach, with individual unsubscribe and callback disposal.
- The prompt hook asks the agent for a yes or no on each matching skill, and to open every yes before acting, instead of pasting skill bodies (about 1 KB a request instead of up to 8 KB); a request no skill's words match still gets a one-line reminder.
- The world rules every session loads (`RULES.md`) list skills by name and keep only the rules, about 7 KB instead of 58 KB; the full skill index, kit features and Asked for table are synced beside it as `.agents/altspacevr-kit/SKILL-INDEX.md`. Claude Code's settings get `skillListingBudgetFraction`, so its skill listing keeps every kit skill's description, unless the world sets its own. Run `npx --no altspacevr-kit-skills` after the pin move and start a fresh session.

### Fixed

- A session started in a clone of the kit with no world gets the skill hooks and a first instruction to open the matching skills, so a creator's agent in a project built on the kit reads them before building.
- A player arriving alone while the host reloads for a new version keeps the running game: the room counts the host's stamp as left behind only past the two-minute resume window, not after a few seconds.

### Breaking

- `altspacevr-kit/sdk`'s `BS` declarations include `BS.Unity.AudioStream` and `BS.Unity.BSAudioStreamState`, so a world that declares them itself gets duplicate declarations. Migration: delete the world's own declarations and give any test double of the stream `SetLoop` and `SetPlayOnEnable`.
- `Requests` from `wireRequests` has `dispose()`, so an object a world types as `Requests` needs one too. Migration: add `dispose` to it, passing through to the wrapped channel's `dispose()`.

## [0.68.1] - 2026-12-17

### Fixed

- The skill sync, run from a page inside a world that sits in a subfolder of its repository, writes the skills, rules and template page into that world instead of the repository root.

## [0.68.0] - 2026-12-17

### Known

- The generator guard's undo, adopt and exclude choices are unconfirmed on a world's own generators until a world next runs one.

### Added

- Optional console, BS Material shader/screen-sharing, Animator controller, lightmap UV/bake-count, disabled-light and catch-trigger audits with tests; console classification is shared with the session status hook and a Node app-log mode.
- A live-host page-build option, kit stamp validation in sync and world CI, a build template, and semantic template-drift warnings.
- Page-attribute and spawn-floor checks, a Unity build guard that rejects unsafe arrivals, and a page template with bare `world-asset` supplied only when missing.
- Optional Unity editor reports capture and compare draw counters, check shader compatibility and property blocks, find identical materials, duplicate meshes and embedded graphs, and estimate tiny detail, with EditMode fixture tests.
- A generator guard that detects hand edits before a rebuild and lets creators undo them, put them into the generator's inputs or exclude them from later runs.

### Changed

- Kit-first guidance covers building around gaps and offering generic GitHub issues; editor guidance covers job state lost across domain reloads.
- Console audits recognise browser textures, grapple references, ArgumentCache depth, Ora audio, Play bootstrap and Banter diagnostics without hiding warnings from world code.
- Score-server shared code may import `altspacevr-kit/math`; its kit dependency must use the page's release tag, checked by `check:world`.
- Agents explain and use kit solutions by default, run audits at session start and after save batches, builds and Play, read Player.log after every app test, and account for warnings and errors in every report, including missing shaders, fallbacks, page errors and failed fetches.
- Page checks accept bare world-asset or an absolute HTTPS URL; Unity reports name unsupported or destroyed objects, and disabled baked lights are noted once per editor session.
- Draw-call guidance cites Meta's cost measurements, orders URP batching and material reuse around host settings, and asks for before/after Batches and SetPass evidence from repainted views.
- World rules: repeated things share one prefab, graph asset or script, mesh and material, set per copy by variables; agents plan by pattern and make small fixes in one step.
- Lighting guidance checks saved lightmap mappings after removing objects from the bake.
- Door graphs restore the room's state after a late joiner's Animator initializes.
- Mount guidance covers placement snaps, hidden Animators, kinematic bodies and shared low-grip behaviour.
- Ice guidance uses underfoot contact, ignores teleport speed spikes and records the graph glide as app-proven.
- Editor guidance restores temporary import settings and handles Unity's fake-null components explicitly.
- Sound guidance syncs random choices when every player must hear the same take.
- Publishing guidance links the SDK build checklist instead of copying a version-specific call signature.
- Label guidance fits a scene-built plaque to changing text, with graph-controlled visibility.
- Play-mode guidance adds a movement playground and sends vehicle feel testing to the app.
- Skill hooks recognise the new lesson prompts, with matching routing tests.

### Fixed

- Page-attribute tests use the repository's Node test runner; invalid world-asset URLs are explained, and kit builds retain their version credit without a world stamp.
- The page-script skill keeps `world-asset` on `<html>` when hiding the SDK's space details, uses shipped SDK shaders for page screens with mesh-UV crops, and keeps frame materials separate from screen materials.
- Generator Undo and Adopt rebuild and verify the chosen result; excluded objects survive root rebuilds and interrupted runs, with fingerprint checks on return.

## [0.67.0] - 2026-12-16

### Added

- `build-a-snippet`, a skill for building a snippet other creators place by its slug: the script that registers and
  loads its bundle, buttons a snippet's panel can take presses on, shared state in someone else's world, a pop-up for
  flat screens and VR, live votes and quizzes, the guide wall and info page, testing, hosting and cache busting, the tag
  and README, and promo shots.
- SDK typings for snippets and bundles: `BS.snippets` (`register`, `isRegistered`), `BS.AssetBundle`, `BS.KitItem` and
  `Scene#OpenPage`.
- The kit's rules and skills set graphs for the scene and the page for content: motion, physics, timing and visuals go
  in Visual Scripting graphs and SDK components, which start with the scene; content, menus, servers, game rules and
  who may do what stay on the page, which writes the state a graph plays. Native routes no world has proven yet are
  marked as needing an app test.

### Removed

- Breaking: `surfaceArea` and `iceGlide` are gone; a surface that comes and goes is a trigger zone's graph running Set
  and Clear Player Physics, and the ice glide runs in a graph (configure-world-settings).

## [0.66.0] - 2026-12-16

### Added

- `buildPage(options)` in `altspacevr-kit/build`, a world's whole `page/build.mjs`: esbuild with the worlds' defaults
  (`iife`, `es2020`, names kept, UTF-8), the build stamp and credit first, an external source map, `--out` for a
  scratch build and `--verify` to fail when the shipped bundle differs from its source. The bundle stays readable so a
  player log's errors read as written, and minifies only past `minifyAboveBytes` (512 KiB unless a world sets its
  own). esbuild is an optional peer dependency: a world that builds already has it. `write-the-page-script` and
  `docs/page-package.md` (The build script) explain it.

### Fixed

- The kit's credit line in a built page script is plain ASCII, so a host serving it without a charset shows it as
  written rather than as mojibake.

## [0.65.0] - 2026-12-15

### Added

- Gate a VIP area, supporters-only content or a paid perk on the score server's verified answer. The template's
  `src/world/access.ts` names the world's lists (accounts, and the owner or moderators by role); `/access` answers
  for the role token's player alone; `/access/admin` adds and removes accounts with the host's `ACCESS_ADMIN_SECRET`,
  with an optional `until` when a place lapses and an `eventId` so a webhook delivered twice applies once.
  `scoreServer` gains `hasAccess(list)` and `accessLists()`, `wireVisibility` takes `who: { access: "<list>" }`, and
  `wireAccess` keeps it in step with the server. `share-state-and-sessions` says how far a page's gate holds.
- Inspect a selected object's Script Machines from `Tools/AltspaceVR-Kit/Inspect Selected Script Graphs`. See every
  machine's connection counts first, then page through its nodes, ports and connections without editing the graph.

### Changed

- Score server: a board answers at most its `shown` rows, whatever `limit` a caller asks: a game's `shown` in
  `src/games.ts`, a save board's in its slot's `shown` in `src/world/saves.ts` (1 to 100, all 100 when left out). The
  template's example games show 10.
- Score server: every route that takes a token limits the token's player (`PLAYER_LIMITS` in `src/core/keeper.ts`), on
  top of each host's per-address limit, and answers `player-rate-limited` past it.
- Score server: a role token's `nbf` is checked on every host with a minute's clock skew.
- `share-state-and-sessions` says the server decides how much a board shows, takes per-player data from the token
  alone, needs the secret on admin routes and leaks nothing in errors.
- `write-the-page-script` says to raise an SDK call the kit's types lack as an issue or pull request on the kit,
  rather than patching the kit in `node_modules` or redeclaring its types in a world.

## [0.64.1] - 2026-12-15

### Fixed

- `BS.SyncedObject` is an interface carrying every member the SDK 4.0.46 script and docs give it: `TakeOwnership`,
  `DoIOwn` and its settings (`syncPosition`, `syncRotation`, `takeOwnershipOnCollision`, `takeOwnershipOnGrab`,
  `kinematicIfNotOwned`, `resetAfterSeconds`, `takeOwnershipOnProximity`), so a world's own `SyncedObject`
  declaration merges into it instead of losing its members.

## [0.64.0] - 2026-12-15

### Added

- `bs.ts` declares more of the SDK's page API, so a world calling it typechecks without patching the kit:
  `GameObject#SetLayer`, the `BS.L` layer numbers, `BS.BoxCollider` (`isTrigger`, `center`, `size`),
  `Rigidbody#isKinematic`, `BS.CT.SyncedObject` with its `GetComponent` overload, and `BS.SyncedObject#DoIOwn`.
- The boot report's `clickTargets` and `syncedOwnership` capabilities, and SDK assumptions for the collider's options,
  `isKinematic` and `DoIOwn`, so an SDK release that drops any of them fails `check:sdk-shape`.
- Every page bundle built with `buildBanner(stamp)` carries one line under its stamp crediting the kit by version and
  repository, a legal comment a minifier keeps. `buildBanner(stamp, { credit: false })` leaves it out.

### Fixed

- The skill hook reads an event a Windows shell leads with a byte-order mark, rather than adding nothing to the
  session.

## [0.63.2] - 2026-12-15

### Fixed

- A `wireRequests` channel that sets neither `needsAdmin` nor `ownership` serves the host's own press at once with
  `fromAdmin` null, as in 0.62.0, so a world's handler that fills in its own ownership for that press works again.
  A channel that sets either keeps the ownership answer, which the kit's environments switcher relies on.

## [0.63.1] - 2026-12-15

### Fixed

- A world written against 0.62.0 typechecks on this release again:
  - `guardOwned(...).write` resolves `Promise<void>`; `writeLanded(key, value)` resolves whether the value reached the
    room, which the mounts' reset waits on.
  - A `wireRequests` handler's `fromAdmin` takes `boolean | null`, null read as not the owner's. The queue itself
    passes a boolean, as in 0.63.0.
  - `BS.TransformValue#localRotation` is optional, so a harness building `{ position, rotation }` compiles; a steering
    wheel skips a reading without it.
  - `wireMounts` takes `bodies` optionally: left out, no mount hears its rider leave the seat, as before 0.63.0.
  - `MountTiming#resendSeconds` is optional, 10 when left out.

## [0.63.0] - 2026-12-15

### Added

- Skill hooks for Claude Code and Codex, from one program in the kit (`altspacevr-kit-skills hook`):
  `npx --no altspacevr-kit-skills` wires them into a world's `.claude/settings.json` and `.codex/hooks.json`, merged
  with the world's own hooks and settings. A session starts with the kit's status line and core rule; each request
  gets the skills that match it and, where a kit feature fits, an instruction to tell the creator the kit has a
  solution, what it does and how it is wired, and let them choose. They never block a tool, and a hook that can't
  read its input adds nothing and says so in one line. `"altspacevr-kit": { "skillHooks": false }` in
  `page/package.json` turns them off on the next sync.
- `npx --no altspacevr-kit-skills status` prints the kit version, the version the skills came from, which agents
  have the hooks wired, and what is missing with its fix; the session's start line is the same check, plus whether
  the session started in the world root.
- At most once a day, the session start checks the release tags of the repository `page/` pins the kit from and,
  when a newer release is out, hands the agent every CHANGELOG release in between, Breaking entries with their
  migration lines, to summarize for the creator with the update steps. Offline or failed checks say nothing.
- The world rules list the kit's features one line per area (an ask each answers, the features, their entry and
  skill), generated from `skills/asks.json` by `npm run skills`, so an agent without hooks sees them too.
- Asks for an admin-only menu, big numbers (`formatBigNumber`, `altspacevr-kit/math`) and seats.
- `watchControls` takes `devices: "keyboard"` to hear the desktop keys alone.
- Mounts: a drive graph's Send Page Message `<graph>:left` on the mount's body gets its rider off, lifts every block
  and frees the mount, as the seat tells the page nothing when a rider jumps off.
- Skill `make-grabbables-and-seats`: a capsule collider along the body, steering by curvature, the sideways-slip force
  a frictionless body needs, the graph reading the controller beside the page's intents and reporting the rider
  leaving, speed eased on every copy and not capped below the sprint, and why getting on waits for the host's grant.
- Steering wheels: `wireSteeringWheels` (`altspacevr-kit/features`) steers a mount from a wheel its rider grabs and
  turns on a hinge, reading the wheel's rotation in its column on the rider's page alone and
  sending it to the mount's drive graph as the `turn` intent, through `mounts.holdTurn` with the desktop keys' throttle
  and buttons; a grab from anyone not riding is let go. The mapping is pure: `wheelAngle`, `wheelSteer` (dead zone,
  range, steps), `withWheel` and `wheelShapeProblems`, with `conjugate` and `twistDegrees` in `altspacevr-kit/math`.
  The make-grabbables-and-seats skill has a Steering wheel section for the prefab, the hinge and testing.
- `Mounts#holdTurn` holds a turn that replaces the desktop keys' turn in every send `wireMounts` makes, so a held
  wheel and the keys reach the graph as one intent; `wireSteeringWheels` steers through it and needs no
  `watchControls` of the page's own.
- `Mounts#onRidingChange` hears this page's player get on and off a mount, however it happened.
- `watchTransform` returns a stop for its handler; the object's other watchers keep hearing.
- *Not yet confirmed in the app.* Skill `make-grabbables-and-seats`: mounts climb slopes on a high body collider over a
  short round foot, driving along the ground plane a ray down finds, gravity's pull along the slope cancelled and the
  sideways grip level, with no hidden ramps.
- *Not yet confirmed in the app.* Skill `make-grabbables-and-seats`: mounts stop at water, by a water volume the drive
  graph reads or a page zone.
- *Not yet confirmed in the app.* Skill `make-grabbables-and-seats`: a mount left free to tip rights itself from its
  drive graph.
- *Not yet confirmed in the app.* Mounts: a new host takes on its predecessor's free record at the ride it saw too,
  and the host writes every record again every `timing.resendSeconds` (10), so a write the app gave up on is put right.
- *Not yet confirmed in the app.* `await Mounts#newVisit()`, in the world's `resetGame`, sends every mount home at once,
  frees any record left ridden and drops a ride still being asked for, as mounts stay where the last visit left them.
  The host's idle home follows `homeAfterSeconds` later, for a graph that ignored the first while its seat was taken.
  Calls that overlap share one reset, and it resolves `false` (with one warning) when a free record still fails after
  a second try.
- *Not yet confirmed in the app.* Ice glide: `iceGlide(scene)` (`altspacevr-kit/features`) pushes the local player on
  along their last move with a velocity change that eases out over about 1.5 s (`glideShare`, `glidePushes`,
  `ICE_GLIDE`), as the SDK has no player friction; it needs Scripts may change physics set to Any script, which the
  page can't check, as `AddPlayerForce` settles once sent. The
  configure-world-settings skill says when to start and stop it.
- Mounts: `mayRide(mount, uid)` limits who may ride each mount (only whoever spawned it, say); a page doesn't ask for
  one it may not ride, and the host turns down anyone who asks anyway.
- Mounts: the rider's page sends its drive graph `<graph>:claim` once a second while riding, for the graph to take the
  body's ownership again, as a claim made while the seat settles can be lost and the first ride stalls. A graph with no
  `claim` handler ignores it.
- Skill `make-grabbables-and-seats`, drive graph: declare every variable the page sends and reset them when nobody
  rides ("Variable not found" stalls the drive in the app), zero every input on getting on and off, drive while
  seated without waiting on Do I Own, and hoof or engine loops that play from load with only volume and pitch eased by
  speed, the faster gait's band starting at a speed the mount reaches. `MountGraphMessage` is the list it points at.
- Skill `test-in-the-app`: where the Windows app's log lives, and the order for something silent or dead in the app
  (the log, then the room's saved switches, then what it shares with something that works).
- Skill `switch-the-world-look`: snow by the true face normal with a threshold, roofs coated evenly, and glints sized
  in screen space. Skill `build-game-props-and-effects`: an additive colour clip keys its alpha. Skill
  `generate-geometry`: fold a surface away at a lip rather than tuck it with an offset.

### Changed

- The world rules ask agents to tell the creator about a kit feature that fits and let them choose, rather than use
  it unasked; `kitFeatureReport` words each line as a suggestion ("the kit has `wireVisibility` for this; see skill
  share-state-and-sessions").
- The sync, onboarding and start-a-world end by telling the creator to start a fresh session in the world root
  (`cd <world> && claude`, `cd <world> && codex`), since agents load skills, rules and hooks only when a session
  starts there.
- **Breaking:** a mount's drive graph reads the rider's VR controller itself, and `wireMounts` reads and sends only the
  scheme's desktop keys (and whatever the world passes to `mounts.steer`), so the ride has no page lag or send-on-change
  gap. VR schemes no longer drive from the page: a page that fed `mounts.steer` from `watchControls` sends the ride
  every key twice. To migrate: add On Controller Axis Update and On Controller Button Pressed and Released (On Trigger
  Axis Update for `throttle`) to each drive graph, acting while riding and owned, into variables beside the page's
  intents, each axis driven by whichever is further from zero (the skill's drive graph has the nodes); remove the
  page's `watchControls` feeding `mounts.steer` and any `controller` option passed to `wireMounts`. The stick and A and
  B blocks stay, since the app still acts on them while the graph reads them.
- **Breaking:** `wireMounts` takes `bodies`, each mount's root object in the order of `graphs` (`null` for one not
  found). To migrate: find the bodies (`findObjects(scene, graphs, "a mount's body")` from `altspacevr-kit/sdk`), pass
  them, and have each drive graph send Send Page Message `<graph>:left` when its seat stands the rider while `riding`
  (the skill's drive graph has the nodes). A count that doesn't match `graphs` throws.
- **Breaking:** `wireMounts` no longer blocks a trigger the scheme reads (the `throttle` scheme's left), since a
  blocked trigger stopped reaching the ride in the app. A world that relied on that block to keep held objects or the
  grapple off that trigger while riding calls `scene.SetBlockLeftTrigger` itself.
- `wireMounts` takes one control scheme and throws, naming the fix, when given a list: mounts steered another way take
  their own `wireMounts`.
- `wireMounts` sends the drive graph every intent at 0 on getting on and off, so a value left from the last ride never
  drives the next.

### Fixed

- `wireRequests` serves the host's own press with whether the host owns the world in place of `fromAdmin`, where it
  passed null, so an owner-only request from the host was turned down. The look's own workaround for it is gone, its
  behaviour unchanged.
- Skill `optimize-meshes-and-materials`: switching Simple Lit specular off from code also sets `_SpecColor` black and
  `_Smoothness` 0, so sunlit faces keep their palette colour.
- Skill `generate-geometry`: a spiral stair is checked by walking its collider round at mid radius for rise and
  headroom, and a generator that rebuilds a mesh clears its vertex layout and unwraps lightmap UVs before every bake.
- A rider who teleports off a mount within two seconds of getting on gets off: while settling, only a teleport near
  where the seat put them counts as the seat's own (`wireMounts`), so their movement is released and the lock
  freed.

## [0.62.0] - 2026-12-14

### Added

- Shared events: a page has no shared clock, so `SharedEventRecord` (`altspacevr-kit/math`) carries an event's start
  on its sender's clock with who sent it and when. `newSharedEvent` stamps one, `stampEachSend` restamps its send time
  at each try of a retried write (`store.write` and `store.share` call a function value afresh for each try),
  `onMyClock` moves a live arrival onto this page's clock (an own echo and the joining snapshot read as they stand),
  `sharedEventPlan` and `runStartAt` place a page arriving mid-run by the world's `lateJoin` choice (`catch-up`,
  `wait-for-next`, `from-start`) and count a repeating event's runs from one epoch, and `runSharedEvent` (`altspacevr-kit/features`) plays it run after run.
  `timesSharedEvent` (`altspacevr-kit/net`) keeps timing with whoever timed the event while present and in the line
  of hosts, else the host.
- `deviceClockTiming` and `deviceClockReport` in `checks/style-rules`: an optional report a world's test may log,
  naming lines that share or schedule a time read off the device's clock, pointing to the shared-event helpers and to
  Sync Loop for loops. The kit's own `src` has none.
- Asked for, look here: `rules/SKILL-INDEX.md`, which every world syncs, ends in a table from creators' asks ("show a
  menu only to the owner", "a door that opens", "save progress") to the skill that owns each and the kit feature that
  does it. The asks live in `skills/asks.json`, at least two per skill and one for every area of
  `altspacevr-kit/features`, `net` and `ui`; a test fails unless each ask's words rank its own skill first.
- World rule: before writing a page feature, an agent names the skill and kit feature that does it, or says none fits
  and why, and uses the kit's feature when one fits.
- `reimplementsKitFeature` and `kitFeatureReport` in `checks/style-rules`: an optional report a world's test may log
  beside `deviceClockReport`, naming page code that hand-rolls `wireVisibility` (an owner check beside `SetActive`) or
  `wireRequests` (a one-shot request loop writing shared state), with the skill to read; `kit-feature-exception: <why>`
  allows a line.
- `npx altspacevr-kit-skills` adds `AGENTS.md`, `CLAUDE.md` and `GEMINI.md` from the template to a world that lacks
  them, each pointing at the synced rules, and names a world's own one that never mentions them, leaving it as it is.
  The template gains `GEMINI.md`.
- README, `AGENTS.md` and `llms.txt` open with the steps an agent given only the kit's link follows, for any agent and
  for one that can't run commands; `AGENTS.md` keeps them and `npm run skills` copies them. `GEMINI.md` and
  `.github/copilot-instructions.md` point at `AGENTS.md`.
- Skill `write-the-page-script`, Shared time: loops on Sync Loop or Spline Clock Rider in the scene, one-off events
  send-stamped, the three late-join choices; the door, lift, flicker and scripted-event skills point to it.
- Unity scene report: rule `click-layers` names each object marked for the page as a button whose colliders, its
  children's included, sit on no layer clicks reach (UI or Menu, the SDK's layers page). Skill `test-in-play-mode`.
- `bundleStampReport(bundlePath)` in `checks/bundle-stamp` (`altspacevr-kit/checks/bundle-stamp`): an optional report
  a world may log before an upload, naming a page bundle whose first line is no build banner or whose stamp doesn't
  read, so a stale cached page can't keep hosting unnoticed. Skill `publish-a-world`.
- `wireVisibility`: audience `"granted"`, the owner and the players whose uids the world passes to
  `setGranted(uids)` from a protected key, which `wireGrants(store, path, visibility)` reads and watches; hidden from
  everyone else until that list names them. Skill `share-state-and-sessions`.
- `APP_DESKTOP_KEYS` and `appKeyBindings(scheme)` (`altspacevr-kit/features`): the app's own desktop keys, with what
  the app does on each, from the SDK's testing-in-play-mode page plus M. Skill `make-grabbables-and-seats`.

### Changed

- **Breaking:** a control scheme that binds one of the app's own desktop keys (M, W, A, S, D, Shift, Space, C, X,
  Tab, E, G, H, R, T, Q, Z, 1, 3) now throws when `watchControls` or `createIntentMapper` takes it, naming each key,
  its intent and the app's use, since the app acts on those keys too. The shipped schemes moved off them: `steer`
  drives on the arrow keys only, `twin-stick` moves on I, J, K and L, and every scheme jumps on Return and gets off on
  Backspace (F still acts). To move a world over: replace each app key in its `rebindControls` calls with another
  key, and update any on-screen help that names W, A, S, D, Space or X.

- Every skill's description names what creators ask and the symptoms they see, in their words ("the world stutters
  on Quest", "players see different things", "an admin panel that shows to everyone"), so an agent finds the skill
  from the ask. The skill checks refuse a name that isn't lowercase words joined by hyphens and a body over 500 lines.

## [0.61.0] - 2026-12-14

### Added

- Score server: `/load` answers `savedAt`, the server's time when the slot was last saved (null for a slot never
  saved), and `now`, the server's time as it answers, so a page measures how much time passed on
  the server's clock rather than the device's. Skill `share-state-and-sessions` shows how.
- Score server: save checks. A slot listed in the world's `src/world/saves.ts` runs its `check` on every save and
  refuses one it finds implausible with `save-implausible` and the world's reason, keeping the stored save. Rules in
  `src/world/saveRules.ts`: `boundedGain` (by elapsed server time times a rate, capped, plus an allowance), `onlyGrows`,
  `numberWithin`, `mostBytes`, `allOf`. The template lists no slots, so saves keep as before until a world lists
  its own (the README has an example). `src/world/` is pure and shared with the
  page byte for byte; `npm run check:world` fails when the copies drift.
- Score server: save boards, ranked by the world's own function of each player's latest kept save, never a number a
  page sends, for games with no run to replay. `/save-board` reads one with no token from a list rebuilt at most every
  five minutes, so a read writes nothing; `projected` keeps an absent player's total climbing on the board up to the
  world's cap. `/save` answers the player's place on each board the slot feeds. Equal scores rank by player id, the
  same after a rebuild or a restart, and a rebuild reads the slot's saves one at a time, keeping only the top 100.
- `scoreServer`: `readSaveBoard(board)`, `onSaved(slot, boards)` with the player's place after each save, the
  player's name sent with saves, and a line for the player when the world turns a save down.
- `formatBigNumber` in `altspacevr-kit/math` formats any large number at three significant figures
  with short-scale names from `k` through `Dc` (decillion), then scientific notation (`1.23e45`). It reads numbers,
  BigInts and whole-number strings, carries rounding into the next name (999,950 reads `1.00M`), and takes a `style`
  (`long` spells the name out, `1.23 quadrillion`; `short`; `scientific`), a world's own short and long scale names
  and a decimal separator for other languages. `fitBigNumber` in `altspacevr-kit/ui` picks the longest style whose
  board row fits, falling back from long to short to scientific as the board narrows. The `write-the-page-script`
  skill and `docs/page-package.md` say how to use it beside `pageWords`.

### Changed

- **Breaking:** `scoreServer`'s `loadSave` answers `{ data, savedAt, now }` (`LoadedSave`) rather than the slot's data
  alone. To move a world over: read the data as `answer.value.data` where the page read `answer.value`, then deploy
  the world's score server from the same kit tag as the page. A page on this version reads an older server's `/load`
  as `unreadable-answer`; a page on an older version keeps working against this server.
- Page boards shorten long numbers through `formatBigNumber`, at 3 significant figures and with scale names past
  millions (`1.25M`, `1.25B` where `1.3M` and `1250M` were). `compactNumber` keeps its output.

## [0.60.0] - 2026-12-14

### Fixed

- Bounds guards use a large-slab shell first and greedily merged rectangles for the remaining outdoor band, keeping
  guard object IDs to a few dozen per map as a target. The after-check reports guard and scene object ID counts, keeps
  the SDK's documented limits separate from the kit's measured budget, and preserves walkable clearance and coverage.

### Changed

- Skills checked against SDK 4.0.46. Its lit BS/Mobile shaders read baked lightmaps, so `build-for-each-device` lets
  light-mapped scenery take either shader family, and `switch-the-world-look` keeps Coat Lit for scenery that takes the
  coat or the night tint, which BS/Mobile scenery never does. `build-a-low-poly-landscape` sways trees with the SDK's
  built-in wind, `generate-geometry` scrolls liquid bubbles with its Scroll Speed, `build-inventory-objects` links
  objects that find and read each other by a link tag, `configure-world-settings` drops portals from the page-ignored
  settings and says altvr.app's custom avatar switches decide once a world's settings are saved there, and
  `design-for-comfort-and-access` leaves the new world-wide teleport speed to each player.
- Skill `drive-unity-with-mcp` keeps the editor responsive: checks only read, one call at a time with recovery after a timeout, long work as resumable time-sliced jobs or mesh jobs off the main thread, bounded asset-write batches, and a copy of `Editor.log` before any restart.
- Skills `find-visual-glitches`, `test-in-play-mode`, `measure-performance` and `generate-geometry` point their checks and long generators at that method.
- Skill `start-a-world` gives the measured BS Object Id fallback again (about 5,000 per scene on SDK 4.0.37) for when the SDK's docs state no number.
- Skill `capture-photos-and-recordings` points a wall of players' photos at the SDK's Photo Wall.
- Skill `add-fire-v-player` names what trips an agent up with the player (placing it by its settings rather than its
  GameObject, one per world, its script-tag examples against the snippet, second screens, a room that keeps its
  playlist, links beyond YouTube, driving its volume from the page), leaves its own YouTube fallback alone, and reads
  its shared log, with a white Linux picture traced to Proton's decoder.

### Added

- Unity tool `Tools/AltspaceVR-Kit/Check this scene against the kit's rules` (`KitRuleReport.Report()` for MCP): an
  opt-in console report of scenery past the scene's far clipping plane, Baked lights still needing a bake, walkable
  mesh colliders and role colliders off their layer, objects reached by more realtime lights than Quest's per-object
  limit, and textures over the Builder's Android size. Each finding names the object, the measured number against the
  kit's, and the skill to read, ten lines per rule at most, in one console message. A finding marked intentional with
  `KitRuleReport.Accept(ruleId, acceptId, reason)` (the accept id that ends its line, or the object itself) moves into
  its rule's Accepted count for that scene and object, kept in `ProjectSettings/AltspaceVRKitAcceptedFindings.json`,
  the only file the tool writes. It blocks no build, Play mode or CI. Skill `test-in-play-mode` teaches it;
  `build-a-low-poly-landscape`, `light-a-world`, `generate-geometry`, `place-furniture-and-props`,
  `optimize-meshes-and-materials` and `build-for-each-device` point at it.
- `wireVisibility` in `altspacevr-kit/features`: each listed object (a scene object, its hierarchy path, or an `apply`
  function for anything `SetActive` doesn't cover) shows only to whom its rule names (the world's owner, the room's
  admins, everyone) and in the instances it names (public, private, event, any), read from `GetRoomInfo` and the app's
  room event on every join and reconnect. A private instance's creator is a room admin there but never the world's
  owner, so owner-only tools stay hidden from them. Everything is hidden until the room is known and in SDK Play mode
  (`playMode: "shown"` for testing in the editor), with `current()` and `onChange`. `BS.Scene#GetRoomInfo` is typed
  with every documented field (`BS.RoomInfo`, `BS.WorldInfo`), and the boot report gains a `roomInfo` capability.
  Skill `share-state-and-sessions` teaches it, under Owner-only and room-admin tools.

## [0.59.0] - 2026-12-12

### Added

- `wireAreaTravel` in `altspacevr-kit/features`: areas named by the world, each with an arrival point, a yaw and a
  presence zone, follow one current area the host decides. Every page moves its spawn point with it; a player standing
  in another area is carried once per decision when the decision asks for it, a joiner once after the room settles,
  and everyone in an area on an owner reset newer than their join. An optional doorway carries on entry while open, and
  an optional `travelVeil` plays round each carry. Without the app's teleport or spawn-point capability nothing moves,
  and the page says so once. Skill `make-scene-transitions` points at it.

### Changed

- **Breaking:** `altspacevr-kit-skills --check` accepts only a kit release tag as the world's Unity package ref
  (`https://github.com/<account>/AltspaceVR-Kit.git?path=/unity#v<version>`). A world whose ref is a local `file:` path,
  a branch, a commit or an untagged version fails the check, which names the ref it found and the form it expects.
- Skill `share-state-and-sessions`: telling each player where they stand from their own XP status (a key's `state` and
  `resetsAt`, the weekly limit), with an example, and the app's toast options for those lines and for nudges.

### Fixed

- `altspacevr-kit-skills --check` verifies both skill homes and the links rewritten to the installed SDK, and reports
  a malformed `Packages/manifest.json` by name instead of crashing. World CI syncs the skills before checking, so there
  the check proves the sync works and the Unity pin agrees; a local run also verifies hand-edited copies.
- The world's SDK watch marks a pin current only when the registry lists it at the latest tag. It compares names in
  runtime source text, so a changelog mentioning a removed name no longer hides its disappearance. A pin ahead of or
  different from the latest tag closes an open watch issue.

## [0.58.0] - 2026-12-11

### Changed

- The skills sync is `npx --no altspacevr-kit-skills`, run in the world's `page/` (`npx --no -- altspacevr-kit-skills
  --check` for the check), in every instruction, the sync's own hint and the world checks workflow: `--no` runs only
  the kit installed there, never a package of that name fetched from the registry.
- The Node score server listens on `127.0.0.1` alone when `TRUST_PROXY=1`, as only the proxy in front should reach it;
  `HOST` picks another interface (the Bonto steps set `0.0.0.0`). It reads `X-Forwarded-For` only from a loopback or
  private address, and `TRUSTED_HOPS` names how many proxies add to it.
- `sealKeys(storage, world)` takes the world's name and keeps each world's key pair apart on a shared device.
- Skill `share-state-and-sessions`: XP keys pay nothing until the platform's admins link XP hooks to the world and write
  a rule for each key, said up front with how to check.

### Fixed

- A forged build announcement no longer makes its writer the room's host: the line of hosts orders builds only up to
  the live script's banner, an announcement newer than it goes last, and a host hands over only to a page announcing
  the live build. A build newly published to the world still takes the game as before.
- Forged writes to a host's keys during a host dispute no longer stand on other pages: the host puts back each one, at
  most once a second a key, the last one included; such writes no longer keep the dispute going, and a dispute ends 30
  seconds after it began at the latest.
- A machine record anyone writes no longer locks a run to the wrong player or seed, nor restarts a run under way: a
  page opens a run's session only from the host's word on `${tag}:host`, sent as it serves the run and every 3 seconds
  after, or for the player's own page from the record of its own request, and keeps that session through any record
  naming another player or seed for the run.
- The score server refuses any method but `POST` and `OPTIONS` before reading a body on both hosts, counts preflights
  against the address limit, and counts an IPv6 caller by its /64.
- The score server warns at start of a ledger pick whose stake returns itself or more on average.
- A playing page answers one sender's asks for missed inputs at most twice a second.
- A table host clears the near flags of players who left in one write, and each page writes its own flag again
  whenever the list disagrees with where it stands, so the cleanup neither drops a flag raised meanwhile nor brings back
  one dropped meanwhile.
- `isCount` takes only safe integers.
- The skills sync refuses a skill home or rules folder linked to a folder outside the world.
- The SDK watch downloads a package only from an `https://` address with a sha512 integrity, stops past 512 MB
  downloaded or 2 GB unpacked, and leaves out of its issue any file name with characters markdown could read.
- The secret scan runs with the kit's own gitleaks config, so a pull request's `.gitleaks.toml` can't turn rules off;
  the SDK watch and world checks workflows check out without keeping the token.
- `FlickerScan.Scan` clears only the images and report an earlier scan wrote in its folder, never the folder itself.
- A new world's `.gitignore` covers `.env`, `.env.*`, `.dev.vars*` and `*.pem`; the score server's covers `data/`. Its
  README enters `NONCE_SECRET` through the host's own secret settings, never a command line, and says what a replay and
  a board name can't vouch for.

## [0.57.0] - 2026-12-11

### Added

- `wireXpRewards` (`altspacevr-kit/features`): XP rewards through the scene's one Grant XP component. It names the
  world's keys to the app, checked against the app's key rule and limit, keeps the newest status (a status event
  outranks the first reply), and gives `grant`, `canEarn`, `status`, `onStatus` and a one-time weekly-limit hook; a
  watch-only page sends nothing, and each key is throttled apart from its own last grant. `roundsHeldHere` counts the
  rounds a page saw finish in the current game, so a reward for the whole game pays only those present for a share.
- Unity: `Tools/AltspaceVR-Kit/Add the XP rewards holder` (`XpRewardsHolder.Add()` for MCP) adds the holder with a
  BS Object Id and a Grant XP whose Minimum Seconds is 0.
- SDK types: `Unity.GrantXP#GrantKey`, `Scene.HostExtension` (optional) and the `host-ext` event; capabilities
  `xpGrants` and `xpStatus`; the XP page's key rule, key limit and status order in `checks/sdk-assumptions.json`.
- Skill: XP rewards in `share-state-and-sessions` (the feature, few clear keys, the shared cooldown).
- The environment coat in the Unity package: `Shaders/KitCoat.hlsl`, an include for a world's own URP shaders and
  Shader Graph's Custom Function node, lays snow on upward faces (amount, softness, optional noise, colour), wetness,
  tint, glow and a tint on baked light over a surface, all from `_Kit` global shader values presets set and zero
  leaves off; `AltspaceVR-Kit/Coat Lit` is a URP lit shader for light-mapped scenery on the SDK's BS/Mobile/PBR
  property names and mask packing that uses it. The skill documents every global (a test holds the table to the
  include), night for a baked world by tinting, and the per-material swap as the fallback for BS/Mobile shaders.
- `PlayerSnowfall` in the Unity package builds snowfall that follows each player: an emitter the SDK's Attached Object
  carries on the local player's body, flakes in world space that stop at roofs, sized to a Quest budget the skill
  gives, switched by a look's particles.

### Fixed

- `watchLocalPresence` counts a trigger contact from the local player's body, head or feet by its tag when the app
  sends no user with it, as it can when it doesn't place the local player; `isLocalContact` in
  `altspacevr-kit/sdk` is the same check for a world's own zones.

## [0.56.0] - 2026-12-11

### Added

- SDK types from 4.0.45: `Scene.ShowToast` (optional, as older apps lack it), `SetBlockLeftThumbstickClick` and
  `SetBlockRightThumbstickClick`, `SetSomeSettings`, `SetWorldBuilding`, world state (`WorldStateGet`, `WorldStateSet`,
  `WorldStateDelete`, `worldStateJson`, the `world-state` event) and the `object-removed` event; capability `toasts`.
- `npm run check:sdk-shape` holds `src/sdk/bs.ts`, the capabilities' members and `checks/sdk-assumptions.json` (the
  documented values the kit relies on, each with the words its page states it in) against the SDK version the skills
  are checked against: members, parameter counts, static or not, Promises the script shows, events and their detail
  fields, enum names and values against the enums page. CI runs it, and the daily SDK report lists, for a newer SDK,
  the declared names it dropped, every shape change, each disagreement and what only a run in the app can prove.
- Skills: world state and XP rewards (`share-state-and-sessions`), the Stereo shader for 3D pictures and screens
  (`build-for-each-device`), a video's failure reason for its fallback (`add-fire-v-player`), graphs and the page
  calling each other (`write-the-page-script`, `test-in-play-mode`), Udon events mapped by what starts them
  (`port-udon-behaviour`), baked light and the over-limits card for inventory objects (`build-inventory-objects`),
  `SetSomeSettings` and developer tools for everyone (`configure-world-settings`), the glossary and graphs-first
  creators (`onboard-a-new-creator`).
- `wireEnvironment` in `altspacevr-kit/features`: a world's look as named presets over a base (fog, ambient, the sun,
  global shader floats and colours, the sky, particles, fade seconds) and one-shot effects, switched through the host
  and kept in one record, so a late joiner lands on the blend everyone sees and a quick second switch turns round from
  it. Who may switch: the world's owner as the app vouches for it, named uids, players the owner grants in play, and a
  schedule by hours and days the host applies; refusals explain themselves.
- `EnvironmentGraph` in the Unity package builds the stock environment graph from allowed nodes: it fades fog, ambient,
  the sun, global shader values, the skybox (swapped at the midpoint) and particles over a look the page sends, then
  stops. The page and the graph share one payload layout, held by a test.
- Skill `switch-the-world-look`: presets, the record, who may switch, the graph, and what a look reaches and costs.

### Changed

- Skills checked against SDK 4.0.45.
- `watchJoins` shows the app's own toast through `scene.ShowToast` where the app has it; `message`, the scene graph's
  Return ID, is now optional and used only by an app without it.
- A mount whose controls a rebinding puts on a stick click blocks the app's running or seat recentring on that stick
  while ridden.

### Fixed

- `GameObject.SetRotation`, `SetLocalPosition`, `SetLocalRotation`, `SetLocalScale` and `WatchTransform` are declared
  to return the Promise the SDK returns, and `AddClass` sits on each widget the SDK defines it on.
- The SDK watch's name list now includes members `bs.ts` declares optional (`ShowToast?`).
- The space-state store drops a leaf whose key passes through `__proto__`, `prototype` or `constructor`, so state a
  player writes can no longer reach every object's prototype on every page; the store's key check refuses those parts
  and `keyPart` hashes them.
- The score server checks a player's runs this minute and gain this day before it replays a run, and spends a run id
  once it replays it, refused or not, so a resent or fresh run id can no longer keep the server replaying.

## [0.55.0] - 2026-12-10

### Added

- SDK types for things a player wears and for scene settings: `AttachedObject` with `attachmentRotation`, `autoSync`
  and `Detach`, `ColliderEvents`, the `grab` and `drop` events, a trigger event's `tag` and `name`, `PlayerTag` and
  `IsPlayerTag`, `SceneSettings` with `VoiceDistanceMultiplier` and `Scene.SetSettings`; capabilities `headWear` and
  `sceneSettings`.

- `localPlayer(scene)` in `altspacevr-kit/sdk` names this page's player when the app's `localUser` carries only an
  `rsess_` session id or the not-joined placeholder, finding the entry in the room's list by session id, uid or
  `isLocal`; a world's `HostedRoom.me()` returns `localPlayer(scene)?.uid`.
- `keyPart(text)`, `stateKeyProblem`, `stateWriteProblem` and `STATE_KEY_LIMITS` in `altspacevr-kit/sdk`: the app's
  space-state key limits, and a stable short hash for a part built from text that would pass them.
- `savedChoices` in `altspacevr-kit/sdk` keeps a player's settings on the device, each choice with the default it was
  chosen against and the settings version.
- Skills: light the page tints or dims per player (start colours saved in the scene, tint zones past the walls, one
  dim factor for the whole light), Bakery light strips by distance from the wall and Light Mesh self shadow
  (`light-a-world`); bone sphere colliders on animated creatures (`build-characters`); player identity, key parts and
  saved settings (`write-the-page-script`).

### Changed

- `comfortSettings` takes one options object, `{ defaults, resetAt, storage }`, and saves through `savedChoices`: a
  default the world changes reaches players who never chose that field and replaces a choice made against the old
  one, and `resetAt` resets a field whose meaning changed. Comfort choices and remembered slider values saved before
  this release carry no settings version: each valid field away from the current default is kept as the player's
  choice, made against that default.
- A slider's `rememberAs` value is kept only while the slider's `start` is the one it was chosen against.

### Fixed

- A page screen press acts at once: `quadClicks` reads a face's corners as the pointer arrives and uses them for every
  press in that visit, instead of three bridge round trips on each click queued behind the page's other calls.
- The store refuses a space-state write whose key or object member names break the app's key limits, warning once per
  key with the part at fault, so Play mode catches what the app refuses with `invalid_path`.
- `write-the-page-script` attaches to the player with `Attach("me")`, as `scene.localUser.uid` can be missing.

## [0.54.0] - 2026-12-10

### Added

- Scene export: the Unity package's `AltspaceVRKit.PageExport.SceneExport` (Tools > AltspaceVR-Kit > Export scene
  objects to the page, or `SceneExport.Export()` from MCP) writes the objects a creator marks (an EditorOnly child
  `PageExport:<kind>[:<name>]`, left out of the world) into `page/src/sceneExport.ts` with each one's path, world
  position and rotation and a kind (button, seat, spawn, screen, sound, custom), sorted and rounded so diffs stay clean,
  and refuses shared paths or names and objects the page couldn't reach. `bindSceneExport` in `altspacevr-kit/sdk`
  binds them all in one pass over the object table once Unity has loaded the scene, with `byKind` and a typed
  `one(name)` and a warning naming what the loaded scene lacks or holds twice at one path; `sceneExportProblems` is the check a world's test runs on the file.
- Play credits: `creditLedger` in `altspacevr-kit/features` reads the balance and every game's odds, tops up, stakes
  and settles against the world's score server, which issues each round to the table's host with a stake window,
  keeps every balance, takes a stake and pays a settle once per player and round, and draws each round's outcome once
  after its window from the world's own outcome table (`src/ledger.ts`, new `/ledger/*` endpoints on both hosts). Play
  money only, with no route to buy, send or cash out credits, top-ups capped a day, a ceiling on every balance and the
  odds shown; `share-state-and-sessions` holds the method and the rules.
- Hidden hands: `serverDeals` deals each player's seat from a pile the score server shuffles (`src/deals.ts`,
  `/deal/*`) for a deal the table's host starts with a roster of the seated accounts, so no page learns another's and
  no seat goes to an account the roster doesn't name; `sealKeys`, `dealSealed`, `openSeat` and `checkShowdown` seal hands a
  table's host deals to each seat's own key with salted commitments every page checks at showdown, and
  `Tables.hostChange` keeps an awaited change on the table's host. `build-a-board-game` says which to use and what
  each can't hide.
- Words in the player's language: `pageWords` in `altspacevr-kit/ui` says keyed rows from the world's language files
  with placeholders, plural forms and numbers by `Intl`, in the app's language, the browser's or the fallback, and
  writes them through the board text fit; `catalogProblems` is the test that every language has every key,
  placeholder and plural form (`write-the-page-script`).
- Shows and rides on one shared start: `runShow` in `altspacevr-kit/features` plays a `Timeline` of cues so every page
  and a late joiner see the same moment (the cue under way and the seconds into it, every cue a late timer missed),
  with `timelineMoment`, `cuesBetween` and `timelineStartedAt` in `altspacevr-kit/math`. `make-doors-and-lifts` adds
  rides that move the world past a rider who stands still.
- Pools of scene-built effects and sounds in `altspacevr-kit/sdk`: `effectPool(...).burstAt(point)` restarts a free or
  the longest-playing effect at a spot and switches it off after its time; `soundPool(...).playAt(clip, point)` moves
  a source to each of a turn's sounds and plays it there, merging a clip asked for twice side by side.
- `surfaceArea` in `altspacevr-kit/sdk` changes how the local player moves while they stand in a zone (ice, mud) through
  the SDK's Player Physics, putting the world's own values back as they leave.
- `wireScreenAim` in `altspacevr-kit/features` follows the laser on a page screen in sheet pixels, smoothed of the hand's
  shake by `aimFilter` (a 1€ filter in `altspacevr-kit/math`).
- `comfortSettings` in `altspacevr-kit/features` keeps each player's turning, reduced flashing and reduced motion on
  their device.
- `fairRandomInt` and `shuffled` (unbiased picks from the crypto source, or a seeded shuffle) and `dailySeed` (one seed
  for everyone on a UTC day) in `altspacevr-kit/math`.
- The boot capability report covers Player Physics.
- Skills: scene gravity is space-wide and reset when the player leaves, and surfaces players cross
  (`configure-world-settings`); what world files hold and can't (`share-state-and-sessions`); keeping YouTube playing
  on Quest and what an always-on browser costs (`add-fire-v-player`); page costs worlds paid on Quest, each with its fix
  (`measure-performance`).
- Mounts and controls: `wireMounts` in `altspacevr-kit/features` keeps one rider per mount through the host, gets the
  rider on and off through the mount's own drive graph, frees the mount when its rider gets off, leaves, goes quiet or
  is teleported off, sends a mount left idle back home, and passes the rider's intents to the graph only on change at a
  capped rate, blocking the app's own use of the controls the rider's scheme takes over. `watchControls` turns the app's
  controller and keyboard events into named intents (move, turn, jump, action, exit) under a scheme the creator picks
  (`steer`, `twin-stick`, `throttle`) and rebinds by the SDK's enum names. `make-grabbables-and-seats` holds the Unity
  recipe: the synced body, its seat and its drive graph.
- Seats, turns and tables: `wireTables` in `altspacevr-kit/features` keeps who sits where at each table, runs turns in
  seat order through the table's host with a deadline, acts for a player out of time or gone and stands up one who
  keeps missing, and gives every page, a late joiner included, the same seats, turn and time left. Each table elects
  its own host from its seated and nearby players and hands over when that host stalls, so one slow page never holds
  up the other tables. The game's rules stay the world's own (`TableGame`); `build-a-board-game` says how.
- Arcade machines: deterministic sessions in `altspacevr-kit/net` (`wireSessions`: the player's page plays live, every
  other page replays its numbered inputs a little behind, rolls back for a late one, asks for lost ones, loads a
  snapshot in parts on joining late or on a differing hash), stations in `altspacevr-kit/features` (`wireStations`:
  claim through the host, play, leave, play again, freed on game over, silence, leaving or walking away, runs submitted
  to the score server, a run ending at the game's `mostTicks` on the page and in the replay alike), deterministic 2D circle physics in `altspacevr-kit/math` (`stepWorld`), and a drop-and-merge
  template (`dropAndMergeGame`, `dropAndMergeScreen`) that `template/score-server/` lists as an example replayed game.
- Leaderboards and saves players can't fake: `scoreServer` in `altspacevr-kit/features` proves the player with a
  single-use role token on every request, and `template/score-server/` is the server a world copies, for Cloudflare
  or any Node host (Bonto included), which works out every score and total itself.
- A Quest-first workflow with an optional richer PC version from the same scene (`build-for-each-device`).
- `npm run check` fails when one rule is written into two skills (`check:overlap`).
- Skills carry a category, and the skill index is grouped by it in `AGENTS.md`, `llms.txt` and the rules every world
  syncs, so the index is in every world's context.
- A `design-for-comfort-and-access` skill: comfort while moving, access for seated, one-handed and colour-blind players,
  captions, arrival at the spawn, safety by design, and the comfort pass a test run checks.
- Skills gain sourced practice: light probe and reflection probe layout, light leaks, checking a bake and albedo ranges;
  texel density, vertex channels, texture block sizes, export scale, weighted normals, trim sheets, depth offset,
  standard dimensions and a modular grid; terrain choice, scatter budgets, impostors and wayfinding outdoors; rolloff
  curves, a world's own mixer, variation pools, priority and ambience beds; comfortable lifts and fades, host fencing,
  request rate limits and held objects that stay held; a multiplayer test matrix, testing under lag, visual baselines,
  scene checks in batch mode and a pre-release gate.

### Fixed

- Hosting: a page that takes over from a silent host settles its claim, so a late beat from the old host can't take
  the role back; a host that turns watch-only hands over at once.
- The owner check asks for the role token when the room info times out, instead of treating the owner as a visitor.
- Boards redraw when composed text changes with the same names; menus rebuild when their item count changes; offer
  cards follow face changes and show tone-less badges; the travel fade can't stay stuck after a failed reopen.
- Skill sync accepts only plain skill names from its manifest, survives an interrupted run, keeps a world's own
  ignore lines and links the SDK docs that match the pinned version.
- The SDK watch checks the download against its published hash, rejects a truncated package and reports a failed
  download as such; the weekly skill review installs its dependencies.

### Changed

- Each topic has one skill: `bake-lighting` becomes `light-a-world` and owns realtime lights too; `generate-sounds`
  becomes `make-sounds` and owns importing and placing sound; `optimize-lights-effects-and-audio` is split into the
  skills that own its parts. A full read of every skill against the others removes advice that conflicted in
  practice, and repeated rules link their one home.

- A soft glow from a lit or backlit object onto nearby surfaces (a TV ambilight, a sign, an LED cove) is baked from small
  lights along its edge plus an emissive edge, scaled to the object's size.
- Flicker and strobe keep to three flashes a second; on-device performance is judged by App GPU time and stale frames
  rather than FPS; a mirror that shows only the room is faked and the SDK mirror kept for live avatars; one-shots
  preload only where timing matters; the sky dome is the default sky; and baked occlusion culling is noted as deprecated
  by Unity, with the page's room views as the lasting half.

## [0.53.0] - 2026-12-10

### Added

- `BS.Scene.FindByPath` in the SDK types: `Find` matches a bare name only, so an object found by its place in the
  hierarchy (one of several objects with the same name) needs the path call.

## [0.52.4] - 2026-12-09

### Changed

- Every skill is checked against SDK 4.0.44: inventory objects build a version per safety level, mirrors start from
  the SDK's ready-made mirror, walk-through portals link areas without a fade, and skills link the SDK's pages instead
  of copying its component lists and registry scopes.

## [0.52.3] - 2026-12-09

### Fixed

- The SDK release report unzips the SDK package before reading it, so it lists the docs a new SDK changes.
- The testing skills find Play mode's player by its camera, for the player SDK 4.0.44 brings.

## [0.52.2] - 2026-12-09

### Changed

- Every object in a world has one owner, a generator or hand edits: the base structure is generated once and handed
  over, what repeats or derives is generated, everything else is placed by hand.
