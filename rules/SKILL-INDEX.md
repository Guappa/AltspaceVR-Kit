## Skill index

Before acting on a task, open every skill below whose line matches it. Each topic has one skill; a skill links the
others where they meet. Each link is the skill's file, relative to this one.

### Getting started

- [drive-unity-with-mcp](../skills/drive-unity-with-mcp/SKILL.md): Use when an agent inspects, edits or tests a Unity project through MCP for Unity or Creator Works MCP: check the project, choose supported tools, recover a pending or timed-out command without running it twice, and keep the editor from hanging: checks that only read, one call at a time, long work time-sliced or headless, batched asset writes, and keeping Editor.log. Also when an MCP call timed out, the editor freezes, a check changes model imports, or GetComponent returns null but AddComponent never runs.
- [onboard-a-new-creator](../skills/onboard-a-new-creator/SKILL.md): Use first, when someone new to Unity or world building wants to make an Altspace world, or a computer has never built one (set up this computer): what to install and at which versions, starting the first world, connecting the services the creator chooses, and the check that it all works.
- [set-up-creation-services](../skills/set-up-creation-services/SKILL.md): Use when a creator starts out or a task needs a service the agent can't reach yet: Unity editor control, a Blender MCP server, generated sound (ElevenLabs), generated 3D models (Tripo) or generated images. Says what the kit needs from each, where the provider's own setup guide is, and how to check the service answers. Also when the agent can't reach one of them.
- [start-a-world](../skills/start-a-world/SKILL.md): Use when creating a new Altspace world (an empty world project) or checking the platform's hard limits: Unity version, SDK registry, URP, layers, upload rules, Quest budgets, object-id limits. Also when a page file 404s once the world is published (web files in a subfolder).
- [stay-current-with-the-sdk](../skills/stay-current-with-the-sdk/SKILL.md): Use at the start of a working session, before a build, or when the user pastes an SDK changelog: read the SDK docs, check for a newer SDK and, on the creator's yes, bump this world's SDK pin. Also when finding a component without a bridge, checking which SDK package is installed, comparing sources with the same version or checking registry scopes for a custom install.

### Building the world

- [build-a-landscape](../skills/build-a-landscape/SKILL.md): Use when making an outdoor world or landscape: picking its style first (low-poly, stylised or realistic), hills and mesas, paths, trees, rocks and scattered props, and the sky, fog, far scenery, far clipping plane and shadows outdoors; mesh ground or Terrain, scatter budgets, impostors and wayfinding (landmarks, paths and light that lead the eye). Also when the horizon looks cut off or empty.
- [build-a-large-world](../skills/build-a-large-world/SKILL.md): Use when a world is bigger than a few hundred metres (a map several kilometres across), or wants a ready-made feature (a video player, a leaderboard, a jukebox) without writing script: the SDK's large-world support and snippets.
- [configure-world-settings](../skills/configure-world-settings/SKILL.md): Use when a world needs settings that live on altvr.app rather than in Unity or the page: zones, player physics (how high players jump, how fast they walk, gravity), player size (make players tiny or giant), ice players slide on, whether scripts may move players, and anti-cheat for signed changes (stop players cheating by changing values).
- [design-for-comfort-and-access](../skills/design-for-comfort-and-access/SKILL.md): Use when designing how a world feels and who can use it: comfort and motion sickness (players feel sick, slopes, stair layout, walls, ceilings, rides; stair colliders are in generate-geometry), accessibility (make it work for seated and one-handed players, colour-blind players, text contrast, captions and subtitles, hit targets), spawn and arrival, wayfinding from the arrival point, and safety and moderation by design. Holds the comfort settings each player chooses (snap turning, steady flashing) and the comfort pass a test run checks against.
- [generate-geometry](../skills/generate-geometry/SKILL.md): Use when building a world's shell, rooms, stairs or terrain from code, or setting up stair and step colliders players walk (players trip on the stairs or bump their heads on a spiral stair): generated meshes, lightmap UVs on a rebuilt mesh (blade-shaped scratches across it), welded built-in forms, a generated skeleton with props as assets, texture families and trim sheets, and depth offset for printed marks. Also when a generator overwrote a change, undid an edit, or needs to stop replacing hand edits.
- [keep-players-in-bounds](../skills/keep-players-in-bounds/SKILL.md): Use when players must not leave an area, walk out of the play area, fall off the map or teleport where they shouldn't: guards that send them back to the spawn.
- [place-furniture-and-props](../skills/place-furniture-and-props/SKILL.md): Use when furnishing a room or placing props and scenery players can touch: placement, seats, solidity, real-world plausibility and standard dimensions (a chair or table the wrong size), and a modular grid with pivot conventions.
- [show-the-outdoors-through-windows](../skills/show-the-outdoors-through-windows/SKILL.md): Use when an indoor world shows an outside view through windows (what players see out the window): skyboxes, backdrops, snow and keeping it cheap. Also when a flat panel should look deep: a tunnel, shaft or room behind a thin arcade cabinet, screen, picture frame or floor hatch, with things moving inside (a depth shader, interior mapping, a fake 3D box, an infinity mirror).

### Models and assets

- [build-characters](../skills/build-characters/SKILL.md): Use when making a character or creature: modelling, rigging, poses, animation, colliders a hand stops at, skinning and animation cost, and checking it against its reference. Asked as: a creature that walks around, an NPC, a pet.
- [build-inventory-objects](../skills/build-inventory-objects/SKILL.md): Use when making an item players keep in their inventory, a player inventory object (a prefab built in the SDK's Builder), shared by every player by default: its versions for each safety level, physics, animation, a sound when it's pressed and particles when it hits something, a toy that reacts when shaken (a snow globe), see-through bodies, light and snow inside a small glass body, looks that hold at Safe (an item that turns white, faint or seamed there), glass that warps what is behind it, hollow shells a player stands inside (a hamster ball, a cage), a slow floaty bounce, and objects that find and read each other (link tags).
- [check-custom-avatars](../skills/check-custom-avatars/SKILL.md): Use when checking a wearable custom avatar prefab before upload. Also when the Avatars tab is missing, Builder suggests a pickup collider, gaze or blinking looks wrong, accessories differ between variants, or another player can't see my avatar, hat or effects.
- [generate-images](../skills/generate-images/SKILL.md): Use when a creator wants a picture made by an AI image tool: a world's card and header images, a logo or sign, a poster or painting, a texture, concept art, or an edit of a generated picture. Runs whichever tool the creator already has from the command line (Codex, Antigravity, Grok Build, an image API) and covers what each costs, prompts and reference screenshots, transparent backgrounds, adding the name as its own layer, and checking the result. Asked as: generate an image, make a thumbnail for my world, have Codex or Antigravity draw it.
- [generate-models](../skills/generate-models/SKILL.md): Use when generating 3D models from a text prompt or a picture (Tripo and similar) and preparing them for a world.
- [import-assets](../skills/import-assets/SKILL.md): Use when bringing third-party or downloaded models, textures and packs into a world: where they live, what stays out of git, and import settings. Sound files are in make-sounds. Asked as: an asset pack the creator downloaded, where bought models go.
- [use-the-blender-pipeline](../skills/use-the-blender-pipeline/SKILL.md): Use when modelling in Blender for a world: running Blender from scripts, modelling to the kit's rules (real-world forms, welded built-ins, triangle budgets), checking a model, weighted normals on hard surfaces, and exporting FBX to Unity at the right scale. Asked as: model a detailed prop in Blender, the FBX comes in at the wrong scale.

### Lighting

- [light-a-wall-from-a-video](../skills/light-a-wall-from-a-video/SKILL.md): Use when the glow round a TV or video screen should follow the colours of the video that is playing (a live ambilight, bias lighting that changes with the picture): the browser's live texture handed to the scene, a small averaged map of the picture, and a shader that draws the light as one even strip. Also when such a glow flickers with subtitles or credits, shows separate blobs instead of an even strip, is too strong, stays dark beside black bars or ends in a hard line. A backlight of one fixed colour is baked instead: light-a-world.
- [light-a-world](../skills/light-a-world/SKILL.md): Use when lighting a world or a room is too dark after baking: baked and realtime lights, the per-object light limit on Quest, light probes for moving and small things, Bakery settings in code, baking, lightmap resolution, reflection probes (a box probe fitted to each room, outdoors with or without box projection; a shiny floor that reflects the sky indoors), light the page tints or dims per player (start colours in the scene, tint zones), and soft glows from lit or backlit objects or an object that glows itself (a TV that glows behind it, a fixed backlight, backlit signs and panels, LED strips and coves, glowing frames). Also shadows that don't match their objects or stay where something used to stand, probe layout, light leaks, checking a bake, albedo ranges, flicker or strobe limits for comfort, and patchy shading after taking an object out of the bake.
- [switch-the-world-look](../skills/switch-the-world-look/SKILL.md): Use when a world changes its whole look in play: named presets (day, night, winter, a party), a season and weather changer other systems subscribe to, season or weather changed events with current state for late joiners, one-shot effects (fireworks, confetti), who may switch (owner, named players, owner grants, schedules by time or date), the environment graph fading fog, ambient, sun, global shader values, sky and particles, the shader coat (snow on upward faces, wet, tint, glow), night for a baked world by tinting its baked light, and snowfall that follows each player. Also what a look can't reach (players' own objects and avatars) and its Quest budgets.

### Sound

- [make-sounds](../skills/make-sounds/SKILL.md): Use when a world needs sound effects (footsteps, doors), music, voices or ambience: generating with ElevenLabs and sending previews, loudness, comfortable volumes for music, ambience and effects (the world is too loud or too quiet), a sound settings panel where each player turns sounds up, down or off, replacing or importing sound, rolloff, mixers, ducking, voice priority and Quest cost. Also a music player with a playlist, shuffled tracks and crossfades; mute named sound groups for everyone; sound variation with a shuffle bag, minimum gaps and cooldowns so cues never overlap or repeat too soon; ambience placed along paths or around areas or objects, normalized overlapping emitters and blending between areas; an equaliser or audio visualiser that moves to the music. Also when players hear different random sounds for the same event.

### Performance

- [build-for-each-device](../skills/build-for-each-device/SKILL.md): Use when a world must look right and fit on every device: a Quest version by default with an optional richer PC version from the same scene, the SDK's BS and Mobile shaders, mirrors, Gaussian splats, the Quest 2 and Quest 3 platform filter, the Builder's checks (leftover APV data, the Bundle Analyzer) and the bundle size limit. Also when it looks different on Quest and PC, or the bundle is too big to upload.
- [cull-what-cannot-be-seen](../skills/cull-what-cannot-be-seen/SKILL.md): Use when a world has rooms or areas hidden from each other: occlusion culling (and Unity deprecating its baked form), occluder settings outdoors, and drawing only what can be seen from where the player stands. Also when rooms the player can't see still cost frames.
- [find-visual-glitches](../skills/find-visual-glitches/SKILL.md): Use when checking a scene for z-fighting (surfaces that flicker where they overlap), flicker or ground the player can see through, or comparing views against stored visual baselines after a change (an optimization, a rebake, a regenerated area).
- [measure-performance](../skills/measure-performance/SKILL.md): Use before and after adding content, to see what limits a frame and measure its cost in the editor. Asked as: the world stutters or drops frames on Quest, what makes the frame rate drop.
- [optimize-meshes-and-materials](../skills/optimize-meshes-and-materials/SKILL.md): Use when a world adds props or materials, or the Builder warns about its budget: merging, colliders, probes for tiny props, decimation, cheap shaders, vertex channels, texture compression, texel density and Read/Write, and lightmaps. Also when there are too many draw calls or batches, SetPass calls are high, textures are too big, or sunlit colours wash out pale.

### Interaction and games

- [add-fire-v-player](../skills/add-fire-v-player/SKILL.md): Use when a world wants a shared YouTube player everyone watches together (videos, a movie night), a playlist players vote on, or a karaoke night: getting Fire-V-Player, the community player many worlds use, and setting it up from its own guide; what trips an agent up with it (placing it by its settings, not its GameObject, one per world, script-tag examples versus the snippet, second screens, a room that keeps its playlist, its log); keeping any YouTube screen playing on Quest (retries, a fallback) and what an always-on browser costs.
- [author-creator-graphs](../skills/author-creator-graphs/SKILL.md): Use when asked to build, debug or profile a Unity Visual Scripting graph: a button affects the wrong object, an event never fires, a node is unresolved or a port is missing. Trace control and values on the right instance.
- [build-a-board-game](../skills/build-a-board-game/SKILL.md): Use when adding a table or arcade game: a board game such as chess (pieces, rules, turns, shared state), seated players taking turns with a deadline at several tables, each hosted by its own players, hidden hands dealt by a server or sealed by the table's host, or machines players claim and play while everyone watches (deterministic sessions, 2D circle physics, a drop-and-merge template, runs a score server replays). Asked as: a chess or card table, an arcade machine, a match others watch.
- [build-game-props-and-effects](../skills/build-game-props-and-effects/SKILL.md): Use when a game needs aimed props, things players build during play, a transition for every visible change of state (Animator states, particle effects ending, tints), shots and hit effects, or pools of enemies and particles and what they cost. Asked as: a blaster or bow that shoots, hit effects, waves of enemies.
- [capture-photos-and-recordings](../skills/capture-photos-and-recordings/SKILL.md): Use when a world takes photos or recordings of players, offers a photo spot or photo booth, or shows players' photos on a wall, board or gallery (a photo board, a hall of fame): the SDK's photo and recording calls and its Photo Wall.
- [make-doors-and-lifts](../skills/make-doors-and-lifts/SKILL.md): Use when adding doors players open, lifts and elevators that carry them between floors, moving platforms they stand on (a deck, a moving floor, a turntable), or rides and shows everyone sees at the same moment (a tour past scenery, a sky show), including a ride that stays comfortable (constant speed, a cage, a fade for long drops, the world moving past a rider who stands still). Also when other riders lag behind on a moving platform, or trail it on other players' screens.
- [make-grabbables-and-seats](../skills/make-grabbables-and-seats/SKILL.md): Use when adding objects players pick up and throw, a wall that stops thrown objects but not avatars, grabbables locked or assigned to one player with grab, release and respawn, seats they sit in (a seat pose forced on everyone over the player's own sitting pose), or mounts and vehicles one player rides and drives (a horse, a cart, a boat): the prefab, its drive graph, a steering wheel the rider grabs and turns, and the page rider lock and controls. Also a mount that rises every step, hidden Animators spamming warnings, and vehicles sliding on low-grip surfaces. Asked as: a horse to ride, custom buttons to steer a cart, steer with a wheel.
- [make-scene-transitions](../skills/make-scene-transitions/SKILL.md): Use when players travel between areas or worlds: fades to black, loading covers and indicators, travel effects and walk-through portals. Also when a teleport leaves a held object behind, or it flies after the player and drags them into a wall. Asked as: fade to black when players teleport, a portal to another area.
- [port-udon-behaviour](../skills/port-udon-behaviour/SKILL.md): Use when moving a VRChat world, Udon, UdonSharp or other existing Unity behaviour to Altspace: preserve authored values, choose supported Creator SDK equivalents, and verify events, ownership and late joins separately.

### Page script and multiplayer

- [build-a-snippet](../skills/build-a-snippet/SKILL.md): Use when building a snippet: a ready-made feature other creators drop into their own worlds by its slug on altvr.app (a <bs-snippet> tag), not a feature of one world. Covers the snippet's script and asset bundle, its tag settings and gizmos, hosting the script and bundles and cache busting, buttons in a snippet's 3D panel that ignore the laser or mouse, a panel that vanishes for good, admin tools, live votes and quizzes, a pop-up that follows the player, a guide wall and info page, a demo world, testing, releasing, the snippet's README and tag description, and promo screenshots.
- [share-state-and-sessions](../skills/share-state-and-sessions/SKILL.md): Use when a world shares more than a simple game: cancellable multiplayer session readiness and stale session records; keys only the owner may write; owner-only admin panels (an admin panel that shows to everyone), room-admin tools and players the owner grants; server-run matches, private instances, world state, XP rewards, saved progress kept through a balance change, a device backup of saves, world files, leaderboards whose views show the same numbers, saves players can't cheat or fake, play credits or coins staked and won, server-dealt secrets, VIP areas, supporters-only content and paying members; a clock every player agrees on, verifying who hosts and takes over when the host leaves, a player press the host decides on, keeping bots out and limiting each player request rate.
- [write-the-page-script](../skills/write-the-page-script/SKILL.md): Use when writing a world page script and what players press, read or share: shared state packed into records, late joiners, game resets after an empty room, players on different page versions, timed events everyone sees and countdowns, hello on joining, buffered trigger-zone reports, player controls, objects attached to a player the page can't change; menus, buttons, settings sliders, on and off switches, floating panels, summon a panel in front that follows you, pin or dismiss it, spot menus facing players, radial buttons, cards opening and closing, headings, a shop with items to buy, show what the player is holding, huge numbers like 12.5M or a billion, scoreboards, info boards and text that fits (long names, painted frames, web page boards with rows of cards), accessible page sliders and playback transport controls (play, pause, next, previous), nameplates resizing to text, menus in world colours, words in the player language, and what the page can reach.

### Testing and publishing

- [make-a-landing-page](../skills/make-a-landing-page/SKILL.md): Use when a world's page address should show a landing page in an ordinary browser (a website for the world, what people see when they open its link): a page hidden inside the app so the world's boards are untouched, link previews for Discord and search, a header player for the page's tracks with play, pause, next and mute, and a picture gallery with a lightbox.
- [publish-a-world](../skills/publish-a-world/SKILL.md): Use before building or uploading a world (is it ready to upload, wrap it up so I can upload): Builder checklist, baked-light checks, asset uploads on altvr.app, caching, choosing the target world and the pre-release gate. Also when players fall forever, the world loads empty or the scene does not load: world-asset and spawn-floor checks. Also a board showing what is new in this version (patch notes), release status display, update notices and telling players in the room a new version is up.
- [test-in-play-mode](../skills/test-in-play-mode/SKILL.md): Use when testing a world in the Unity editor's Play mode: the page running in the editor, Visual Scripting graphs, scene checks (the kit's scene report, a kit rules check, accepting a finding), a one-click playground to tune movement feel and what Play mode can't show. For the real app see test-in-the-app; for several players see test-multiplayer-locally.
- [test-in-the-app](../skills/test-in-the-app/SKILL.md): Use when a world must be tested where Play mode can't reach it (testing on a Quest): in the real Windows or Quest app, driven by an agent through the app's own MCP server (move, look, click, grab, read state and snapshots), with QA hooks in the page and the app's log.
- [test-multiplayer-locally](../skills/test-multiplayer-locally/SKILL.md): Use when players see different things, or when testing what players share (synced objects and ownership, one-shots, space and user state, seats and attachments, late joiners) with up to four players on one computer in the Unity editor, before publishing: a test matrix of who acts when, and testing under lag and packet loss.

## Kit features

Each line: an ask it answers, the features, their entry, and the skill that explains them.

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

## Asked for, look here

What creators ask, the skill that owns it, and the kit feature that does it where one does. Asked for something
close to a row, open that skill and use that feature before writing the page's own.

| Asked for | Skill | Kit feature |
| --- | --- | --- |
| the Unity MCP call timed out | [drive-unity-with-mcp](../skills/drive-unity-with-mcp/SKILL.md) |  |
| the editor freezes when the agent runs a command | [drive-unity-with-mcp](../skills/drive-unity-with-mcp/SKILL.md) |  |
| an editor check changes model imports | [drive-unity-with-mcp](../skills/drive-unity-with-mcp/SKILL.md) |  |
| GetComponent returns null but AddComponent never runs | [drive-unity-with-mcp](../skills/drive-unity-with-mcp/SKILL.md) |  |
| I'm new to Unity, where do I start | [onboard-a-new-creator](../skills/onboard-a-new-creator/SKILL.md) |  |
| set up this computer to build worlds | [onboard-a-new-creator](../skills/onboard-a-new-creator/SKILL.md) |  |
| hook up ElevenLabs or Tripo for the agent | [set-up-creation-services](../skills/set-up-creation-services/SKILL.md) |  |
| the agent can't reach Blender | [set-up-creation-services](../skills/set-up-creation-services/SKILL.md) |  |
| a page file 404s once the world is published | [start-a-world](../skills/start-a-world/SKILL.md) |  |
| make a new empty world project | [start-a-world](../skills/start-a-world/SKILL.md) |  |
| what are the platform's hard limits | [start-a-world](../skills/start-a-world/SKILL.md) |  |
| is there a newer SDK | [stay-current-with-the-sdk](../skills/stay-current-with-the-sdk/SKILL.md) |  |
| the SDK changelog came out, bump it | [stay-current-with-the-sdk](../skills/stay-current-with-the-sdk/SKILL.md) |  |
| an outdoor landscape with hills and mesas | [build-a-landscape](../skills/build-a-landscape/SKILL.md) |  |
| a realistic landscape with trees and rocks | [build-a-landscape](../skills/build-a-landscape/SKILL.md) |  |
| the horizon looks cut off | [build-a-landscape](../skills/build-a-landscape/SKILL.md) |  |
| my world is several kilometres across | [build-a-large-world](../skills/build-a-large-world/SKILL.md) |  |
| drop in a ready-made jukebox without writing script | [build-a-large-world](../skills/build-a-large-world/SKILL.md) |  |
| change how high players jump and how fast they walk | [configure-world-settings](../skills/configure-world-settings/SKILL.md) |  |
| stop players cheating by changing values | [configure-world-settings](../skills/configure-world-settings/SKILL.md) |  |
| players slide on ice | [configure-world-settings](../skills/configure-world-settings/SKILL.md) |  |
| make players tiny or giant | [configure-world-settings](../skills/configure-world-settings/SKILL.md) |  |
| players feel sick on the ramps | [design-for-comfort-and-access](../skills/design-for-comfort-and-access/SKILL.md) |  |
| make it work for seated and one-handed players | [design-for-comfort-and-access](../skills/design-for-comfort-and-access/SKILL.md) |  |
| let players choose snap or smooth turning | [design-for-comfort-and-access](../skills/design-for-comfort-and-access/SKILL.md) | `comfortSettings` (`altspacevr-kit/features`) |
| build the rooms and walls from code | [generate-geometry](../skills/generate-geometry/SKILL.md) |  |
| players trip on the stairs | [generate-geometry](../skills/generate-geometry/SKILL.md) |  |
| players bump their heads on the spiral stairs | [generate-geometry](../skills/generate-geometry/SKILL.md) |  |
| blade-shaped scratches across a generated mesh | [generate-geometry](../skills/generate-geometry/SKILL.md) |  |
| my generator overwrote my change | [generate-geometry](../skills/generate-geometry/SKILL.md) |  |
| the generator undid my edit | [generate-geometry](../skills/generate-geometry/SKILL.md) |  |
| stop the generator replacing hand edits | [generate-geometry](../skills/generate-geometry/SKILL.md) |  |
| players fall off the map | [keep-players-in-bounds](../skills/keep-players-in-bounds/SKILL.md) |  |
| stop people walking out of the play area | [keep-players-in-bounds](../skills/keep-players-in-bounds/SKILL.md) |  |
| furnish this room | [place-furniture-and-props](../skills/place-furniture-and-props/SKILL.md) |  |
| the chair is the wrong size | [place-furniture-and-props](../skills/place-furniture-and-props/SKILL.md) |  |
| what players see out the windows | [show-the-outdoors-through-windows](../skills/show-the-outdoors-through-windows/SKILL.md) |  |
| snow falling outside the window | [show-the-outdoors-through-windows](../skills/show-the-outdoors-through-windows/SKILL.md) |  |
| a thin arcade cabinet that looks deep inside | [show-the-outdoors-through-windows](../skills/show-the-outdoors-through-windows/SKILL.md) |  |
| a depth shader for a fake tunnel behind a flat panel | [show-the-outdoors-through-windows](../skills/show-the-outdoors-through-windows/SKILL.md) |  |
| make a creature that walks around | [build-characters](../skills/build-characters/SKILL.md) |  |
| rig and animate a character | [build-characters](../skills/build-characters/SKILL.md) |  |
| an inventory item that makes a sound when pressed | [build-inventory-objects](../skills/build-inventory-objects/SKILL.md) |  |
| particles when my inventory item hits something | [build-inventory-objects](../skills/build-inventory-objects/SKILL.md) |  |
| an item players keep in their inventory | [build-inventory-objects](../skills/build-inventory-objects/SKILL.md) |  |
| two inventory objects that find each other | [build-inventory-objects](../skills/build-inventory-objects/SKILL.md) |  |
| a snow globe that snows when shaken | [build-inventory-objects](../skills/build-inventory-objects/SKILL.md) |  |
| a hamster ball players walk inside | [build-inventory-objects](../skills/build-inventory-objects/SKILL.md) |  |
| a bubble with a slow floaty bounce | [build-inventory-objects](../skills/build-inventory-objects/SKILL.md) |  |
| my item turns white or faint at Safe | [build-inventory-objects](../skills/build-inventory-objects/SKILL.md) |  |
| the Avatars tab is missing in Builder | [check-custom-avatars](../skills/check-custom-avatars/SKILL.md) |  |
| another player can't see my custom avatar | [check-custom-avatars](../skills/check-custom-avatars/SKILL.md) |  |
| generate an image with Codex or Antigravity | [generate-images](../skills/generate-images/SKILL.md) |  |
| make the card and header images for my world | [generate-images](../skills/generate-images/SKILL.md) |  |
| a thumbnail picture for my world | [generate-images](../skills/generate-images/SKILL.md) |  |
| a logo with a transparent background | [generate-images](../skills/generate-images/SKILL.md) |  |
| generate a 3D model from a picture | [generate-models](../skills/generate-models/SKILL.md) |  |
| make a model from a text prompt | [generate-models](../skills/generate-models/SKILL.md) |  |
| add this asset pack I downloaded | [import-assets](../skills/import-assets/SKILL.md) |  |
| where do bought models and textures go | [import-assets](../skills/import-assets/SKILL.md) |  |
| model a detailed prop in Blender | [use-the-blender-pipeline](../skills/use-the-blender-pipeline/SKILL.md) |  |
| the FBX comes into Unity at the wrong scale | [use-the-blender-pipeline](../skills/use-the-blender-pipeline/SKILL.md) |  |
| an ambilight that follows the colours of the video | [light-a-wall-from-a-video](../skills/light-a-wall-from-a-video/SKILL.md) |  |
| the glow behind the TV flickers with subtitles | [light-a-wall-from-a-video](../skills/light-a-wall-from-a-video/SKILL.md) |  |
| the room is too dark after baking | [light-a-world](../skills/light-a-world/SKILL.md) |  |
| light leaks through the walls | [light-a-world](../skills/light-a-world/SKILL.md) |  |
| a TV that glows on the wall behind it | [light-a-world](../skills/light-a-world/SKILL.md) |  |
| patchy shading after taking an object out of the bake | [light-a-world](../skills/light-a-world/SKILL.md) |  |
| a shadow that doesn't match its object | [light-a-world](../skills/light-a-world/SKILL.md) |  |
| shadows left where something used to stand | [light-a-world](../skills/light-a-world/SKILL.md) |  |
| a shiny floor that reflects the room around it | [light-a-world](../skills/light-a-world/SKILL.md) |  |
| switch between day and night | [switch-the-world-look](../skills/switch-the-world-look/SKILL.md) | `wireEnvironment` (`altspacevr-kit/features`) |
| a season and weather changer other systems subscribe to | [switch-the-world-look](../skills/switch-the-world-look/SKILL.md) | `wireEnvironment` (`altspacevr-kit/features`) |
| season or weather changed events with current state for late joiners | [switch-the-world-look](../skills/switch-the-world-look/SKILL.md) | `wireEnvironment` (`altspacevr-kit/features`) |
| fireworks for a party | [switch-the-world-look](../skills/switch-the-world-look/SKILL.md) |  |
| an equaliser that moves to the music | [make-sounds](../skills/make-sounds/SKILL.md) |  |
| an audio visualiser with bars | [make-sounds](../skills/make-sounds/SKILL.md) |  |
| add footstep and door sounds | [make-sounds](../skills/make-sounds/SKILL.md) |  |
| the background music is too loud | [make-sounds](../skills/make-sounds/SKILL.md) |  |
| set comfortable volumes for ambience and effects | [make-sounds](../skills/make-sounds/SKILL.md) |  |
| a sound settings panel to turn sounds up or down | [make-sounds](../skills/make-sounds/SKILL.md) |  |
| players hear different random sounds for the same event | [make-sounds](../skills/make-sounds/SKILL.md) |  |
| a music player with a shuffled playlist and crossfades | [make-sounds](../skills/make-sounds/SKILL.md) | `musicPlayer` (`altspacevr-kit/features`) |
| mute named sound groups for everyone | [make-sounds](../skills/make-sounds/SKILL.md) | `wireSoundGroups` (`altspacevr-kit/features`) |
| sound cues with minimum gaps and cooldowns | [make-sounds](../skills/make-sounds/SKILL.md) | `cueScheduler` (`altspacevr-kit/features`) |
| sound variation with a shuffle bag | [make-sounds](../skills/make-sounds/SKILL.md) | `shuffleBag` (`altspacevr-kit/math`) |
| ambience placed around areas or objects | [make-sounds](../skills/make-sounds/SKILL.md) | `wireAmbience` (`altspacevr-kit/features`) |
| place ambience emitters along a path | [make-sounds](../skills/make-sounds/SKILL.md) | `pointsAlongPath` (`altspacevr-kit/math`) |
| it looks different on Quest and PC | [build-for-each-device](../skills/build-for-each-device/SKILL.md) |  |
| the bundle is too big to upload | [build-for-each-device](../skills/build-for-each-device/SKILL.md) |  |
| don't draw rooms the player can't see | [cull-what-cannot-be-seen](../skills/cull-what-cannot-be-seen/SKILL.md) |  |
| set up occlusion culling | [cull-what-cannot-be-seen](../skills/cull-what-cannot-be-seen/SKILL.md) |  |
| surfaces flicker where they overlap | [find-visual-glitches](../skills/find-visual-glitches/SKILL.md) |  |
| I can see through the ground | [find-visual-glitches](../skills/find-visual-glitches/SKILL.md) |  |
| the world stutters on Quest | [measure-performance](../skills/measure-performance/SKILL.md) |  |
| what is making the frame rate drop | [measure-performance](../skills/measure-performance/SKILL.md) |  |
| too many draw calls | [optimize-meshes-and-materials](../skills/optimize-meshes-and-materials/SKILL.md) |  |
| too many batches | [optimize-meshes-and-materials](../skills/optimize-meshes-and-materials/SKILL.md) |  |
| SetPass calls are high | [optimize-meshes-and-materials](../skills/optimize-meshes-and-materials/SKILL.md) |  |
| textures are too big | [optimize-meshes-and-materials](../skills/optimize-meshes-and-materials/SKILL.md) |  |
| sunlit colours look washed out and pale | [optimize-meshes-and-materials](../skills/optimize-meshes-and-materials/SKILL.md) |  |
| a YouTube player everyone watches together | [add-fire-v-player](../skills/add-fire-v-player/SKILL.md) |  |
| karaoke night with a playlist players vote on | [add-fire-v-player](../skills/add-fire-v-player/SKILL.md) |  |
| my Visual Scripting button affects the wrong object | [author-creator-graphs](../skills/author-creator-graphs/SKILL.md) |  |
| a port is missing from a graph node | [author-creator-graphs](../skills/author-creator-graphs/SKILL.md) |  |
| a chess table | [build-a-board-game](../skills/build-a-board-game/SKILL.md) | `wireTables` (`altspacevr-kit/features`) |
| a card game where the server deals hidden hands | [build-a-board-game](../skills/build-a-board-game/SKILL.md) | `serverDeals` (`altspacevr-kit/features`) |
| arcade machines players claim and play | [build-a-board-game](../skills/build-a-board-game/SKILL.md) | `wireStations` (`altspacevr-kit/features`) |
| a drop and merge arcade game | [build-a-board-game](../skills/build-a-board-game/SKILL.md) | `dropAndMergeGame` (`altspacevr-kit/features`) |
| players click on an arcade machine's screen | [build-a-board-game](../skills/build-a-board-game/SKILL.md) | `wireScreenClicks` (`altspacevr-kit/features`) |
| a match everyone watches that the score server replays | [build-a-board-game](../skills/build-a-board-game/SKILL.md) | `wireSessions` (`altspacevr-kit/net`) |
| a blaster that shoots with hit effects | [build-game-props-and-effects](../skills/build-game-props-and-effects/SKILL.md) |  |
| waves of enemies without the frame rate dropping | [build-game-props-and-effects](../skills/build-game-props-and-effects/SKILL.md) |  |
| a photo booth | [capture-photos-and-recordings](../skills/capture-photos-and-recordings/SKILL.md) |  |
| a wall that shows players' photos | [capture-photos-and-recordings](../skills/capture-photos-and-recordings/SKILL.md) |  |
| a door that opens | [make-doors-and-lifts](../skills/make-doors-and-lifts/SKILL.md) |  |
| an elevator between floors | [make-doors-and-lifts](../skills/make-doors-and-lifts/SKILL.md) |  |
| a moving platform players stand on | [make-doors-and-lifts](../skills/make-doors-and-lifts/SKILL.md) |  |
| other riders lag behind on a moving platform | [make-doors-and-lifts](../skills/make-doors-and-lifts/SKILL.md) |  |
| a sky show everyone watches at the same moment | [make-doors-and-lifts](../skills/make-doors-and-lifts/SKILL.md) | `runShow` (`altspacevr-kit/features`) |
| force a custom seat pose over the player's own preset pose | [make-grabbables-and-seats](../skills/make-grabbables-and-seats/SKILL.md) |  |
| a wall that stops thrown objects but lets players walk through | [make-grabbables-and-seats](../skills/make-grabbables-and-seats/SKILL.md) |  |
| things players can pick up and throw | [make-grabbables-and-seats](../skills/make-grabbables-and-seats/SKILL.md) |  |
| seats players sit on | [make-grabbables-and-seats](../skills/make-grabbables-and-seats/SKILL.md) |  |
| a mount rises every step | [make-grabbables-and-seats](../skills/make-grabbables-and-seats/SKILL.md) |  |
| hidden mount Animators spam warnings | [make-grabbables-and-seats](../skills/make-grabbables-and-seats/SKILL.md) |  |
| vehicles slide on low-grip surfaces | [make-grabbables-and-seats](../skills/make-grabbables-and-seats/SKILL.md) |  |
| a horse players can ride | [make-grabbables-and-seats](../skills/make-grabbables-and-seats/SKILL.md) | `wireMounts` (`altspacevr-kit/features`) |
| custom buttons to steer a cart | [make-grabbables-and-seats](../skills/make-grabbables-and-seats/SKILL.md) | `rebindControls` (`altspacevr-kit/features`) |
| a rider stuck after jumping off a horse | [make-grabbables-and-seats](../skills/make-grabbables-and-seats/SKILL.md) | `wireMounts` (`altspacevr-kit/features`) |
| players can't get out of a cart or its seat by jumping | [make-grabbables-and-seats](../skills/make-grabbables-and-seats/SKILL.md) | `rebindControls` (`altspacevr-kit/features`) |
| steer a cart with a wheel | [make-grabbables-and-seats](../skills/make-grabbables-and-seats/SKILL.md) | `wireSteeringWheels` (`altspacevr-kit/features`) |
| grab the wheel to drive | [make-grabbables-and-seats](../skills/make-grabbables-and-seats/SKILL.md) | `wireSteeringWheels` (`altspacevr-kit/features`) |
| only the player who spawned a horse may ride it | [make-grabbables-and-seats](../skills/make-grabbables-and-seats/SKILL.md) | `wireMounts` (`altspacevr-kit/features`) |
| grabbables assigned to one player with release and respawn | [make-grabbables-and-seats](../skills/make-grabbables-and-seats/SKILL.md) | `wireAssignedGrabbable` (`altspacevr-kit/features`) |
| fade to black when players teleport | [make-scene-transitions](../skills/make-scene-transitions/SKILL.md) | `travelVeil` (`altspacevr-kit/features`) |
| a portal to another area | [make-scene-transitions](../skills/make-scene-transitions/SKILL.md) | `wireAreaTravel` (`altspacevr-kit/features`) |
| a held object flies after me when I teleport | [make-scene-transitions](../skills/make-scene-transitions/SKILL.md) |  |
| port my VRChat world | [port-udon-behaviour](../skills/port-udon-behaviour/SKILL.md) |  |
| convert UdonSharp scripts | [port-udon-behaviour](../skills/port-udon-behaviour/SKILL.md) |  |
| a snippet other creators drop into their own worlds by its slug | [build-a-snippet](../skills/build-a-snippet/SKILL.md) |  |
| the buttons on my snippet's panel ignore the laser | [build-a-snippet](../skills/build-a-snippet/SKILL.md) |  |
| publish my snippet's tag and README on altvr.app | [build-a-snippet](../skills/build-a-snippet/SKILL.md) |  |
| players lose progress after a balance change | [share-state-and-sessions](../skills/share-state-and-sessions/SKILL.md) |  |
| the leaderboard views show different numbers | [share-state-and-sessions](../skills/share-state-and-sessions/SKILL.md) |  |
| show a menu only to the owner | [share-state-and-sessions](../skills/share-state-and-sessions/SKILL.md) | `wireVisibility` (`altspacevr-kit/features`) |
| an admin-only menu | [share-state-and-sessions](../skills/share-state-and-sessions/SKILL.md) | `wireVisibility` (`altspacevr-kit/features`) |
| my admin panel shows to everyone | [share-state-and-sessions](../skills/share-state-and-sessions/SKILL.md) | `wireVisibility` (`altspacevr-kit/features`) |
| save progress | [share-state-and-sessions](../skills/share-state-and-sessions/SKILL.md) | `scoreServer` (`altspacevr-kit/features`) |
| a VIP area only supporters can enter | [share-state-and-sessions](../skills/share-state-and-sessions/SKILL.md) | `wireAccess` (`altspacevr-kit/features`) |
| only paying members can use this | [share-state-and-sessions](../skills/share-state-and-sessions/SKILL.md) | `wireAccess` (`altspacevr-kit/features`) |
| a leaderboard players can't cheat | [share-state-and-sessions](../skills/share-state-and-sessions/SKILL.md) | `scoreServer` (`altspacevr-kit/features`) |
| coins players stake and win | [share-state-and-sessions](../skills/share-state-and-sessions/SKILL.md) | `creditLedger` (`altspacevr-kit/features`) |
| give players XP | [share-state-and-sessions](../skills/share-state-and-sessions/SKILL.md) | `wireXpRewards` (`altspacevr-kit/features`) |
| players can overwrite keys only the host should write | [share-state-and-sessions](../skills/share-state-and-sessions/SKILL.md) | `guardOwned` (`altspacevr-kit/net`) |
| a player presses a button and the host decides | [share-state-and-sessions](../skills/share-state-and-sessions/SKILL.md) | `wireRequests` (`altspacevr-kit/net`) |
| who runs the game when the host leaves | [share-state-and-sessions](../skills/share-state-and-sessions/SKILL.md) | `wireRoom` (`altspacevr-kit/net`) |
| cancellable multiplayer session readiness | [share-state-and-sessions](../skills/share-state-and-sessions/SKILL.md) | `waitForLocalSession` (`altspacevr-kit/sdk`) |
| reject stale session records | [share-state-and-sessions](../skills/share-state-and-sessions/SKILL.md) | `sessionPresent` (`altspacevr-kit/sdk`) |
| the page can't change an object attached to a player | [write-the-page-script](../skills/write-the-page-script/SKILL.md) |  |
| a nameplate that resizes to its text | [write-the-page-script](../skills/write-the-page-script/SKILL.md) |  |
| a timed event everyone sees | [write-the-page-script](../skills/write-the-page-script/SKILL.md) | `runSharedEvent` (`altspacevr-kit/features`) |
| a countdown that starts at the same time for everyone | [write-the-page-script](../skills/write-the-page-script/SKILL.md) | `timesSharedEvent` (`altspacevr-kit/net`) |
| show huge numbers like 12.5M or a billion | [write-the-page-script](../skills/write-the-page-script/SKILL.md) | `formatBigNumber` (`altspacevr-kit/math`) |
| say hello when someone joins | [write-the-page-script](../skills/write-the-page-script/SKILL.md) | `watchJoins` (`altspacevr-kit/features`) |
| a menu with buttons | [write-the-page-script](../skills/write-the-page-script/SKILL.md) | `menu` (`altspacevr-kit/ui`) |
| a button that does something when pressed | [write-the-page-script](../skills/write-the-page-script/SKILL.md) | `button` (`altspacevr-kit/ui`) |
| a settings panel with a slider | [write-the-page-script](../skills/write-the-page-script/SKILL.md) | `slider` (`altspacevr-kit/ui`) |
| an on and off switch in a panel | [write-the-page-script](../skills/write-the-page-script/SKILL.md) | `toggle` (`altspacevr-kit/ui`) |
| a panel that floats beside the player | [write-the-page-script](../skills/write-the-page-script/SKILL.md) | `floatingPanel` (`altspacevr-kit/ui`) |
| a menu that turns to face players around a spot | [write-the-page-script](../skills/write-the-page-script/SKILL.md) | `spotMenu` (`altspacevr-kit/ui`) |
| buttons in the radial menu | [write-the-page-script](../skills/write-the-page-script/SKILL.md) | `radialMenu` (`altspacevr-kit/ui`) |
| a scoreboard that shows live numbers | [write-the-page-script](../skills/write-the-page-script/SKILL.md) | `readout` (`altspacevr-kit/ui`) |
| a heading on a card that counts something | [write-the-page-script](../skills/write-the-page-script/SKILL.md) | `title` (`altspacevr-kit/ui`) |
| a card of choices that opens and closes | [write-the-page-script](../skills/write-the-page-script/SKILL.md) | `card` (`altspacevr-kit/ui`) |
| a shop with items to buy | [write-the-page-script](../skills/write-the-page-script/SKILL.md) | `offerCard` (`altspacevr-kit/ui`) |
| show what the player is holding | [write-the-page-script](../skills/write-the-page-script/SKILL.md) | `heldItemPanel` (`altspacevr-kit/ui`) |
| an info board with text that fits | [write-the-page-script](../skills/write-the-page-script/SKILL.md) | `board` (`altspacevr-kit/ui`) |
| long player names overflow the board | [write-the-page-script](../skills/write-the-page-script/SKILL.md) | `fitBoard` (`altspacevr-kit/ui`) |
| the words run into the board's painted frame | [write-the-page-script](../skills/write-the-page-script/SKILL.md) | `boardCanvas` (`altspacevr-kit/ui`) |
| a web page board with rows of cards | [write-the-page-script](../skills/write-the-page-script/SKILL.md) | `pageCardRow` (`altspacevr-kit/ui`) |
| menus in my world's own colours | [write-the-page-script](../skills/write-the-page-script/SKILL.md) | `themeWith` (`altspacevr-kit/ui`) |
| text in the player's language | [write-the-page-script](../skills/write-the-page-script/SKILL.md) | `pageWords` (`altspacevr-kit/ui`) |
| the game resets when the room was empty | [write-the-page-script](../skills/write-the-page-script/SKILL.md) | `wireAliveStamp` (`altspacevr-kit/net`) |
| players on different versions of the page in one room | [write-the-page-script](../skills/write-the-page-script/SKILL.md) | `wireBuilds` (`altspacevr-kit/net`) |
| pack shared state into a small record | [write-the-page-script](../skills/write-the-page-script/SKILL.md) | `packRecord` (`altspacevr-kit/net`) |
| late joiners see the game as it is now | [write-the-page-script](../skills/write-the-page-script/SKILL.md) | `wireSnapshots` (`altspacevr-kit/net`) |
| summon a panel in front that follows you and can be pinned | [write-the-page-script](../skills/write-the-page-script/SKILL.md) | `wireFollowingPanel` (`altspacevr-kit/features`) |
| accessible page sliders | [write-the-page-script](../skills/write-the-page-script/SKILL.md) | `pageSlider` (`altspacevr-kit/ui`) |
| playback transport controls with play pause next previous | [write-the-page-script](../skills/write-the-page-script/SKILL.md) | `pageTransport` (`altspacevr-kit/ui`) |
| buffer trigger-zone reports until the page listens | [write-the-page-script](../skills/write-the-page-script/SKILL.md) | `zoneReports` (`altspacevr-kit/sdk`) |
| a landing page when someone opens the world link in a browser | [make-a-landing-page](../skills/make-a-landing-page/SKILL.md) |  |
| a link preview card for the world on Discord | [make-a-landing-page](../skills/make-a-landing-page/SKILL.md) |  |
| players fall forever | [publish-a-world](../skills/publish-a-world/SKILL.md) |  |
| the world loads empty | [publish-a-world](../skills/publish-a-world/SKILL.md) |  |
| the scene doesn't load | [publish-a-world](../skills/publish-a-world/SKILL.md) |  |
| is the world ready to upload | [publish-a-world](../skills/publish-a-world/SKILL.md) |  |
| wrap it up so I can upload | [publish-a-world](../skills/publish-a-world/SKILL.md) |  |
| a board showing what's new in this version | [publish-a-world](../skills/publish-a-world/SKILL.md) | `versionBoard` (`altspacevr-kit/features`) |
| tell players in the room a new version is up | [publish-a-world](../skills/publish-a-world/SKILL.md) | `watchForUpdates` (`altspacevr-kit/net`) |
| release status display with update notices | [publish-a-world](../skills/publish-a-world/SKILL.md) | `releaseStatusDisplay` (`altspacevr-kit/features`) |
| try it in the editor's Play mode | [test-in-play-mode](../skills/test-in-play-mode/SKILL.md) |  |
| check this scene against the kit's rules | [test-in-play-mode](../skills/test-in-play-mode/SKILL.md) |  |
| a one-click Play-mode playground to tune movement feel | [test-in-play-mode](../skills/test-in-play-mode/SKILL.md) |  |
| test it on my Quest | [test-in-the-app](../skills/test-in-the-app/SKILL.md) |  |
| the agent should click around in the real app | [test-in-the-app](../skills/test-in-the-app/SKILL.md) |  |
| where is the app's log | [test-in-the-app](../skills/test-in-the-app/SKILL.md) |  |
| players see different things | [test-multiplayer-locally](../skills/test-multiplayer-locally/SKILL.md) |  |
| test with several players on one computer | [test-multiplayer-locally](../skills/test-multiplayer-locally/SKILL.md) |  |
