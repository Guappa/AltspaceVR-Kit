# Architecture

Where each part of the page package lives, how a world starts on the kit and moves its pin, and what the app lets a
page own. [docs/page-package.md](docs/page-package.md) is the tour with examples; this file is the
map. The rest of the kit (skills, the world template, tools) and its rules are in [AGENTS.md](AGENTS.md).

## Layout

Each area is a folder under `src/` whose `index.ts` is its package export, `altspacevr-kit/<area>`. `biome.jsonc` holds each
area to the ones below it with `noRestrictedImports` (`math`, then `sdk`, then `ui` and `net` side by side, then
`features`), and `noImportCycles` covers the rest.

- `src/math/` is plain maths with no SDK and no clock of its own: every call that depends on time takes it as a
  parameter, so every page computes alike. `geometry.ts` is vectors and rotations, `readers.ts` the checks that read
  untrusted values, `random.ts` the seeded random (`seededRandom`) and unbiased crypto picks and shuffles for draws no
  page must repeat (`fairRandomInt`, `shuffled`), `fade.ts` eases a value to its target at a capped rate and turns
  round from where it got to, and `cycle.ts` places every page at the same moment of a wall-clock cycle, blends round a
  loop of stops and gives one seed for a UTC day (`dailySeed`). `timeline.ts` is a show's cues at seconds after one
  shared start, the moment a page or a late joiner stands at and the start a record yields; `sharedEvents.ts` is a shared event's
  send-stamped record, moved onto each page's clock as it arrives, and where a page arriving mid-run or a repeating run
  starts; `aimFilter.ts` smooths a
  shaking laser's aim point, hard while it creeps and lightly while it sweeps. `bigNumbers.ts` names a big number by
  its scale at three significant figures (`12.5M` or `12.5 million`), then in scientific notation. `hash.ts` hashes whole numbers and text alike on every engine and keeps a random
  state a game can save. `circles/` is deterministic 2D physics in whole fine units: `body.ts` the bodies, world and
  settings, `contacts.ts` pushing pairs apart and off the walls and the bounce and friction after, `step.ts` one fixed
  tick (growth, substeps, sleep, the merge hook over touching pairs in sweep order). A world's game rules (a battle, a
  shop) are the world's own code, built on these.
- `src/sdk/` is the only kit code besides `src/ui/` that touches `BS.*`. `bs.ts` declares the part of the app's API the
  kit and its worlds use, as the SDK ships no typings. `store.ts` is the space-state store, which starts from the app's mirror when made after the room was handed over, and `roomJoined`, the wait before a page reads the room, which every host makes first (`src/net/arrival.ts`); `stateWrites.ts` serializes
  writes per key and retries rate limits with the latest queued value while its ownership predicate holds. `objects.ts` finds scene
  objects by name in the table the SDK hands the page at load (Unity is asked only for a name missing or shared there),
  says what a missing one is for, names an object by its full path from that table (`objectPath`, and `objectsUnder` for
  a holder's family), and checks the loaded scene carries the page's build stamp. `sceneExport.ts` reads the module the
  Unity package's scene export writes (marked objects' names, kinds, paths and poses): `bindSceneExport` resolves them
  all from that table in one pass once Unity has loaded the scene, naming paths it lacks or holds twice, and `sceneExportProblems` is the check a world's test runs on the file.
  `presence.ts` counts the local player's contacts with a zone and follows the local head while its pose is fresh.
  `capabilities.ts` lists every member of the app's API the kit and its worlds call, grouped by what a player loses
  without it; a page reads it once at boot, logs one `[capabilities]` line and a warning per missing group, and
  `unityBridge.ts` turns the undocumented component bridge's groups into what the page may call.
  `oneShots.ts` reads tagged one-shots and their sender; `roles.ts` asks the app's role token whether the local player
  owns the world. `quadClicks.ts` supplies world corners and click points for unit quads, reading the corners once
  per visit of the pointer (or at a click with no visit before it), and the laser's aim point on one the same way. `scenePools.ts` takes members
  of a scene-built pool in turn: `effectPool` bursts an effect at a spot and switches it off after its time,
  `soundPool` gathers one turn's sounds, moves each source with an awaited `SetPosition` and then plays it.
  `stateKeys.ts` holds the app's space-state key limits, the check the store runs on every write and `keyPart`, which
  shortens a too-long part to a stable hash. `localPlayer.ts` names this page's player from the room's list when the
  app's `localUser` lacks a uid. `savedChoices.ts` keeps a player's settings on the device, each choice with the default
  it was chosen against and the settings version, so a changed default reaches players who never chose that field.
  `placement.ts`, `bsValues.ts` (vectors, and `hexColour` for a colour a graph parses), `deviceStorage.ts` and
  `errors.ts` are small helpers.
- `src/ui/` draws every panel and radial button in one theme: one file per primitive (`panel`, `card`, `title`,
  `readout`, `button`, `toggle`, `slider`, `offerCard`, `menu`, `board`, `radial`, `spotMenu`), `theme.ts` for the tokens and
  `DEFAULT_THEME`, `transitions.ts` for the fades every primitive shows and hides by, `elements.ts` for the element
  helpers under them. `words/` is the world's words in the player's language: `catalog.ts` the rows and the check that
  every language has every key, placeholder and plural form, `language.ts` the choice of language (the app's by tag or
  name, the browser's, the fallback), `pageWords.ts` filling rows with `Intl` numbers and plurals and writing them
  through the board text fit.
- `src/ui/pageBoards/` builds DOM parts for page textures. `title.ts` owns title signs and purse readouts;
  `offer.ts` offer cards and button labels; `row.ts` fixed-width card rows; `current.ts` the current panel;
  `footer.ts` notes and actions; `frame.ts` the optional header/body/footer slots. `styles.ts` holds neutral solid
  background tokens. `dom.ts` compares fields before writing; `state.ts` keys visible content; `textFit.ts` measures
  and caches canvas widths, shrinks and ellipsises, never below `PAGE_TEXT_FLOOR` (18 design px, the least a headset
  reads from a board), and refits when fonts load. Content uses `MenuContent`, including
  optional `current`. Add the next board part here as its own module and export it through `index.ts`; world words,
  pictures, fonts, decorations and skin stay in the world.
- `src/net/` is a room playing together. `room.ts`: host election and a split room healing; a present host changes only
  by an authenticated handover, departure or silence, including handing the game to a newer build. `builds.ts`: the
  build stamp and banner, each player's announced build, the line of hosts, ordered only by the build the live script
  vouches for: an announcement newer than it goes last, and a handover goes only to a page announcing the live build.
  `updates.ts`: the once-a-minute check of the live script and what an update means for this page. `alive.ts`: the
  host's alive stamp and the reset for a joiner of an empty room. `requests.ts`: requests that resend until the state
  they ask for shows, capped per sender, carrying the owner's `fromAdmin`. `owned.ts`: the host's guard over the keys it
  owns; an echo counts once and consumes every older write still in flight on that path. `snapshotLink.ts`: the
  snapshot one-shot and the host's phase beat. `schema.ts`: the snapshot schema that packs,
  reads and checks a record.
  `session/` is deterministic sessions: `game.ts` the contract a world's pure game meets, `replay.ts` a run replayed
  from its seed and inputs (as a score server does), `timeline.ts` one copy of a run with its checkpoints, hashes and
  rollback, `messages.ts` and `chunks.ts` what travels and a snapshot in parts, `sessions.ts` the playing page and the
  watching pages on one one-shot tag.
  `objectHost.ts` and `matchHost.ts` set `HostedRoom.host` from the app instead of the election: the owner of a hidden synced
  object, who names itself by one-shot each second as the app tells a page only whether it owns the object, or a match's
  host. Both announce and prune builds (`roomBuildsUpkeep.ts`) and pass over watch-only pages; neither uses the alive stamp or
  a handover. A page that loses the role calls `Store.catchUp()`.
  `sharedProgress.ts` is shared state with no host: each value carries its round and merges by one rule, and a page that
  hears one behind its own writes its own back after a random wait, so most find it done.
  `RoomWiring.handoverTag` is optional and defaults to `${hostPath}:handover`. The page a handover names writes the host
  key too, as the leaving page may close before its own write goes out.
  A silence claim remembers the host it challenged: that host's refusal or authenticated beat withdraws the claim
  while the host remains present, up to a silence window after the claim lands. On a beat the withdrawing page also
  sends that host a handover, in case it had given way to the claim, as two that claim from each other both would.
  Pending store writes and long local frames restart the silence grace. After applying a map change, a world calls the returned
  `RoomHandover.deferSilence()` to give delayed messages the same grace.
  `hostSplit.ts` ends two pages hosting at once. A page whose own alive stamps went unanswered for 3 seconds gives way
  to another host it has heard for 6; a page that took the role from a silent host hands it back after 12 if that host
  still runs, which settles a room where the other page is on a kit without this. The same goes for a host the room had
  lost from its list, whose own page may never notice; one that is back for 10 seconds without a beat has stopped and is
  forgotten. A page that loads to find itself named
  as host gives way to the next in line at its first beat, or to another after 6 seconds of beats, if it first hears it
  within 10 seconds of a live alive stamp reaching it. A page whose handover arrived late, so that its giver hosts again
  and is heard within 10 seconds, gives the game back after 12 to a giver with the lower player id and after 18 to one
  with the higher, so two that handed it to each other don't both let go. None of them reads a claim from the other
  page. A page that loses the role to a second host calls `Store.catchUp()`, which hands every watcher the room's
  current value again, and the one that goes on writes its owned keys again (`HostedRoom.restateOwned`), as either may
  have missed what the other wrote. `RoomBuilds.prune` keeps a build for a minute after its player leaves, since a page
  that never noticed it was gone doesn't announce it again.
  `HostedRoom.claimEpisode` belongs to the election and owned-key guards: during a dispute each stranger's write to an
  owned key is put back at most once a second, the last one included, and the dispute ends after a claim window without
  a conflicting claim or beat, or 30 seconds after it began. Following another host also ends it.
  `Store.write` and `share` accept an ownership predicate checked before each attempt; `guardOwned` supplies it for
  host-owned keys and drops writes from followers. `Store.writing()` includes queued, in-flight and retrying writes.
- `src/features/` holds a feature many worlds share as one declaration built from the areas below: `versionBoard.ts`,
  a build's version and notes on a board, with the one status that drives the board and any notice.
  `pageScreens.ts` scales layout coordinates, places design-sized screen areas and projects unit-quad clicks into DOM
  actions through the sheet mapping. `pageScreens/sheet.ts` owns viewport pinning, the body turn-back from visible
  dimensions and page offsets, and the single scene message requesting browser size. `pageScreens/pacer.ts` owns
  registered screen updates: 250 ms beat, 100 ms change request, three changed faces per frame, immediate forced
  writes. Its clock is injectable. The Transform bridge reads world corners, including parent scale; a click
  refreshes them across map moves. Add sheet machinery here, board DOM under `ui/pageBoards/`.
  `joinNotices.ts` shows the app's native toast and a chime when another player arrives: the world gives the words and a 2D chime
  source, and for an app without `ShowToast` a scene graph (On JS Return Value into BS Add Toast Message); the arrivals the app reports at page
  load and quick reconnects stay quiet.
  `serverLink.ts` is a page's link to its world's own server (`template/score-server/`): a nonce, a role token made for
  it and the request on every call, a fresh token once for a refusal one fixes, each failure warned once.
  `scoreServer.ts` stands on it: runs with a page-made run id, the board, and saves debounced into one.
  `creditLedger.ts` is play credits on the same server: balance and odds, capped top-ups, rounds the server issues
  with a stake window, a stake and a settle each taken once per round, the outcome the server's own draw.
  `stations/` puts sessions on machines: `record.ts` a machine's record and the requests for it, `host.ts` what the host
  serves and when it frees a machine, `stations.ts` the wiring (claim through the host, play, watch, free, submit the
  run to the score server). `dropAndMerge/` is a game template on it: `game.ts` the pure game (sizes and scores from the
  world) that pages and the score server's replay share, `screen.ts` its canvas on a page screen.
  `tables/` seats players and runs their turns: `record.ts` a table's record and the requests for it, `turns.ts` the
  pure rules every host applies alike (seats, seat order, the deadline, acting for a player out of time or gone,
  standing up one who keeps missing), `host.ts` the room's own election run per table over its seated and nearby
  players, and `tables.ts` the wiring (requests through the table's host, the record as a key it owns, the beat that
  carries the turn's clock to every page and to the next host, and `hostChange` for an awaited change on the host).
  `sealed.ts` is hidden hands a dealer may know: device-kept ECDH keys published in user state, boxes sealed to one
  seat and bound to their context, salted commitments and the showdown check every page runs. `serverDeals.ts` is
  hands nobody but their holder sees, dealt by the score server to the accounts in the host's roster.
  `controls/` turns the app's input events into named intents: `schemes.ts` the intents, the creator's schemes by
  the SDK's enum names and `rebindControls`, `mapper.ts` the pure mapping from events to intents (dead zone, steps,
  keys and sticks added), `controls.ts` the wiring to the scene's events. Anything a player steers takes these intents.
  `mounts/` holds who rides each mount: `record.ts` a mount's rider lock and the requests for it, `host.ts` what the
  host serves and when it frees a mount or sends it home, `intentLink.ts` the intents to the mount's graph on change at
  a capped rate, `mounts.ts` the wiring (claim through the host, the rider's beat, getting on and off through the
  graph, blocking the app's own use of the controls while riding). The mount moves in its own graph, never the page.
  `environments/` is the room's one look: `look.ts` presets as data over a base, the blend and the text the scene's
  environment graph reads (the layout `unity/Editor/EnvironmentGraph.cs` shares), `schedule.ts` presets by hours and
  days, `record.ts` the record and the requests for it, `host.ts` who may switch and what the host serves, and
  `environments.ts` the wiring (requests through the host, the record as a key it owns, each page sending its graph the
  blend at this moment and the seconds left, effects fired once per event, the schedule applied on the host).
  Presets also carry world-defined season/weather labels; the same wiring exposes current-state subscriptions,
  optionally filtered to season or weather changes, without another shared record or scene fade system.
  `shows.ts` plays a timeline from its shared start: the cue a late joiner lands in with the seconds into it, every
  later cue on time, every cue a late timer slept through. `comfortSettings.ts` keeps each player's own comfort
  choices (turning, reduced flashing, reduced motion) through `savedChoices` for whatever the world turns, flashes or
  shakes. `visibility.ts` shows or hides objects by who the local player is in this room (the world's owner, a room
  admin, anyone) and which instance it is, from the room the app reports, hidden until it does. `xpRewards/` is XP rewards: `status.ts` reads the app's status as the page may rely on it, `rewards.ts` names
  the world's keys to the app, keeps the newest status (an event outranks the first reply) and grants through the
  scene's one Grant XP with each key throttled apart, nothing from a watch-only page, and `heldHere.ts` counts the
  rounds this page saw finish in the current game. `pageScreens.ts`'s `wireScreenAim` follows the laser on a screen in sheet pixels through the aim filter.
  `travelVeil.ts` pins a world's shell round the page's own player's head and plays one 0-to-1 timeline in `_Tint`'s
  alpha (`_Glow` the swirl's colour): shut at `VEIL_SHUT_AT`, the jump, the rush to `VEIL_OPEN_FROM`, then open; a failed
  jump still opens. The world's shader draws every beat from that value.
  `areaTravel/` follows the room's current area: `record.ts` the record and its reader, `host.ts` the records a host
  decision or doorway change leads to and the pure rule for when a page carries its player, `areaTravel.ts` the wiring
  (the record as a key the host owns, carries only on the host's one-shot, once per decision and once for a joiner
  after the room settles, the spawn point following the area, the doorway, `travelVeil` round each carry), and
  `areaScenery.ts` which area this page's player stands in and the switching of each area's parts by it: its scenery, and
  what `onDemandAreas.ts` loads as an asset snippet, called ready only once `areaLanding.ts` finds its own floor.
  `rounds/` is a game in rounds: `record.ts` the round and the requests for it, `rules.ts` the pure rules (dealing roles
  to players and parties, who is out, when it ends, what time changes), `rounds.ts` the wiring on `net/hostedRecord.ts`
  and what each player may see. `playerGroups.ts` moves the page's player to their group's place with its respawn point
  and settings. `holdActions.ts` is the page's half of a timed hold: which action is within reach, who works on it and
  the host's check; `unity/Editor/HoldGraph.cs` builds the graph that times it and fills the bar.
  `items/` is who keeps what players hold, over the pure rules in `math/items/`: `actions.ts` the calls every keeper gives, `ownItems.ts` the player's own page as keeper, `serverItems.ts` the world's score server
  as keeper, one request at a time with whatever was asked meanwhile in the next, `roomItems.ts` the host as keeper on `net/hostedRecord.ts`, and
  `record.ts` what it shares: the holdings, how far each player's asks are served, so a repeated one is served once, and
  the latest asks in full, from which pages hear what was done. A page sends its asks one at a time and shows them all done meanwhile.
  `sharedThings/` keeps a small state for each of a world's named things in one record: `namedThings.ts` what they share
  (a turn count, so a press is served once against the state its player saw), `givingWay.ts` tries, waits and closing
  again, `delayedSwitches.ts` a change some time after the press. `followers.ts` gives orders to the characters
  `unity/Editor/Followers.cs`'s graph walks and hears on the host what they reached, through `net/hostNotices.ts`, which
  gets one page's notice to the host exactly once; hold actions use it too. `bots/` thinks for characters on the host's page
  and orders them through `followers.ts`: `eyes.ts` asks `unity/Editor/Bots.cs`'s graph who is where and in sight, `bots.ts`
  gives each its turn and the world's own rules. `unity/Editor/MovingParts.cs` needs no page.
  `wardrobe/` dresses players: `outfits.ts` the pure rules of who wears what, `joints.ts` the joints on this page's player,
  `restingArms.ts` which of their arms hang, `wardrobe.ts` the wiring on `net/hostedRecord.ts` and the words for the graphs.
  `net/lingering.ts`, which rounds use too, keeps a player counted as here for a while after they drop out of the room.
  `unity/Editor/Wardrobe.cs` builds the sets, `WardrobeRig.cs` the frames that fit and bend them and `WardrobeGraphs.cs` the graphs.
- `src/text.ts` holds every sentence the kit writes, to a player or the console, but the maths', which
  `src/math/messages.ts` holds so math imports nothing outside math. Words a player reads that belong to a world come
  in as parameters.
- `build/` is the Node-only page build a world's `build.mjs` calls (`altspacevr-kit/build`): `page.ts` wraps esbuild,
  readable first and minified only past a size threshold, and `messages.ts` holds its sentences, kept out of `src/text.ts`
  so no page bundle carries them.
- `checks/` is what each world runs: `biome-base.jsonc`, `style-rules.ts` (each rule a function over files),
  `bundle-stamp.ts` (the optional report on a page bundle's build banner),
  `check-boot.mjs`, `jscpd.json`, `world-checks.yml` (a thin caller of the kit's reusable `.github/workflows/world-checks.yml`) and `world-words.json` (the genre words nothing
  that ships may use). `sdk-watch.mjs` and `sdk-watch.yml` (a thin caller of the reusable `.github/workflows/sdk-watch.yml`) compare a world's pinned creator
  SDK with the registry's newest: every SDK name the kit and the world use must survive, the docs' changes are listed,
  and each entry of `sdk-workarounds.json` (a gap the SDK leaves and how the kit or a world covers it, with search
  terms) whose terms the new docs mention is flagged as possibly solved natively. `sdk-assumptions.json` lists each
  documented value or script behaviour the kit relies on with its file and words, which `scripts/sdk-shape.mjs` checks, with `bs.ts`'s
  shapes, against the SDK the skills are checked against.

## Audio, scene policies and page controls

- `math/items/` is the item rules a page and a score server run alike: `holdings.ts` the kinds, containers and stacks with
  their packed form, `changes.ts` a list of changes done whole or not at all, `actions.ts` the world's named actions, and
  `serverKept.ts` what a server keeps, for whom and between whom. `math/plainData.ts` compares and measures plain JSON.
- `math/stopCounts.ts` holds the steps a world counts visits by and their check, run by `features/stopCounts.ts`, which sends
  each count at most once, and by the score server, which adds up totals and keeps no player with them.
- `math/shuffleBag.ts` draws without replacement and avoids a repeated boundary choice. `math/paths.ts` projects
  onto a path and spaces authoring points along paths and closed outlines.
- `sdk/audioStream.ts` binds scene-built native streams and acknowledges their graph envelopes. It decodes nothing
  and animates no source from the page. `features/music/music.ts` selects playlist content, sequences one or two
  decks and handles transport, state polling and failures. The native envelope method lives in `make-sounds`.
- `features/soundGroups/record.ts` validates mute records and revision-bound requests; `soundGroups.ts` wires them
  through the existing host guard and request channel. `features/audioCues.ts` is cue admission policy with an
  injected clock; native graphs own autonomous cue timing. `features/ambience.ts` sends channel levels, while the
  sound skill owns the native spatial normalization and area-blend graph method.
- `features/followingPanel.ts` sends permission-checked summon, pin and dismiss modes. Its graph method belongs to
  `write-the-page-script/following-panel.md`. `features/assignedGrabbable.ts` sends assignment grants and home
  requests; the grabbable skill owns native grabs, ownership and respawn physics. These graph methods need app tests;
  the kit does not substitute page movement loops for them.
- `sdk/localPlayer.ts` also waits for a joined identity and matches visit-bound records to the current session.
  `sdk/zoneReports.ts` buffers bounded, named zone reports and owns optional callback installation/disposal.
- `ui/pageBoards/slider.ts`, `transport.ts` and `release.ts` own accessible DOM controls and release presentation.
  `features/versionBoard.ts` binds the latter to the existing version status, with unsubscribe/dispose lifecycles.

## Rules every area keeps

- Nothing in the kit names a world or a world's things, and no game's rules live here: a battle, a shop or a score
  belongs to the world that plays it. Examples are invented. The drop-and-merge template is a genre's mechanics with
  every size and score the world's.
- The score server's `src/kit/` is a byte-for-byte copy of the pure files its replay and deals need (`math/circles`,
  `math/hash`, `math/random`, `math/items` with `plainData` and `readers`, `math/stopCounts`, their `messages`, `net/session/game` and `replay`, `features/dropAndMerge/game`); a test
  fails when they differ. The shared `src/world/` may also import `altspacevr-kit/math` from the server's kit dependency,
  pinned to the page's release tag; `check:world` checks the tags and byte-identical world copies.
- The page decides when something changes and Unity carries it in between. Every call crosses the app's bridge
  asynchronously, which is fine for tens of changes a second and wrong for anything per frame, so nothing moves, fades
  or animates from the page per frame: a route unit gets one pace per straight stretch, and a panel fades in a handful
  of opacity steps.
- Anything drawn is built into the scene, where it gets static batching, lightmaps, occlusion culling and Quest texture
  compression. The page shows, hides, places and recolours what the scene holds, from pools the scene sizes.
- The app defines `BS` only once the page has loaded, after the bundle's modules run, so no module touches `BS` as it
  loads; `check-boot.mjs` loads every module without it and fails the one that does.
- A shared game has no host where its values can merge in any order. Where one is needed, the host decides and every page
  computes alike, so a page that takes over hosting holds the game as it stands.
- A request names the state it asks for, so a repeat is turned down as stale and a resend to a new host buys nothing
  twice.

## A world on the kit

A world depends on the kit by tag, so a kit change reaches a world only when that world
moves its pin. `docs/page-package.md`, Using it from a world, has the lines a world's checks take from the kit.

**Starting a world.** A new world is its own repo. Its creator's agent follows
`skills/onboard-a-new-creator/SKILL.md`: the tools at the versions the kit needs, the kit's `template/` copied to the
repo root (`AGENTS.md`, `CLAUDE.md`, the `.gitignore` that keeps regenerated files out of git), the Unity project,
the services the creator chooses, and a first-run check.

**Adopting it.** Install the newest tag, then name it in the shorthand npm resolves the same way on every machine
(`docs/page-package.md`, Using it from a world, has both lines). A world's CI starts from `checks/world-checks.yml`.

**Moving a world's pin.** The install line above with the new tag, the dependency set to it, `npx --no altspacevr-kit-skills`
in `page/` so the world's agents read the skills of that tag, the world's `npm run check`, and one commit (`build: pin
the kit at v<x.y.z>`). Code a world needs that left the kit (a game's rules) becomes the world's own, copied from
the tag it last pinned.

**Uploading a world.** In this order:

1. Stamp the scene last: the world's scene generator names a fresh stamp object and writes the same name into the
   page, since the app keeps a built scene cached for minutes after an upload and never a page (`carriesSceneBuild`).
2. Build: the world's build script writes `buildBanner(stamp)` as the bundle's first line, and stops on `notesProblem`
   and on a scene that doesn't carry the stamp.
3. Check the world the uploader has selected by its id, slug and address, not only its name.
4. Upload. Every page in the room reads the new banner within a minute and asks its player to rejoin.

## What a page can own

Each capability measured page-created against scene-built, in SDK Play mode and the desktop app, with real hands for
the rows that need them; the pick weighs performance first, then reliability.

| Capability | Page path | Measured | Pick |
| --- | --- | --- | --- |
| Trigger zones | `new BS.GameObject`, `SetLayer` to the zone layer, `BoxCollider` with `isTrigger`, `ColliderEvents` | Fires for the same parts as a scene-built zone in the same place, within 0 to 14 ms of it: body, head, hands and feet (the event's `detail.tag` names which; Play mode has the body only). Twenty page zones beside fifteen scene ones raise no errors; frame time wasn't measured, as a zone only raises events and the page polls nothing. | The page creates them. Anything that reacts to a hand is a clickable or a grab handle. |
| Clickables | The same with a solid collider on the UI layer | Clicks arrive under the same pointer range as a scene object's; the event carries the hit `point` and `normal`. | The page creates them. |
| Grab handles | `GrabHandle` on a page-made body with a `Rigidbody` | Grab and drop events arrive, and a distance pull carries the object to the hand. A direct hand grab registers but binds no joint, so the object keeps its own physics; the fix to prove is a World Object on the body, which a mounted body needed before it would swing. | Page-made where a distance pull is enough; anything carried in the hand stays scene-built until the fix is proven. |
| Synced objects and mounts | `SyncedObject`, joints | Not measured from the page. | Scene-built. A mount's drive graph moves it; the page holds the rider lock and sends intents (`features/mounts`). |
| Sound | Scene-built pooled `AudioSource`s the page moves with `SetPosition` and plays by clip index | A moved pooled source plays at its new spot. A page can also play a sound from a URL (`PlayOneShotFromUrl`). | Scene-built pools, clips by index; long music streams from the world's assets. |
| Animation | Legacy clips on scene objects, restarted by `SetActive` off and on | As built. | Scene-built. |
| Visibility and transforms | `SetActive`, `SetPosition`, `SetLocalScale` on scene objects | As built. | The page drives scene objects. |
| Renderer colour, particles stopping and starting | The undocumented `BS.Unity.Renderer` (`SetMaterialColor`, `ClearMaterialProperties`) and `BS.Unity.ParticleSystem` (`Stop`, `Play`) through `GetComponentAsync` | Works in the app, on objects with a BS Object Id; a colour sent in the same tick as `SetActive(true)` lands frames later. | Read once at boot (`unityBridgeOf`), with every effect still switching without it. |
| Renderers, textures, particle systems, clips | Not candidates | A page-made renderer misses batching, lightmaps, culling and texture compression. | Scene-built. |

What the app does to a page, measured:

- A page reload (`location.reload()`) reloads the whole space: the app leaves the room and loads the instance again
  with the loading cage shut, so the player can't walk. Pages never reload themselves; every newer build asks its
  players to rejoin (`net/updates.ts`).
- Space state belongs to one instance and outlives the visit (the SDK's multiplayer overview says for how long), so
  a game left behind is there for the next arrival; the alive stamp (`net/alive.ts`) tells it from a running one.
- `pose-update` arrives only while a player moves, and some clients send it only on a teleport, so the last head pose
  can be a spot the player left long ago; a panel that must face them orbits on a billboard (`ui/spotMenu.ts`).
- As the scene loads, the SDK sends the page every object carrying an id, once, into `scene.objects`; reading a name
  there costs nothing, while each `Scene.Find` is a round trip that waits on Unity's frames. Thousands of them held a
  world's boards and music back by tens of seconds, so the kit reads the table first.
- A page's console lines land in the app's `Player.log`, prefixed `[Ora JS]`, the first place to look when something
  works in Play mode and not in the app.
- SDK Play mode gives a page no role token, so the owner's controls show only in the published world.
