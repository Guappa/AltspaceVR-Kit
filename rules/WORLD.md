# AltspaceVR-Kit: rules for every world

Synced into each world by `npx --no altspacevr-kit-skills` (in `page/`) with the kit's skills, so a world's rules follow
its kit pin. A world's own `AGENTS.md` adds what only that world needs. This file is loaded whole every session, so it
stays short; the full skill index, the kit features and the Asked for table are in `SKILL-INDEX.md` beside it.

## Start in the world root

Agents read skills, rules and hooks from the folder a session starts in. Work on a world only in a session started at
its root (the folder holding `page/`, `Assets/` and `.agents/`): `cd <world> && claude` or `cd <world> && codex`.
Otherwise tell the creator, name the world root and ask for a fresh session there before building anything. Show the
kit's status line at the start of your first reply (the hooks give it; without them run
`npx --no altspacevr-kit-skills status` in `page/`).

## Skills

Skills sit in `.agents/skills/<name>/SKILL.md` (a copy in `.claude/skills/`), synced from the pinned kit; the world's
own sit beside them. <!-- core-rule -->Before any task, open every skill that matches it, by reading its file. The
app's own feature comes first: where an SDK component, graph node, UI control or page call does the job, recommend that.
Offer the kit's feature where the app has none, or where it adds something this world needs, and name what it adds. Tell
the creator what you are using and how it works; the choice is theirs. The kit's build, checks and skills apply either
way, unless the creator asks otherwise. Where neither is enough, build on it or around it in the world, and offer to open
a GitHub issue on the kit naming the missing capability and generic use case, with no personal or world-specific details.<!-- /core-rule -->

- With each request the hooks name the skills that may match: answer yes or no for each, open every yes before acting,
  and name the skills you used in your reply. A skill's method wins over a brief or plan that says otherwise, unless the
  creator asked for that. Briefs for another agent name the skills to open; they never replace a skill's method.
- Before writing any page feature, look at What the kit already solves, below. Write the page's own only when neither the
  app's nor the kit's fits, and say why.
- A world built before the kit went in gets one comparison of its own code with what the app and the kit have. If its
  `AGENTS.md` doesn't say that was done, offer it at the end of your reply
  ([onboard-a-new-creator](../skills/onboard-a-new-creator/SKILL.md), Offer what the kit has for it).
- Menus and boards are the SDK's UI Panel and UI Kit. The kit's `ui` builds on those same controls; offer it for what it
  adds, such as text fitted to a painted face or a menu that circles its spot.
- Graphs for the scene, the page for content: motion, physics, timing and visuals (what the scene does by itself, on
  arrival or every frame) are Visual Scripting graphs or SDK components; content that changes after upload, menus,
  servers, game rules and who may do what are the page. An app feature a skill marks *needs an app test* is tried once
  in the app before relying on it.
- The SDK's docs own every SDK fact (versions, limits, layers, menus, APIs); read the page a skill links under
  `## SDK docs` before relying on one. A skill whose `sdk-checked` is older than the installed SDK may be behind.

<!-- skill-list -->
- Getting started: drive-unity-with-mcp, onboard-a-new-creator, set-up-creation-services, start-a-world, stay-current-with-the-sdk
- Building the world: build-a-landscape, build-a-large-world, configure-world-settings, design-for-comfort-and-access, generate-geometry, keep-players-in-bounds, place-furniture-and-props, show-the-outdoors-through-windows
- Models and assets: build-characters, build-inventory-objects, check-custom-avatars, generate-images, generate-models, import-assets, use-the-blender-pipeline
- Lighting: light-a-wall-from-a-video, light-a-world, switch-the-world-look
- Sound: make-sounds
- Performance: build-for-each-device, cull-what-cannot-be-seen, find-visual-glitches, measure-performance, optimize-meshes-and-materials
- Interaction and games: add-bot-players, add-fire-v-player, author-creator-graphs, build-a-board-game, build-game-props-and-effects, capture-photos-and-recordings, dress-avatars, make-an-inventory, make-doors-and-lifts, make-followers, make-grabbables-and-seats, make-hold-actions, make-parts-and-switches, make-scene-transitions, port-udon-behaviour, run-game-rounds
- Page script and multiplayer: build-a-snippet, share-state-and-sessions, write-the-page-script
- Testing and publishing: make-a-landing-page, publish-a-world, test-in-play-mode, test-in-the-app, test-multiplayer-locally
<!-- /skill-list -->

## What the kit already solves

The kit has a ready-made solution for each need below, listed under the skill that says how to use it. Building
anything like one of these? Find its line in `SKILL-INDEX.md` beside this file (Kit features) first: it names the feature
to import, what the app has for the same need and what the kit adds. Then open the skill.

<!-- solved-list -->
- build-a-large-world: load and unload rooms on demand
- design-for-comfort-and-access: let players choose snap or smooth turning
- switch-the-world-look: switch between day and night
- make-sounds: a music player with a shuffled playlist and crossfades; mute named sound groups for everyone; sound cues with minimum gaps and cooldowns; sound variation with a shuffle bag; ambience placed around areas or objects; place ambience emitters along a path; overlapping sound effects from a pool of audio sources; a music player that crossfades radio streams
- add-bot-players: AI bots that fill the empty places in a match
- build-a-board-game: the match's host runs a board game; a chess table; a card game where the server deals hidden hands; arcade machines players claim and play; a drop and merge arcade game; players click on an arcade machine's screen; a match everyone watches that the score server replays; circle physics so pieces roll and stack in an arcade game; aim with a steady laser in an arcade match
- build-game-props-and-effects: a pool of particle effects for bullets and sparks
- dress-avatars: a wardrobe of clothes that fit every player's avatar
- make-an-inventory: an inventory system for my game; a collection of things only one player carries for a visit; a merchant who buys loot back for coins
- make-doors-and-lifts: a sky show everyone watches at the same moment
- make-followers: a pet that follows its owner
- make-grabbables-and-seats: custom buttons to steer a cart; steer a cart with a wheel; a horse players can ride; grabbables assigned to one player with release and respawn
- make-hold-actions: hold a button to revive a teammate
- make-parts-and-switches: a stuck hatch that takes three pulls to open; a switch that floods the whole area some seconds later
- make-scene-transitions: fade to black when players teleport; a portal to another area; switch off areas players aren't in
- run-game-rounds: a game with rounds and secret roles; loot spots picked at random, the same for everyone; eliminated players wait in a lobby where they can't talk to the living
- share-state-and-sessions: see at which step players give up, so I can rebalance the game; a player press the host must hear exactly once; a player press the host decides on, with the result shared; show a menu only to the owner; a VIP area only supporters can enter; save progress; coins players stake and win; give players XP; players can overwrite keys only the host should write; a player presses a button and the host decides; players clean or build something together; the newest version of the page takes over as host; who runs the game when the host leaves; cancellable multiplayer session readiness; reject stale session records; grant one player a panel nobody else sees
- write-the-page-script: which keys and controller buttons are free to use; a timed event everyone sees; a countdown that starts at the same time for everyone; show huge numbers like 12.5M or a billion; say hello when someone joins; a menu with buttons; a button that does something when pressed; a settings panel with a slider; an on and off switch in a panel; a panel that floats beside the player; a menu that turns to face players around a spot; buttons in the radial menu; a scoreboard that shows live numbers; a heading on a card that counts something; a card of choices that opens and closes; a shop with items to buy; show what the player is holding; an info board with text that fits; long player names overflow the board; the words run into the board's painted frame; a web page board with rows of cards; menus in my world's own colours; text in the player's language; the game resets when the room was empty; players on different versions of the page in one room; pack shared state into a small record; late joiners see the game as it is now; summon a panel in front that follows you and can be pinned; accessible page sliders; playback transport controls with play pause next previous; buffer trigger-zone reports until the page listens; remember what a player chose in menus; know when this page's player walks into a trigger zone; a page script that reads where a moving object is; a page script that reads the objects a creator marked; a page script that watches and reads shared values; a timed daily challenge everyone sees the same
- publish-a-world: a board showing what's new in this version; tell players in the room a new version is up; release status display with update notices
<!-- /solved-list -->

## Definition of done

Built into the scene, the SDK build checklist passing on the saved world scene (`publish-a-world`), the kit's build
guards and the world's checks passing, and pictures from the creator's own angles shown. Until then it is queued or not
built yet.

## Rules

- Read Unity's console at session start, and after each save batch, build and Play run run the console audit and the
  kit's scene checks (`KitRuleReport.Report()`). Audit `Editor.log` ([drive-unity-with-mcp](../skills/drive-unity-with-mcp/SKILL.md))
  and the app's `Player.log` after every app test ([test-in-the-app](../skills/test-in-the-app/SKILL.md)). Explain every
  new warning in plain words and fix what you can unasked.
- Every work report lists warnings and errors with counts: ours, known platform noise, accepted, unknown. A skipped
  check is named with its reason, never reported as passed.
- The kit's build guards fail a build: world-asset and spawn floor, and the lighting guards (the world's baker, a bake
  that no longer matches the scene). Its audits report and never gate. The agent hooks refuse a bake with the wrong
  baker, a build the guards fault, and ending a turn after a save before the checks ran. A solved world-agnostic,
  mechanically detectable fault becomes a tested kit check. Every enforced rule has its own switch, on by default, in
  `page/package.json` under `"altspacevr-kit"`; turn one off only when the creator asks.
- The creator starts Unity; never launch the interactive editor from a shell (a headless run on a disposable copy is fine).
- Bake with the creator's yes (unless the session start says `askBeforeBake` is off), once per batch: finish every move first, bake the whole scene, check the bake. Bakery is
  opt-in (`Tools/AltspaceVR-Kit/Lighting`); [light-a-world](../skills/light-a-world/SKILL.md) has the method.
- Every room mirrors itself: one box-projected probe per room, and a default reflection that follows the player
  ([light-a-world](../skills/light-a-world/SKILL.md)).
- Every object has one owner, a generator or hand edits. Generate the base structure once; place the rest by hand; model
  in Blender only what Unity can't make. An accepted generated area is edited in place, never regenerated for a small
  change ([generate-geometry](../skills/generate-geometry/SKILL.md)).
- Repeated things share one system: one prefab, one graph asset (Graph, not Embed) or script, one mesh and material,
  set per copy through variables. Ask whether every copy gets a feature asked for one. Plan by pattern; make a small fix
  directly in one step.
- Build for VR first, and give every action a PC way wherever it applies. Where the design allows, everything also
  works seated and with either hand alone, and nothing rests on colour or sound alone, for colour-blind and
  hard-of-hearing players. Plan it from the start and tell the creator what the design leaves out
  ([design-for-comfort-and-access](../skills/design-for-comfort-and-access/SKILL.md)).
- Show the creator every visual change as pictures. Confirm before every upload, with short plain-words patch notes.
- Hold the headset's frame rate on Quest 3 and 3S, the lowest headsets to build for, with savings no player notices.
- Built-in elements are one continuous form welded into walls and ceiling, never butted pieces or a soft edge against
  a crisp line; installed furniture keeps its real construction.
- Bought or downloaded assets stay in this world under `Assets/ThirdParty/`.
- Nothing a tool regenerates is committed, except output that ships or Unity holds by ID (the page bundle, layout JSON,
  model FBX, baked clips). Secrets live in environment variables, never in the repo.
