---
name: write-the-page-script
description: "Use when writing a world page script and what players press, read or share: shared state packed into records, late joiners, game resets after an empty room, players on different page versions, timed events everyone sees and countdowns, hello on joining, buffered trigger-zone reports, player controls, objects attached to a player the page can't change; menus, buttons, settings sliders, on and off switches, floating panels, summon a panel in front that follows you, pin or dismiss it, spot menus facing players, radial buttons, cards opening and closing, headings, a shop with items to buy, show what the player is holding, huge numbers like 12.5M or a billion, scoreboards, info boards and text that fits (long names, painted frames, web page boards with rows of cards), accessible page sliders and playback transport controls (play, pause, next, previous), nameplates resizing to text, menus in world colours, words in the player language, and what the page can reach."
metadata:
  category: "page"
  sdk-checked: "4.0.50"
  sdk-checked-on: "2026-12-25"
---

# Write the page script

## Page script patterns

- The kit (`altspacevr-kit`, pinned by tag in each `page/package.json`) is what every page stands on: read its
  `docs/page-package.md` and `ARCHITECTURE.md` before page work, and use what it has (storage, fades, cycles, scene paths,
  sheets, pacers, boards, the room and its sync) before writing a page's own.
- A page that does more than one job is TypeScript: modules by job in the world's `page/src`, bundled by esbuild
  (`npm run build` in `page/`) into the one `Assets/WebRoot/script.js`.
  The bundle is generated but committed, as it is what ships. The SDK ships no type definitions, so the kit's
  `sdk/bs.ts` declares the part of `BS` the kit and worlds use, from the SDK's docs, each member in its capability table;
  a missing member goes there by an issue or pull request on the kit, never a world file or a patch in `node_modules`,
  which the next kit release breaks. Play mode has the last word. Pure logic (state, prices, menus) gets `node --test`
  tests in `page/test`, which Node runs as TypeScript, and `npm run check` type-checks everything. Values a Blender tool
  decides (clip lengths) go into a module it writes in `page/src`, never into the bundle.
- `build.mjs` calls `buildPage` from `altspacevr-kit/build` (docs/page-package.md, The build script): it stamps the bundle and keeps it readable, minifying only once it outgrows `minifyAboveBytes` (the kit's `MINIFY_ABOVE_BYTES` unless the world sets its own), always with a source map beside it. Readable keeps a player log's errors legible; minified loads faster on Quest.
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
- A body carried by velocity walks on until the page's next step brings its stop, and the simulation may hold it short
  of where it reached (behind a queue, at a blocker's face). On a stop, slide it from where its last leg has carried it
  onto the simulation's spot over a fraction of a second; halted where it stands it sits inside the blocker, then jumps
  back on its next move.
- Game rules and decisions live in the page, where Node tests reach them; what moves, times or shows in the scene is a
  graph's or a component's, driven by the page's messages or state. A held object's graph carries feel only (grip,
  aim line, trigger) and tells the page, which decides what it hit.
- Keep a simulation every page runs free of the SDK and the clock: pass the time into every call and draw randomness
  from a generator seeded alike on every page, so every copy steps alike and the Node tests and a balance sim run the
  same code the world plays.
- A draw every player shares for a day (a daily puzzle, the day's route) seeds from the UTC date (the kit's
  `dailySeed`), so a device clock off by minutes disagrees only round midnight. A draw only the host makes and then shares (a raffle, dealing a deck) comes from the platform's crypto
  source without bias (`fairRandomInt`, `shuffled`): `Math.random()` is no crypto source, and a crypto word taken
  `% n` favours the low numbers.
- The app defines `BS` only after the page's modules have run, so a module that touches `BS` as it loads throws and
  stops the whole bundle. Reach `BS` inside functions, and check it by loading every module with no `BS` defined.
- Chain scene updates as `work = work.catch(() => undefined).then(update)`: after `work.then(update)` one failed
  update stops every later one. A memo of an object's last look forgets the object whose update threw, so it retries.
- Every object name the page looks up comes from one registry in the page, and a test reads the scene file and fails on
  a registered name the scene doesn't hold, so a renamed or missing object fails a test, not a lookup in the app.
- Objects the page binds by role (buttons, seats, spawns, screens, sounds) come from the kit's scene export rather than
  paths and positions typed into the page. Mark each in Unity with GameObject > AltspaceVR-Kit > Mark for the page as,
  or `AltspaceVRKit.PageExport.SceneExport.Mark(transform, kind, name)` from a generator: an EditorOnly child named
  `PageExport:<kind>[:<name>]`, which the Builder leaves out of the world, so marking ships no script
  ([Tags](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/tags.md)). Then run Tools >
  AltspaceVR-Kit > Export scene objects to the page (or `SceneExport.Export()` through MCP's `execute_code`), which
  writes `page/src/sceneExport.ts` and refuses, writing nothing, an unsaved scene or one open beside another, a marked
  object without a BS Object Id on it and every parent, one switched off at load or EditorOnly, or a path or name two
  objects share. Save the scene and rerun it after every change, in the same commit. The page binds once at boot with
  `bindSceneExport(scene, sceneExport)`, which waits for the scene and every exported object to arrive, then `byKind("button")` and
  `one("Door")`; the world's test asserts `sceneExportProblems(sceneExport, namesTheWorldReadsFromData)` is empty.
- The SDK's object table hands every lookup of a name the same object, and the SDK keeps one transform watch per
  object, so a second `WatchTransform` replaces the first. Watch through the kit's `watchTransform`, which shares the
  one watch; its style rule fails a direct call.
- A click or pointer event reaches the page only on the object that holds the collider, and only if that object has a
  BS Object Id (the SDK takes the id from that object alone, never a parent). A control whose colliders sit on
  children (map looks, model parts) puts an id on each and listens on them (`childrenOf`); a pointer range component
  alone gives no id.
- The page reaches an object only through its BS Object Id: `scene.Find("Name")` returns undefined otherwise, and names
  the page looks up are unique in the scene. The SDK's component bridge (`BS.Unity.*`, `GetComponentAsync`,
  `GetComponentsInChildrenAsync`) starts from such an object; its children without an id are reached through it
  (`Transform.Find`, the children lookups), which works in the app, while SDK Play mode returns null for them until its
  scene roots are refilled ([test-in-play-mode](../test-in-play-mode/SKILL.md)). Read what the app has of the bridge at
  boot (the kit's `readUnityBridge`) and switch effects on and off without it. A colour sent in the same tick as
  `SetActive(true)` lands frames later: wait for the colour call's promise before switching the object on.
- An object switched off in the scene at load never registers its id, and an Animator on it never initializes before
  the page. Anything the page toggles is either left switched on in the scene and switched off by the page as it boots,
  or kept active and hidden by a start-hidden clip, which leaves it registered.
- Ask for the role token until it comes: a space still loading refuses it, and a page that loads fast asks that early.
  Ask once per page load and hand that one answer to whatever needs it: a host serving its own presses never waits on
  the token (until it answers, the host counts as a non-owner, which only costs the owner a free action), or every
  press of a host without a token lands up to the lookup's minute late.
- A page-hosted game holds against casual console cheats (the host checks every request and writes forged values back)
  but not against a cheater who is the host; a world where that matters hosts on a server
  ([share-state-and-sessions](../share-state-and-sessions/SKILL.md)).
- Everything shared goes through space state: one key per feature (`music.on`, `door.<name>.open`, `chess.game`,
  `santa.startsAt`), read on load so a late joiner picks it up as it stands. Store a start time rather than a running
  state where everyone must agree on when something ends.
- Every dotted part of a key, and every member name of an object written to one, has a length limit, tighter for
  characters the app encodes, and the app refuses a key past it ([scene API](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/scene-api.md), Limits). A part
  built from a player's id or a name can pass it (an id spelled out character by character did), so build such a part
  with the kit's `keyPart`, which keeps text that fits and turns longer text into the same short hash on every page,
  and carry the original in the value. The kit's store refuses a key past the limits before the app does, with a
  console line naming the key and the part, so Play mode catches it too.
- JSON space state keeps an object as its leaves: `SpaceStateSet("board.Slot1", { piece, tier })` arrives in the
  `space-state` event as `board.Slot1.piece` and `board.Slot1.tier`, never as `board.Slot1`. A watcher on the object's own path
  hears nothing (a plain number works, which hides the bug), so keep the leaves and rebuild a watched path's object
  from every leaf under it, and clear them all on a `full` snapshot.
- Every leaf comes as its own event, and `SpaceStateSet` on a path that holds a value first deletes each old leaf, one
  event each: an upgrade passes through an empty object and a number through a missing one. Act on a path only once its
  burst has settled (a short timer reset by each change, about 80 ms), or an upgrade reads as a sale and a new build.
- Effects that mark a change (a build animation, a sound) play only for changes that arrive live, never for what the
  first read or a `full` snapshot hands a joiner (one comes again after a reconnect), or everyone joining watches every tower go up again.
- A UI Kit card's button reports through `OnChange` with `e.value === "card:action"`, not a click (pressing one in Play
  mode: [test-in-play-mode](../test-in-play-mode/SKILL.md)).
- Every page call into Unity (`SetActive`, `SetLocalPosition`) is a round trip. A look made of dozens of parts (a weapon's
  models, pips and aura) goes out as one `Promise.all`, never one awaited call per part, which takes the best part of a
  minute to show a single weapon.
- A page panel has a fixed pixel height and a UI Kit card's text wraps, so a card with one more row of words hangs below
  the panel while every width check passes. Size the panel for the most rows a card may take and have a test fail any
  card whose words wrap past that (the kit's `offerOverflow` with the theme's `offerWordRows`).
- `opacity` on a UI Kit button fades its label with it, and white letters on a faded colour don't read on a light panel.
  To mark one choice of several as picked, give it full colour and a ring (`borderWidth`, `borderColor`) and the others a
  pale tint of their colour with dark letters.
- A setting that changes how a shared game plays (a difficulty, a scale) goes into the same state value as the phase it
  applies to, written once when that phase begins, so every client and a late joiner read one value and it can't shift
  mid-round. A write that only changes the setting must not replay the phase's start effects: skip a live write whose
  phase, round and start time match the current ones.
- A setting a player keeps on their device (a volume, a colour, a comfort choice) goes through the kit's
  `savedChoices` (sliders' `rememberAs` and `comfortSettings` already do): each choice is saved with the world's
  default it was chosen against, so a default the world changes reaches every player who never chose that field, and
  a choice stands only while its default does. A field whose meaning changes while its default stays (a colour that
  now means another part of the room) gets the next settings version in `resetAt`, which drops saves of it from older
  versions and keeps the player's other choices.
- Local-only effects (hiding rooms, UI panels) happen on the local client and never touch space state. Hide rooms with
  `SetActive`, but never a page-built UI panel: switching its object back on rebuilds its tree empty. Set its root
  element's `style.display` to `"none"` instead, which also takes it out of the pointer's reach.
- A panel reads from behind its forward axis: turn its object to look away from the reader.
- A panel's words use its own pixels: for bigger words on the same face, reduce its pixels and scale its object up equally.
- Size text and buttons for the farthest reader (a menu's zone edge): scale the arm's-length legibility floor by the
  ratio of reading distances ([Meta's typography](https://developers.meta.com/horizon/design/styles_typography/)).
  Hit targets follow that rule too ([design-for-comfort-and-access](../design-for-comfort-and-access/SKILL.md)).
- A press goes to the nearest UI or Menu collider under the pointer (no other layer takes clicks), so a panel laid over a clickable prop must sit in front of the prop's own clickable collider: a box collider round a notice board reaches past its face and takes every press.
  Stop such a collider at the face, behind the panel, and check with a ray from where a player stands.
- Page panels wait for the page to load. Fixed words (rules, a sign) are painted on the model and show on arrival;
  live words use a panel over that face or scene-built text below. Paint with Pillow, taking game values from the page's
  own constants so the two agree.
- A label or nameplate that fits its text is scene-built BSText with the SDK's Y-axis Billboard and a 9-slice SpriteRenderer plaque
  using a BS/Mobile unlit cutout material ([rendering](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/rendering.md),
  [special components](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/special.md)). The page supplies
  text; on text changes alone, a graph resizes the plaque from TMP's preferred width plus padding. The graph fades the
  label by distance and hides it by state, for example while its object is ridden or in use.
- Panel styles: a two-value `padding` shorthand (`"64px 72px"`) isn't applied, so set each side. A column of text that
  overflows its panel squeezes its lines into each other: give text `flexShrink: 0` and fit the words to the space.
- A panel picture (a card's `image`, a `backgroundImage`) never comes from the world's `Resources` folder: `res:` loads
  through the app's own Resources, which a world's bundle doesn't add to, so it works in Play mode and shows blank in
  the app (`Player.log`: "No texture or sprite in any Resources folder"). Keep pictures as flat lower-case files in
  `Assets/WebRoot`, which the Builder uploads ([publish-a-world](../publish-a-world/SKILL.md)), and give the panel the
  full address, `new URL(file, location.href).href`: it loads only http and https. A `data:` URI also works but crosses
  the bridge as base64 on every set. Give a picture a transparent margin, as a downloaded texture isn't clamped. On a
  second visit to the world in the same app session the app never even requests a picture address it saw on the first,
  so every panel shows blank until a restart: add a per-visit query (`?visit=<load time>`) to each address.
- The app's log (`Player.log`, see [test-in-the-app](../test-in-the-app/SKILL.md)), carries the page's `console.log`
  lines (`[Ora JS]`) and the UI bridge's warnings: read it first when something works in Play mode and not in the app.
- A shared game anyone can join needs one client to run it, the host: it simulates, keeps the books everyone reads, and
  serves every player's actions. The host is a space-state key. A host still in the room stays; otherwise every client
  names the first uid in sort order and only that client writes it. The room's player list fills in over the first
  seconds after loading, so a client doesn't replace a recorded host until about 5 s have passed, or a newcomer takes over
  mid-game. A leaving host hands over in `user-leaving`, and the last player out resets the game there; a crash fires
  neither, so the next election and a stale game left behind must both be handled. A chosen client may never write (a
  player still on an older copy of the world, a stalled page), so any client that still sees no host present a few
  seconds after an election claims it; the last write wins and everyone follows the key. Log every host change, as it's
  the first thing to read when presses do nothing. Space state outlives the visit (see the SDK's
  multiplayer overview), so a game left behind is still there for the next arrival: the kit's alive stamp tells a
  left-behind game from a running one (a stamp older than the two-minute resume window, longer than a host's reload
  for a new version), and an arrival alone resets it.
- A page reload (`location.reload()`) reloads the whole space, not the page: the app leaves the room, reloads the
  instance and keeps the loading cage shut, so the player can't walk and lands low. So a page never reloads itself: one
  that sees a newer upload tells its player to rejoin (after the game, when the newer build can share it) and plays on.
- A host can also stay in the room and stop: a stalled page or a headset taken off keeps the player listed while their
  page stops running. Have the host send a heartbeat (its snapshot, below, or a tiny one-shot between rounds) and let the
  others take over after about 5 s without one, the next uid in order first and each after it a few seconds later in
  case it's stalled too. A page counts that silence only while it was running itself (checks far apart mean it was the
  one stalled), or a player waking from a stall takes the game from a host who was fine; a host waking from a long stall
  reads the host key before acting again. A returning host finds the role taken and follows.
- A host whose connection hangs runs its game on while the room follows a new one, and both host once it clears. The
  kit's `wireRoom` has the cut-off page follow the other within seconds, showing the room's values. What it did alone is
  lost, but its late writes outside `guardOwned` stand over the new host's, so guard every record the host keeps.
- A host election of your own numbers every host: a claim writes the claimer's uid and an epoch one higher than any
  seen, the host stamps it on every message, and pages ignore an older one, or the current one from another uid than the
  key names ([fencing tokens](https://martin.kleppmann.com/2016/02/08/how-to-do-distributed-locking.html)).
- Which player this page is comes from the kit's `localPlayer(scene)`, never `scene.localUser` read alone: the app can
  hand the local user with no uid, only its `rsess_` session id, or with the placeholder id before the join, while the
  room's list holds the whole entry. `localPlayer` finds it there by session id, uid or `isLocal`, and is undefined
  until the app names the player; the world's `HostedRoom.me()` returns `localPlayer(scene)?.uid`.
- Players' actions reach the host as one-shots carrying a tag of the page's own (one-shots reach every page in the room,
  never come back to their sender, and name the sender by session id: its uid is the user whose `id` matches `fromId`).
  The host applies its own actions directly, checks each request against what it serves now (a purchase must match an
  offer the item makes at this moment), and keeps its newest copy of anything it wrote until the write comes back, or two
  quick requests both buy the same step.
- Make every request name the state it wants ("tier 2", not "one more tier"), so a repeat is turned down as stale. Then a
  client can send again, to whoever hosts next, every press made since a little before the old host was last heard from,
  and queue presses made while no one hosts, so nothing is lost in a handover and nothing is bought twice.
- State a page writes back in batches from a running simulation (wear on a barricade, shared every half second) carries
  what it was measured against (the barricade's build, which a repair changes) and is dropped once the stored state has
  moved on. Otherwise a write queued just before a player's action lands after it and undoes it, while the action's
  side effects (a cooldown, the gold spent) stand.
- A simulation every player watches (a wave of enemies) runs on every page, but only the host's copy decides: it sends
  its whole state (position, pace, health, effects, what died, the score) as one packed one-shot about twice a second,
  and each other copy brings itself into line with it. Don't share it as a stream of separate events (deaths, pace
  changes) in space state: each kind ends up with its own ordering race and a joiner has to replay them all. Reconcile
  gently: shift the whole copy's clock when it drifts past a few tenths of a second, close a small gap in position by
  walking faster or slower for a second, snap only a large one, and leave stops (an enemy held at an obstacle) to the
  copy's own rules while it's still short of where the host has it, or it jumps. Keep the ids of what died, so a joiner
  never spawns them, and give a page that takes over hosting nothing to rebuild: its copy already holds the state. Test
  it in Node by running two copies side by side, one with its clock seconds off, and asserting nothing jumps.
  Correcting rather than interpolating between snapshots is what a low send rate needs: interpolation holds each copy
  several snapshot intervals behind the host ([snapshot interpolation](https://gafferongames.com/post/snapshot_interpolation)), well over a second at two a second,
  where a copy running the same simulation is only as far off as its last correction.
- The app drops any one-shot over its size limit ([scene events](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/scene-events.md)) without an error, so an oversized snapshot just leaves every other copy
  unfollowed. Send only what another copy can't work out itself (entries for what's still standing, not every one made
  this round; ids from a counter that travels with it), split a snapshot still too big into parts that each carry some
  units, and merge parts by id rather than replacing lists. A test runs the biggest wave at the largest crowd and
  asserts every message fits and a copy fed only those messages ends up matching the host.
- A menu for something that fills its spot (a tower on a pad, a trap on a road) orbits the spot's centre and faces every
  player, so it reads and takes presses from any side (the kit's `spotMenu`): a page-made pivot at the centre carries
  the SDK's Billboard, Y axis only with a little smoothing (a panel read up close then doesn't jitter with each step the
  reader takes; a health bar's billboard is set differently, as [build-game-props-and-effects](../build-game-props-and-effects/SKILL.md) says), and the panel hangs off it toward the
  viewer at the scene spot's distance and height. The billboard follows the camera's position, never its rotation, so
  pointing at the menu doesn't move it, and the app runs it per viewer with nothing from the page. Every such menu
  orbits unless the user names an exception (`orbit: false` stands it at the scene's pose). Never place by the head: the
  scene's `pose-update` comes only while the player moves (the desktop client sends it only on a teleport). The zone
  that opens it is round about the spot, the same reach from every side like a pole, not a box, which leaves corners and
  flat sides that open the menu from some directions and not others: a convex cylinder mesh collider as the trigger, one
  unit mesh stretched per spot. Size it a reading distance past the ring the menu swings on (about 2 m for a menu nearly
  3 m wide). A spot that sits in a path people walk (a trap on a road) gets its zone round a marker beside the path (its
  sign), and its menu hangs just past the marker from the player (the kit's `beyond`), so walking up to the marker never
  puts the panel in their face. Keep about a metre between neighbouring zones, including those across a slope or a road;
  let a zone trim its radius to keep that gap rather than trusting the layout. Track every zone the player is in, newest
  last, falling back to the newest still occupied on leaving one. The desktop client's laser presses a page panel only
  from within about 3 m.
- For page-controlled animation, put a `BSObjectId` on the object with the enabled `Animator` and its controller.
  Find it with `await scene.Find(name)`, then get the handle with `await object.GetComponentAsync(BS.Unity.Animator)`.
  This is the asynchronous Unity component bridge, not `GetComponent(BS.CT...)`. Await its calls: `SetBool(name, value)`
  and `SetTrigger(name)` drive controller transitions; `Play(stateName, layer, normalizedTime)`, `CrossFade` and `SetSpeed`
  control states and playback directly. State names refer to controller states, not arbitrary imported clip names.
  One model holds all states. Check the kit's capability report: handles can be null, and calls need an enabled,
  initialized Animator, its controller and the right parameter name and type; keep the model active so it initializes
  before the page (objects switched off at load, above).
- The page sends changes in intent, such as whether a zone is occupied, rather than timing clip swaps; how the
  controller carries a change (durations, exits, reversals) is in
  [build-game-props-and-effects](../build-game-props-and-effects/SKILL.md), State changes.
- An ambient animation everyone should see at the same moment (a pet waking) needs no shared state: a Sync Loop in the
  scene restarts it every cycle on the shared clock (Shared time, below). Use
  `AlwaysAnimate` when its clock and animated properties must advance unseen; `CullCompletely` pauses evaluation off
  screen. A Legacy loop can instead restart with `SetActive` off and on at cycle boundaries, with Animation culling
  Always Animate. Toggling restarts a sound on the same object too, so keep continuous sound on a separate object.
- A player's body, head, hands and feet all fire trigger zones; the event's
  `detail.tag` says which. A zone that means "standing here" ignores the hand tags, as the kit's presence does, so
  reaching in doesn't count.
- A trigger zone for the local player: a box trigger with BS Object Id and BS Collider Events, on a user layer ([layers](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/layers.md)).
  Torso, head and each foot collider enter and leave on their own, so count contacts and treat the player as inside
  while any is. A player already standing in the zone entered before the page listened: switch the zone off and on to
  have them reported again. Every event names its player (`detail.user`), so check `isLocal` for a zone that reacts to
  the local player only, and count per player for one that reacts to anyone, clearing a departing player's contacts on
  `user-left`.
- The page can make its own colliders: `new BS.GameObject`, `SetLayer`, a `BoxCollider` (with `isTrigger` for a zone,
  solid on the UI layer for a clickable) and `ColliderEvents`. A page-made zone fires for the same parts as a
  scene-built one in the same place, within a few milliseconds of it, and a page-made clickable keeps the scene's
  pointer range, so a zone or a button needs no generator and no scene change. A page-made grab handle takes a
  distance pull, but a hand closing on it binds no joint while its body lacks a BS World Object, so anything carried in
  the hand stays scene-built until that is proven in the app. Renderers never come from the page, as anything drawn is built into the scene.
  The kit's `ARCHITECTURE.md` keeps the measured table of what a page can own.
- A scripted scare (a creature running a route) is an object holding Legacy clips that play automatically, its sound on
  play-on-awake and any lights it animates. The page switches it off on load and on when the player walks into its
  trigger, which replays everything from the start, then off again after its length (switched on in the scene, as
  objects switched off at load says above). Every part ends out of sight (the
  creature inside a duct, a light at zero), so a missed switch-off leaves nothing on show, and the route lives with the
  geometry it runs over (written by the generator), so moving that geometry moves the route. Make it impossible to miss:
  big enough to read from the trigger, under a light, with a sound that moves with it and a light that reacts.
- A scare's stinger: [make-sounds](../make-sounds/SKILL.md), Placing sounds.
- **Shared time:** the SDK's shared clock (the multiplayer overview's Shared time) is corrected to the server, but only
  scene components and graphs read it: a page has no shared clock, and its `Date.now()` can be seconds or minutes off
  another player's. So:
  - A loop every player sees in step (an ambient cycle, a flicker, a train) runs in the scene on **Sync Loop** or
    **Spline Clock Rider**, with nothing sent, never on a phase the page works out from `Date.now()`.
  - A one-off event (a door that shuts itself, a ride, a scare, a show) is a `SharedEventRecord` from
    `altspacevr-kit/math`: its start on the sender's clock with who sent it and when (`newSharedEvent`), written
    through `stampEachSend` so a retried write is restamped as it goes. Every page reads it with
    `onMyClock(record, arrival, me, Date.now())`, which moves a live arrival onto its own clock by the time since it
    was sent and takes its own echo and the snapshot read on joining as they stand.
    `runSharedEvent(timeline, { schedule, lateJoin, onCue })` in `altspacevr-kit/features` then plays it; a repeating
    event (`{ everySeconds, epoch }`) counts its runs from one stamped epoch, with nothing more stored.
  - The world chooses what a page arriving mid-event does (`lateJoin`): `"catch-up"` joins it in step (a ride, a
    door), `"wait-for-next"` sits it out until the next run (a scare, a round), `"from-start"` plays it from the top on
    its own, out of step (an intro). A finished one-off plays for nobody; a start a moment late plays in step for all.
  - Whoever timed an event keeps timing it while present and able to host (`timesSharedEvent(game, builds, record)` in
    `altspacevr-kit/net`, falling to the room's host when they leave or are left watch-only), so a player arriving
    never re-times one under way.
  - A request from another player is timed from when this page heard it, never from a time inside it.
  - *Needs an app test:* a graph reading `BS.SyncedClock.NowSeconds` and sending it with Send Page Message gives the
    page the shared clock; once a world proves it in the app, it takes over from the send stamps above.
  - The snapshot read on joining is on its sender's clock, so a joiner can be that skew off until the next live write;
    a host that sends joiners a snapshot one-shot closes it by passing the record through `onMyClock` as it sends.
  - The kit's optional report (`deviceClockReport`, checks/style-rules) names lines that share or schedule a device
    time.
- A scare is shared and rests between runs: whoever walks into its trigger asks for it, and its timer stores the start in space state, every
  player's copy plays it, and nobody can set it off again until a cooldown has passed. Several people each get to meet
  it over a visit, but never back to back, and a player loading in mid-cooldown reads the same time and waits it out.
- Every scare is one row in the page's scripted-event table (its object, triggers, length, cooldown, deck and state
  path, its start a shared event as in Shared time, above), each with its own state path, so scares never block each other. A room with more than one way in gets a trigger
  inside each, all setting off the same event. A player standing on another deck skips the scare, since its sounds and
  lights carry through the floor.
- A creature that changes mid-scare (runs, stops to burst, runs on) plays one clip composed from its stretches, sampled,
  with a stretch able to hold a bone still (popped sacs stay gone). Something left behind (a splat of goo) fades over the
  scare's length, which runs past the creatures until the mark has gone and stays short of the cooldown.
- An animated material colour is keyed whole: keying only its alpha reads the other channels as zero, so the colour turns
  black. A delayed sound sits on a child a cue clip switches on at its moment (play-on-awake starts it then).
- Damage a scare leaves behind (a door dented by each blow) is a blend shape per blow on the damaged mesh, keyed in the
  scare's own clip: it lands exactly on its hit, costs one mesh rather than a copy per stage, and the scare's replay from
  its start puts every shape back to zero. Take the hit times from the sound itself (onsets: a jump of tens of dB within
  a few tens of ms) and scale each dent by its hit's level; times set by ear drift onto swells and miss quiet hits. A face
  lit only by probes shows no relief, so give it a realtime light that flares with the hits.
- A character move with its own sound (finger taps, a groan with a stretch) takes its contact times from that sound's
  envelope into one data file that both the clip builder and the page's sound delay read, and the rig build fails when a
  contact in the clip lands more than a frame off its sound. Swapping the take means remeasuring, never retiming by eye.
  Size the move for the room, not the hand: a 1 cm tap or a 10-degree lean doesn't read at shop distance, about 20
  degrees of finger swing and a 20-degree lean do.
- Judge a scare in Play mode, capturing frames at set times from where the player stands at its trigger: sampling clips
  in the editor misreported skinned bone scale, while Play mode shows what players see.
- An owner's control (a reset) is a `BS.WorldOption` button on the radial menu, shown by the page only to the player
  its tool is for: `isSpaceAdmin` also holds for a private instance's creator, so an owner-only tool reads the room
  instead ([share-state-and-sessions](../share-state-and-sessions/SKILL.md), Owner-only and room-admin tools). Showing
  only decides what a page shows: the host carries out a press only from a player whose World Roles token verifies. A
  flag read from `scene.localUser` can arrive after the join, and a repeat `user-joined` updates the user in place
  without firing the event, so check it on an interval. A reset writes each feature's resting value through the
  state its watchers already follow, so every watcher must also handle a value that ends something running (a scare
  stops). In Play mode the player is no admin: set the local `UserData.isSpaceAdmin` and re-announce it with
  `link.OnUserJoined`, then press with `BSWorldOption.Press()`. A role-token check gets no token in SDK Play mode at
  all; test it with a throwaway build that takes the missing token as the owner's, never committed.
- Place anything that holds attackers (a barricade, a gate) by where they crowd, not by its own middle: measure from
  every spot meant to cover it to the face the attackers stop at, against the shortest reach that should cover it, and
  set it where those distances match. Midway between two defenders' road points left the face a metre out of reach of one.
- Two copies of a simulation stepping a moment apart agree on where a walker is, but not always on which of several
  bodies reaching a queue together takes which place; the host's next snapshot settles it. Bound a sync test's
  correction to a step's walk for walkers and one queue place more for held bodies, and draw the correction as a slide.
- A reset races every phase change already in flight: a wave's end that pays, closes the shop and then writes the next
  phase lands its write on top of the fresh game. Count resets in the run, have each phase change read the count as it
  starts and give up after any await that a reset has passed, and stop the running simulation at the press.
- `GetComponent(BS.CT.Rigidbody)` needs a `BSRigidbody` on the object; `BS.CT.Light` needs `BSLight`. Property setters always
  send their value, so set only what changed.
- Every user-visible warning names the object and the likely cause ("no X object in the scene; check it has a BS Object Id").

## Words in the player's language

Read [words.md](words.md) for language catalogs, plural forms, large-number formatting and fitting translated text.

## Controls on the player, past the radial menu

- The radial menu holds two world buttons (`BS.WorldOption`, slots 1 and 2), and one a page script makes shows the
  default world icon; only one placed in the scene in Unity takes a custom icon, in its Icon field
  ([World Option](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/special.md)): a transparent PNG, a light glyph for the radial's dark circle, its press
  sent to the page's code by a graph's **On World Option** into **Send Page Message**, for the presser only. For more, attach a launcher:
  FireRat's Fire-V-Player puts a grid button on the left wrist that unfolds its volume, skip and play buttons (its `HAND_PLACES` in https://vidya.firer.at/core.js shows the placements and offsets; many worlds use it).
- Attach with the `AttachedObject` component: `avatarAttachmentPoint` a hand bone or `HEAD`, the offsets, then
  `Attach("me")`: an attachment always goes on the local player, and `scene.localUser.uid` can be missing.
  `LegacyAttachObject` still works (SDK `Docs/reference/legacy-apis.md`), but the component is the documented path.
  With `autoSync` off only the local player sees it, so each player builds their own and owner-only buttons exist on
  the owner's page alone.
- Once an object is attached to a player, the page can no longer change it: the app answers `DENIED: target does not
  belong to this world`. A small graph on the object applies its look and state, and the page only sends it the data
  (graphs for the scene, the page decides). An attachment switched off and on, or reset, comes back in its default
  look, so the page keeps the wanted state and sends it again every few seconds; never assume a send stuck.
- A wrist in VR; a desktop player can't turn a wrist to look at it, so pin it to a corner of the view on the head
  (Fire-V-Player's corner sits at about 0.6, -0.35, 0.5 at 0.075 scale). Offer Off and remember the choice per
  player (`savedChoices`, above), as the launcher ignores the Customize setting that hides world buttons.
- It can carry any number of actions: a shop reached from anywhere (weapon upgrades), game controls, media, the
  owner's tools. Every press is still a request the host checks as it would a board's. Keep one registry of actions
  that every front-end (boards, spot menus, radial, wrist) reads, with a rule per action for where it may be used
  (near its spot, between waves, anywhere): a remote build can take away the reason to walk the field.

## What the world's page can reach

- The world page is a full Chromium page (SDK `Docs/browser/overview.md`): `fetch`, WebSockets, any library or WASM,
  a backend of your own. It never holds a secret; anything with a key goes through a server, which can trust the
  owner through a role token.
- Its pixels show on any material whose texture is `asset_browser_world` (1024x768, resized only from Visual
  Scripting): a canvas map or stat screen drawn from state the page already has costs one texture. `BS.Browser`
  puts any URL on a clickable panel with its sound and messages both ways; each is a whole browser, so a few at most.
- Every screen of a world can be one HTML page on that texture (the kit's `pageScreens`): the page is
  a fixed-size sheet (2048 x 1536 in that reference, set from Visual Scripting), each screen is a `div` at its own rectangle of the
  sheet, and each screen in the scene is a quad whose UVs show that rectangle, often inset in a modelled frame (sign,
  bulbs, bezel in geometry; only the flat panel is the page). One layout table, read by the scene build and the page,
  names each screen's rectangle and its quad, so the two never drift. HTML and CSS draw it, so tabs, cards and text
  fitting cost nothing new; the cost is one texture's pixels shared by every screen, and a repaint of any screen
  repaints the sheet. Each player's page paints its own sheet, so a screen can differ per viewer for free (their tab,
  their achievements, their rank) beside what room state shares (who plays where), and a tab switch never leaves the
  page: no round trip, no panel rebuilt.
  - The page sends a named scene message once its sheet exists. An OnJsReturnValue graph sets the browser size
    from the shared layout; a Start graph loses to the SDK's size reset while loading the space.
  - Pin the viewport to the sheet width/height and `1 / devicePixelRatio`. Turn back retained web-view zoom with a
    transform on `body`, using `visualViewport.width`, `height`, `pageLeft` and `pageTop`, never its `scale` or a
    transform on `html`. Recheck on resize, visual viewport resize/scroll and once per second. Every press maps
    sheet pixels through the current body transform to client coordinates before `elementFromPoint`.
  - Draw each screen at its design dimensions and scale it with CSS into its sheet region. One layout scale adjusts
    texture allocation; the scene uses those same effective dimensions and UV regions. Keep bounds/overlap tests.
  - Aiming at a screen (a crosshair, a drawing cursor) follows the laser's `pointer-move` on the quad, which shakes with
    the hand; the kit's `wireScreenAim` maps it to sheet pixels and smooths it, hard while it creeps and lightly while it
    sweeps, so a resting aim holds still without lagging a fast one. A press still comes from `click`, as players on
    older apps get no pointer events
    ([GameObject API](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/gameobject-api.md), Events).
  - Share a refresh pacer: a 250 ms beat, a refresh requested after 100 ms, at most three changed screens per frame,
    all changed screens immediately on a press. State keys skip unchanged screens; changed fields update in place.
    Canvas `measureText` widths in the actual font are cached; shrink to the minimum then ellipsise, without layout
    reads. Titles, prices and button labels use that fitter. Every text-bearing part has an opaque background.
  - No text under 18 design px (the kit's `PAGE_TEXT_FLOOR`; its fitter never goes lower): at a 0.8 region scale that
    is about 14 texels, the least a headset reads from a board at arm's length. A 0.8 m board designed at 960 x 480
    and drawn at 768 x 384 is about one texel per display pixel at 1.2 m on Quest 3. A browser sweep over every
    content state checks that each text element, card and panel holds its content (a card clips what overflows it).
  - A screen's frame stays off any material that moves vertices (a seasonal snow shader lifting upward faces): the
    screen sits millimetres in front of its backing, and a lift that varies by position pushes part of the backing
    through the screen as a hard-edged triangle that the head-on screen check does not see.
  - A board's reader needs reachable ground and a clear view: find a spot 1.0-1.4 m in front of the face along its
    facing, on walkable ground connected to a road or walkway and outside solid collider footprints, including
    fully upgraded traps, pads and placed buildings. From 1.6 m eyes, rays to the centre and all four corners must cross
    no collider or visible mesh, including collider-free dressing and the frame itself. Trap boards stand inside
    their road's fenced corridor or at a gap; frames stay off roads, walkways and firing lines. Use the same check
    for placement and verification on every map; a failure names the board, map, blocker and a fix to try.
  - After any hook-up that builds screens, run the world's Play-mode screen check: it draws each screen head-on and
    compares it with the sheet region its UVs name, catching a stale mesh or a wrong region that every number misses.
  - A shader looked up by name (a [BS Material](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/rendering.md#material)'s
    shader name, or `Shader.Find` at run time) resolves only the SDK's built-in shaders, so a world's own shader named
    there falls back in the app. Use the SDK's shipped unlit shader reading `_MainTex` by name, or a world's own unlit
    shader on a normal material referencing the shader asset, so it ships in the bundle. The crop lives in the mesh's UVs, as [PageScreens.cs](../../unity/Editor/PageScreens.cs) builds it from the layout. Run `BSMaterialShaderCheck.Report()`. A frame never shares the screen material: the app replaces its texture with the page, turning a shared frame page-coloured.
  - `index.html` needs `<html world-asset hide-space-info>`: keep `world-asset`, bare or an absolute HTTPS URL, so the built scene loads; without it players can fall. `hide-space-info` hides the SDK's "Loading..." details. The kit's checks and build guard enforce it; see [page attributes](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/publishing.md#page-attributes) and [publish-a-world](../publish-a-world/SKILL.md).
  - SDK Play mode keeps the space browser's page between Play runs; a rebuilt `script.js` loads only on the run after
    (its log shows a new page id), so check a screen change after a Play restart.
  - Clicks: each screen's quad has a collider and the page keeps its world corners (bottom-left, bottom-right,
    top-left). A click's world point projects onto the two edges for how far across and up, scales into the screen's
    rectangle as a page pixel, then through the sheet turn-back to client coordinates; `document.elementFromPoint`
    finds the element there; its nearest ancestor with a `data-act` attribute names the action. Any element is a
    button by carrying `data-act`, with no collider of its own.
  - A world-wide leaderboard there lives on the creator's own server: the host posts each finished game, every page
    fetches the board about once a minute and adds the room's unconfirmed games itself, so scores outlast the room and
    rank everyone who ever played. The board's name follows the address the page loaded from, so the test world never
    writes to the live one's board. Per-viewer extras (achievements, a chosen skin) stay in local storage.
  - Live scores there need no server and almost no room state: the player's page sends its inputs and every other page
    replays the same game from the same seed, with room state holding only who plays where. The kit's deterministic
    sessions and stations do this ([build-a-board-game](../build-a-board-game/SKILL.md), Arcade machines).
- A link to a web page outside the world (a support page, the world's own altvr.app page) is a scene object, not a
  page panel, so it shows as the world loads: a picture on an unlit cut-out quad over a collider on the UI layer,
  with a graph of On Click into Menu Browser Open URL (`BSScene.OpenPage`). The app shows the player a dialog first
  and drops asks made while loading, while another dialog is open, or after three refusals, so only a press asks.
  A page panel beside it gets a largest size that stops short of it, and the panel's fit check runs at that size.
  SDK Play mode refuses the call (`A world called !op!`), so the page itself opens only in the app. A platform group,
  world or event opens in the app's own panel (join, bookmark or follow in one press): `scene.OpenGroup`, `OpenWorld` or
  `OpenEvent` or their graph nodes, from that press, ids from the altvr.app address, after checking the call exists ([showing a group, world or event](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/scene-api.md)).
- A panel in a desktop browser can steer the game only through a carrier into the room: a local bridge (the owner's
  page connects out to a socket on the owner's PC; the owner check comes for free, but whether the app's browser lets
  a world page reach 127.0.0.1 is unverified) or a cloud relay (the host page connects to a server; commands carry a
  signature the page checks with a public key, since the host is any player's client). The app's own MCP endpoint
  only plays as a person and can't run a world's script.
- Self-hosting a world's files (altvr.app "Host it yourself") could let page fixes ship by a push; try it on a scratch world first, as it is untested here.

- A graph tells the page with Send Page Message, cheap enough for every frame, rather than Inject BullSchript, and never
  builds code from text another player sent; the page calls graphs only after `unity-loaded`
  ([JavaScript and Graphs](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/visual-scripting/javascript.md)).
  A notice for the local player is the app's toast, `scene.ShowToast` where the app has it (the kit's `watchJoins`).
- A page that changes a material per player sends a graph message (`scene.SendToVisualScripting`), since JavaScript
  reaches only a material's main colour. The data arrives as JSON text, and the app's graph checker refuses
  `JsonUtility` and `CultureInfo`, so such a graph never runs in the app: send a colour as `"#rrggbb"`, strip the
  quotes with `String.Replace` and parse with the SDK's Color: TryParseHtmlString node; parse a number with String To
  Float Invariant Culture (a decimal comma on a Swedish-locale machine breaks `float.Parse`). A script machine brings
  its own Variables component and its graph reads the first one on the object: write object variables into that one,
  never a second, and test that the holder has exactly one.

## Following panels, controls and buffered zones

- For a panel summoned level in front of the player that then follows, pins or dismisses, use `wireFollowingPanel`
  (features). Read [following-panel.md](following-panel.md) for its native graph and permission/input wiring.
- For accessible page-board controls use `pageSlider` and `pageTransport` (ui): labelled native range inputs and
  buttons, keyboard controls, disabled states, and matching `press(action, across)` / `press(action)` routes from
  `wireScreenClicks`. Slider limits, steps and value text, transport labels and handlers are world inputs.
  Include the normal page-board style, test the largest labels, and dispose the controls when their screen is removed.
- `zoneReports(names)` (sdk) retains each configured zone's latest inside/outside report until `listen(name, handler)`
  attaches, then replays it immediately. Each listener gets its own unsubscribe; dispose clears listeners and state.
  `installZoneReports(window, callbackName, names)` installs the same adapter for a graph callback and restores the
  previous descriptor on dispose, without overwriting a later replacement. Install it at page bootstrap before binding
  features. It buffers from installation onward, not before JavaScript exists: have the graph retain its contact count
  from scene load, then report a full inside state when the page sends ready. Use the existing local-contact rule above.
  Prefer Send Page Message into `reports.report`; legacy fixed callback names are configurable. Unknown names and
  malformed values are ignored, and duplicate reports do not fire twice
  ([graph messages](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/visual-scripting/javascript.md)).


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
