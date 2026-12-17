# AltspaceVR-Kit: rules for every world

Synced into each world by `npx --no altspacevr-kit-skills` (in `page/`) with the kit's skills, so a world's rules follow its kit pin.
A world's own `AGENTS.md` adds what only that world needs.

## Start in the world root

Agents read skills, rules and hooks from the folder a session starts in, when it starts. Work on this world only in a
session started at its root (the folder holding `page/`, `Assets/` and `.agents/`): `cd <world> && claude` for Claude
Code, `cd <world> && codex` for Codex. A session started in a parent folder or a subfolder of the world, or one that
ran `npx --no altspacevr-kit-skills` for the first time partway through, runs without some of them: tell the creator
so, name the world root, and ask them to start a fresh session there before building anything.

Show the creator the kit's status line at the start of your first reply: the hooks give it at the start of each
session; without them (another agent, or hooks off) run `npx --no altspacevr-kit-skills status` in `page/` and show its
output. It names the kit version, the skills' version, the hook wiring and the working folder, or what is missing with
its fix.

## Skills

The kit's skills sit in `.agents/skills/<name>/SKILL.md` (and a copy in `.claude/skills/`). Each starts with a one-line
description of when to read it, and the Skill index at the end of this file lists them all by topic, with each
skill's file. <!-- core-rule -->Before any task, open every skill whose line in the index matches it, by reading its
file. Use the kit's build, features, checks and skills by default. Tell the creator which kit solution you are using
and how it works, then use it. Where it falls short, build on it or around it in the world, and offer to open a GitHub
issue on the kit naming the missing capability and generic use case, with no personal or world-specific details.
Bypass a fitting kit solution only when the creator explicitly asks.<!-- /core-rule --> No agent's skill loader is needed. They are synced from the pinned kit and git-ignored;
this world's own skills sit beside them and are tracked.

Graphs for the scene, the page for content: graph first for motion, physics, timing and visuals; the page for content,
menus, servers and game rules. Visual Scripting graphs and SDK components ship in the world file, start with the scene
and run every frame on each player's own machine; the page loads after the scene (players can wait up to a minute for
a page's screens) and reaches it through an asynchronous bridge. So what the scene does by itself, and what players see
or feel on arrival or every frame (moving, sliding, animating in step, fading), is a graph or a component. The page
carries what changes after upload or needs code: server data, menus and boards, a player's choices, game rules, and who
may do what (a VIP area, a grant, members). The usual split is the page deciding and writing the state and a graph
playing it: a members' door opens because the page wrote it open for a member, and the door's graph animates it. Where
the SDK does something out of the box, use it, as the kit offers no page version of it. A native route a skill marks
*needs an app test* has no world proving it yet: try it once in the app before relying on it.

Before writing any page feature (anything players see, press, share or are timed by), look for the kit's feature for
it in the list below, the index's Asked for table or the skill itself. When one fits, tell the creator there's a
solution in the kit: name the feature and its skill, say in a sentence or two what it does and how it is wired, and
what it already handles that a version written by hand would miss (a room not yet known, a host that changes, a clock
another player doesn't share). Follow the core rule above. When none fits, say so and why.

Kit features by what creators ask (each line: an ask it answers, the features, their entry, the skill that explains
them):

<!-- kit-features -->
- let players choose snap or smooth turning: `comfortSettings` (`altspacevr-kit/features`), [design-for-comfort-and-access](../skills/design-for-comfort-and-access/SKILL.md)
- switch between day and night: `wireEnvironment` (`altspacevr-kit/features`), [switch-the-world-look](../skills/switch-the-world-look/SKILL.md)
- a music player with a shuffled playlist and crossfades: `musicPlayer` (`altspacevr-kit/features`), [make-sounds](../skills/make-sounds/SKILL.md)
- mute named sound groups for everyone: `wireSoundGroups` (`altspacevr-kit/features`), [make-sounds](../skills/make-sounds/SKILL.md)
- sound cues with minimum gaps and cooldowns: `cueScheduler` (`altspacevr-kit/features`), [make-sounds](../skills/make-sounds/SKILL.md)
- sound variation with a shuffle bag: `shuffleBag` (`altspacevr-kit/math`), [make-sounds](../skills/make-sounds/SKILL.md)
- ambience placed around areas or objects: `wireAmbience` (`altspacevr-kit/features`), [make-sounds](../skills/make-sounds/SKILL.md)
- place ambience emitters along a path: `pointsAlongPath` (`altspacevr-kit/math`), [make-sounds](../skills/make-sounds/SKILL.md)
- a chess table: `wireTables`, `serverDeals` (`altspacevr-kit/features`), [build-a-board-game](../skills/build-a-board-game/SKILL.md)
- arcade machines players claim and play: `wireStations` (`altspacevr-kit/features`), [build-a-board-game](../skills/build-a-board-game/SKILL.md)
- a drop and merge arcade game: `dropAndMergeGame` (`altspacevr-kit/features`), [build-a-board-game](../skills/build-a-board-game/SKILL.md)
- players click on an arcade machine's screen: `wireScreenClicks` (`altspacevr-kit/features`), [build-a-board-game](../skills/build-a-board-game/SKILL.md)
- a match everyone watches that the score server replays: `wireSessions` (`altspacevr-kit/net`), [build-a-board-game](../skills/build-a-board-game/SKILL.md)
- a sky show everyone watches at the same moment: `runShow` (`altspacevr-kit/features`), [make-doors-and-lifts](../skills/make-doors-and-lifts/SKILL.md)
- a horse players can ride: `wireMounts`, `wireSteeringWheels` (`altspacevr-kit/features`), [make-grabbables-and-seats](../skills/make-grabbables-and-seats/SKILL.md)
- custom buttons to steer a cart: `rebindControls` (`altspacevr-kit/features`), [make-grabbables-and-seats](../skills/make-grabbables-and-seats/SKILL.md)
- grabbables assigned to one player with release and respawn: `wireAssignedGrabbable` (`altspacevr-kit/features`), [make-grabbables-and-seats](../skills/make-grabbables-and-seats/SKILL.md)
- fade to black when players teleport: `travelVeil` (`altspacevr-kit/features`), [make-scene-transitions](../skills/make-scene-transitions/SKILL.md)
- a portal to another area: `wireAreaTravel` (`altspacevr-kit/features`), [make-scene-transitions](../skills/make-scene-transitions/SKILL.md)
- show a menu only to the owner: `wireVisibility` (`altspacevr-kit/features`), [share-state-and-sessions](../skills/share-state-and-sessions/SKILL.md)
- save progress: `scoreServer` (`altspacevr-kit/features`), [share-state-and-sessions](../skills/share-state-and-sessions/SKILL.md)
- a VIP area only supporters can enter: `wireAccess` (`altspacevr-kit/features`), [share-state-and-sessions](../skills/share-state-and-sessions/SKILL.md)
- coins players stake and win: `creditLedger` (`altspacevr-kit/features`), [share-state-and-sessions](../skills/share-state-and-sessions/SKILL.md)
- give players XP: `wireXpRewards` (`altspacevr-kit/features`), [share-state-and-sessions](../skills/share-state-and-sessions/SKILL.md)
- players can overwrite keys only the host should write: `guardOwned` (`altspacevr-kit/net`), [share-state-and-sessions](../skills/share-state-and-sessions/SKILL.md)
- a player presses a button and the host decides: `wireRequests` (`altspacevr-kit/net`), [share-state-and-sessions](../skills/share-state-and-sessions/SKILL.md)
- who runs the game when the host leaves: `wireRoom` (`altspacevr-kit/net`), [share-state-and-sessions](../skills/share-state-and-sessions/SKILL.md)
- cancellable multiplayer session readiness: `waitForLocalSession`, `sessionPresent` (`altspacevr-kit/sdk`), [share-state-and-sessions](../skills/share-state-and-sessions/SKILL.md)
- a timed event everyone sees: `runSharedEvent` (`altspacevr-kit/features`), [write-the-page-script](../skills/write-the-page-script/SKILL.md)
- a countdown that starts at the same time for everyone: `timesSharedEvent` (`altspacevr-kit/net`), [write-the-page-script](../skills/write-the-page-script/SKILL.md)
- show huge numbers like 12.5M or a billion: `formatBigNumber` (`altspacevr-kit/math`), [write-the-page-script](../skills/write-the-page-script/SKILL.md)
- say hello when someone joins: `watchJoins` (`altspacevr-kit/features`), [write-the-page-script](../skills/write-the-page-script/SKILL.md)
- a menu with buttons: `menu` (`altspacevr-kit/ui`), [write-the-page-script](../skills/write-the-page-script/SKILL.md)
- a button that does something when pressed: `button` (`altspacevr-kit/ui`), [write-the-page-script](../skills/write-the-page-script/SKILL.md)
- a settings panel with a slider: `slider` (`altspacevr-kit/ui`), [write-the-page-script](../skills/write-the-page-script/SKILL.md)
- an on and off switch in a panel: `toggle` (`altspacevr-kit/ui`), [write-the-page-script](../skills/write-the-page-script/SKILL.md)
- a panel that floats beside the player: `floatingPanel` (`altspacevr-kit/ui`), [write-the-page-script](../skills/write-the-page-script/SKILL.md)
- a menu that turns to face players around a spot: `spotMenu` (`altspacevr-kit/ui`), [write-the-page-script](../skills/write-the-page-script/SKILL.md)
- buttons in the radial menu: `radialMenu` (`altspacevr-kit/ui`), [write-the-page-script](../skills/write-the-page-script/SKILL.md)
- a scoreboard that shows live numbers: `readout` (`altspacevr-kit/ui`), [write-the-page-script](../skills/write-the-page-script/SKILL.md)
- a heading on a card that counts something: `title` (`altspacevr-kit/ui`), [write-the-page-script](../skills/write-the-page-script/SKILL.md)
- a card of choices that opens and closes: `card` (`altspacevr-kit/ui`), [write-the-page-script](../skills/write-the-page-script/SKILL.md)
- a shop with items to buy: `offerCard` (`altspacevr-kit/ui`), [write-the-page-script](../skills/write-the-page-script/SKILL.md)
- show what the player is holding: `heldItemPanel` (`altspacevr-kit/ui`), [write-the-page-script](../skills/write-the-page-script/SKILL.md)
- an info board with text that fits: `board` (`altspacevr-kit/ui`), [write-the-page-script](../skills/write-the-page-script/SKILL.md)
- long player names overflow the board: `fitBoard` (`altspacevr-kit/ui`), [write-the-page-script](../skills/write-the-page-script/SKILL.md)
- the words run into the board's painted frame: `boardCanvas` (`altspacevr-kit/ui`), [write-the-page-script](../skills/write-the-page-script/SKILL.md)
- a web page board with rows of cards: `pageCardRow`, `pageSlider`, `pageTransport` (`altspacevr-kit/ui`), [write-the-page-script](../skills/write-the-page-script/SKILL.md)
- menus in my world's own colours: `themeWith` (`altspacevr-kit/ui`), [write-the-page-script](../skills/write-the-page-script/SKILL.md)
- text in the player's language: `pageWords` (`altspacevr-kit/ui`), [write-the-page-script](../skills/write-the-page-script/SKILL.md)
- the game resets when the room was empty: `wireAliveStamp` (`altspacevr-kit/net`), [write-the-page-script](../skills/write-the-page-script/SKILL.md)
- players on different versions of the page in one room: `wireBuilds` (`altspacevr-kit/net`), [write-the-page-script](../skills/write-the-page-script/SKILL.md)
- pack shared state into a small record: `packRecord` (`altspacevr-kit/net`), [write-the-page-script](../skills/write-the-page-script/SKILL.md)
- late joiners see the game as it is now: `wireSnapshots` (`altspacevr-kit/net`), [write-the-page-script](../skills/write-the-page-script/SKILL.md)
- summon a panel in front that follows you and can be pinned: `wireFollowingPanel` (`altspacevr-kit/features`), [write-the-page-script](../skills/write-the-page-script/SKILL.md)
- buffer trigger-zone reports until the page listens: `zoneReports` (`altspacevr-kit/sdk`), [write-the-page-script](../skills/write-the-page-script/SKILL.md)
- a board showing what's new in this version: `versionBoard`, `releaseStatusDisplay` (`altspacevr-kit/features`), [publish-a-world](../skills/publish-a-world/SKILL.md)
- tell players in the room a new version is up: `watchForUpdates` (`altspacevr-kit/net`), [publish-a-world](../skills/publish-a-world/SKILL.md)
<!-- /kit-features -->

In Claude Code and Codex, the kit's hooks add the same at the start of each session and with each request: the
matching skills, and the kit features to use. They run from the world root only after a fresh session there; a
creator who wants them off sets `"altspacevr-kit": { "skillHooks": false }` in `page/package.json` and syncs again.

A skill keeps the method; the SDK's docs keep every fact the SDK owns (versions, limits, sizes, layers, menus, APIs), and
a world's own skills and notes follow the same rule. Before relying on a component field, limit, layer rule or
API from a skill, read the SDK page it links under `## SDK docs`: the docs win where they disagree with the skill, unless
the skill says it measured the app doing otherwise. A skill checked against an older SDK than the installed one (its
`sdk-checked`) may be behind.

## Definition of done

Work is done only when it is built into the scene, the SDK build checklist passes on the saved world scene
(`publish-a-world` says how), the page-attribute and spawn-floor checks pass, the world's checks pass, and screenshots from the creator's own angles
have been shown. Until then call it queued or not built yet.

## Rules

- The agent reads Unity's console at session start and runs the console audit and the kit's applicable scene checks
  automatically after each save batch, build and Play run. Explain every new warning in plain words: what happened,
  whether it matters, and what you are doing about it; fix what you can without waiting to be asked. Many
  creators rely on their agent for most of the work because they have little Unity experience, so the agent watches
  the console for them. Audit both logs: Unity's `Editor.log` through
  [drive-unity-with-mcp](../skills/drive-unity-with-mcp/SKILL.md), and the app's `Player.log` after every app test through
  [test-in-the-app](../skills/test-in-the-app/SKILL.md).
- Every work report lists warnings and errors with counts, grouped as ours, known platform/SDK noise, accepted and
  unknown. Nothing of ours is left unexplained. A skipped check is named with its reason, never reported as passed.
- A solved warning or error that is world-agnostic and mechanically detectable becomes a tested kit check. New audits
  return findings but never gate a build; agents still run them. The world-asset and spawn-floor guard remains a
  failing guard. Contributing to the kit follows its CONTRIBUTING.md.
- The creator starts Unity. Never launch the interactive editor from a shell; a headless batch run on a disposable copy
  of the project is allowed (`drive-unity-with-mcp`).
- Bake lighting only with the creator's yes, once per batch of changes, never between requests.
- Every object has one owner: a generator or hand edits, never both. Generate the base structure once, with what follows
  its edges or shape, and what repeats at scale or derives from other geometry; place everything else by hand in the
  scene; model in Blender only what needs detail Unity can't make. Once a generated area is accepted it is handed over
  and edited in place, committed before each batch of edits, with git as the safety net (Undo can merge steps); never
  regenerate an area for a small change ([generate-geometry](../skills/generate-geometry/SKILL.md), Who owns an object).
- Show the creator every visual change as pictures.
- Repeated things (machines, stations, props, doors) share one system: one prefab with one graph asset (a Script
  Machine set to Graph, not Embed) or one script, used by every copy and set per copy only through variables or
  serialized fields. Never build a separate or embedded graph or script per object; a fix then lands on every copy at
  once. Identical copies also share one mesh asset and one material, and shared control parts (a lever, a gauge) are
  the same prefab placed on each object ([optimize-meshes-and-materials](../skills/optimize-meshes-and-materials/SKILL.md),
  Fewer renderers). When a creator asks for a feature on one copy of a repeated thing, ask whether every copy gets it.
- Plan and estimate by pattern, not per object: name the shared system and the per-copy values, so ten copies cost
  the same plan as one. A small fix (a value, a reference, one line) is made directly in one step and checked, without
  a plan or a hand-off.
- Confirm with the creator before every upload, and give every player-visible upload short plain-words patch notes.
- Every world holds the headset's frame rate on every headset, Quest 2 included, with savings no player notices.
- Built-in elements (shaped with the room: a bench along a wall, a shelf, a counter) are one continuous form welded
  into walls and ceiling, never stacked or butted pieces, and never a soft rounded edge meeting a crisp line. Only real
  seams (piping, stitching) show. Installed furniture (made apart and fitted in: a wardrobe, a display tube) keeps its
  construction: cushions on flat supports, tube collars around acrylic, straight trim against walls, small radii on
  hard parts. Things look like real life: real objects, real edges and joins.
- Bought or downloaded assets stay in this world under `Assets/ThirdParty/`, never in a personal asset library: they
  aren't ours to share.
- Nothing a tool regenerates is committed; `.gitignore` lists them. Add a new kind of generated file to it the moment
  it appears. The exception is generated output that ships or that Unity holds by asset ID, which is committed: the
  uploaded page bundle (`Assets/WebRoot/script.js`), layout JSON Unity reads, installed model FBX files and baked
  animation clips. A fresh clone then builds and uploads the same world without rerunning every generator. A
  handed-over area is no longer regenerated, so its scene and assets are committed like any hand work.
- Secrets (API keys) live in environment variables, never in a file in the repo; the world's CI scans every change for them.
