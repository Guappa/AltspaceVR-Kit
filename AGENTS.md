# AltspaceVR-Kit

> The creator kit for Altspace worlds: the page package every world's script stands on, the skills an agent follows to build a world in Unity and Blender, the checks every world runs and a template for new worlds.

## Start here

- New to building worlds, or on a machine that has never built one: follow
  [skills/onboard-a-new-creator/SKILL.md](skills/onboard-a-new-creator/SKILL.md).
- Working inside a world: that world's own `AGENTS.md` (copied from [template/](template/)) holds its rules, and the
  kit's skills are synced into it.

## What's in the kit

| Path | What |
| --- | --- |
| `src/` | The page package a world's script imports (`altspacevr-kit/math`, `sdk`, `net`, `ui`, `features`). Tour: [docs/page-package.md](docs/page-package.md); map: [ARCHITECTURE.md](ARCHITECTURE.md). |
| `checks/` | The checks and CI a world runs: Biome base, style rules, boot check, jscpd, SDK watch, the world CI workflow. |
| `skills/<name>/SKILL.md` | One skill per thing a creator wants to do, in the Agent Skills format. |
| `template/` | A new world's `AGENTS.md`, `CLAUDE.md` and `.gitignore`, and `score-server/`, the server a world copies for leaderboards and saves players can't fake. |
| `unity/` | A Unity package of editor tools, as source (`AltspaceVRKit.*`): collider roles, walkable reach, the placement and flicker scans, a build guard against unbaked lights, an opt-in scene report against the kit's rules, page screens, the scene export of marked objects to the page, the environment graph that fades a world's look, snowfall that follows each player, the XP rewards holder; shaders (`Shaders/`): the environment coat include and a lit shader that uses it; a Bakery sample for static shadow casters. |
| `tools/` | Creation tools a world runs (`sound.py`: ElevenLabs effects and voices, levelled for Unity). |
| `llms.txt` | A flat index of the kit for any agent. |

## Using the kit in a world

- Pin a release tag in the world's `page/` ([docs/page-package.md](docs/page-package.md), Using it from a world, has the lines).
- Add the Unity tools from the same tag in the world's Package Manager (Add package from git URL):
  `https://github.com/<account>/AltspaceVR-Kit.git?path=/unity#vX.Y.Z`, the path before the tag.
- After installing, and after every pin move, run `npx --no altspacevr-kit-skills` in `page/`: it copies that tag's skills into
  the world's `.agents/skills/` and `.claude/skills/`, and the kit's rules for every world into
  `.agents/altspacevr-kit/RULES.md`, linking each skill to the installed SDK's own docs where the world has them.
  `npx --no -- altspacevr-kit-skills --check` fails when the page's kit, the synced skills and the Unity package disagree.
  `--no` runs only the kit installed in `page/`, never a package of that name fetched from the registry, and `--` keeps
  npm from taking the flags after it as its own.
- The world's CI calls the kit's reusable workflows at the pinned tag (`checks/world-checks.yml`, `checks/sdk-watch.yml`).
- A skill links the SDK pages its API facts come from and says which SDK version it was checked against; read the
  linked page before relying on an API fact.
- Code a world needs that the kit doesn't carry (a game's rules) is the world's own.

## Skills

<!-- skills -->
### Getting started

| Skill | Read it when |
| --- | --- |
| [drive-unity-with-mcp](skills/drive-unity-with-mcp/SKILL.md) | Use when an agent inspects, edits or tests a Unity project through MCP for Unity or Creator Works MCP: check the project, choose supported tools, recover a pending or timed-out command without running it twice, and keep the editor from hanging: checks that only read, one call at a time, long work time-sliced or headless, batched asset writes, and keeping Editor.log. |
| [onboard-a-new-creator](skills/onboard-a-new-creator/SKILL.md) | Use first, when someone new to Unity or world building wants to make an Altspace world, or a machine has never built one: what to install and at which versions, starting the first world, connecting the services the creator chooses, and the check that it all works. |
| [set-up-creation-services](skills/set-up-creation-services/SKILL.md) | Use when a creator starts out or a task needs a service the agent can't reach yet: Unity editor control, a Blender MCP server, generated sound (ElevenLabs) or generated 3D models (Tripo). Says what the kit needs from each, where the provider's own setup guide is, and how to check the service answers. |
| [start-a-world](skills/start-a-world/SKILL.md) | Use when creating a new Altspace world or checking the platform's hard limits: Unity version, SDK registry, URP, layers, upload rules, Quest budgets, object-id limits. |
| [stay-current-with-the-sdk](skills/stay-current-with-the-sdk/SKILL.md) | Use at the start of a working session, before a build, or when the user pastes an SDK changelog: read the SDK docs, check for updates and, on the creator's yes, bump this world's SDK pin. |

### Building the world

| Skill | Read it when |
| --- | --- |
| [build-a-large-world](skills/build-a-large-world/SKILL.md) | Use when a world is bigger than a few hundred metres, or wants a ready-made feature (a video player, a leaderboard, a jukebox) without writing script: the SDK's large-world support and snippets. |
| [build-a-low-poly-landscape](skills/build-a-low-poly-landscape/SKILL.md) | Use when making an outdoor world or landscape: big simple faces, mesas, paths and props for detail, and the sky, fog, far scenery, far clipping plane and shadows outdoors; mesh ground or Terrain, scatter budgets, impostors and wayfinding (landmarks, paths and light that lead the eye). |
| [configure-world-settings](skills/configure-world-settings/SKILL.md) | Use when a world needs settings that live on altvr.app rather than in Unity or the page: zones, player physics, whether scripts may move players, and anti-cheat for signed changes. |
| [design-for-comfort-and-access](skills/design-for-comfort-and-access/SKILL.md) | Use when designing how a world feels and who can use it: comfort and motion sickness (slopes, stair layout, walls, ceilings, rides; stair colliders are in generate-geometry), accessibility (seated players, one-handed play, colour-blind players, text contrast, captions and subtitles, hit targets), spawn and arrival, wayfinding from the arrival point, and safety and moderation by design. Holds the comfort pass a test run checks against. |
| [generate-geometry](skills/generate-geometry/SKILL.md) | Use when building a world's shell, rooms, stairs or terrain from code, or setting up stair and step colliders players walk: generated meshes, welded built-in forms, a generated skeleton with props as assets, texture families and trim sheets, and depth offset for printed marks. |
| [keep-players-in-bounds](skills/keep-players-in-bounds/SKILL.md) | Use when players must not leave an area, fall off the map or teleport where they shouldn't. |
| [place-furniture-and-props](skills/place-furniture-and-props/SKILL.md) | Use when furnishing a room or placing props and scenery players can touch: placement, seats, solidity, real-world plausibility and standard dimensions, and a modular grid with pivot conventions. |
| [show-the-outdoors-through-windows](skills/show-the-outdoors-through-windows/SKILL.md) | Use when an indoor world shows an outside view through windows: skyboxes, backdrops, snow and keeping it cheap. |

### Models and assets

| Skill | Read it when |
| --- | --- |
| [build-characters](skills/build-characters/SKILL.md) | Use when making a character or creature: modelling, rigging, poses, animation, colliders a hand stops at, skinning and animation cost, and checking it against its reference. |
| [build-inventory-objects](skills/build-inventory-objects/SKILL.md) | Use when making a player inventory object (a prefab built in the SDK's Builder): its versions for each safety level, physics, animation, see-through bodies, and objects that find and read each other (link tags). |
| [generate-models](skills/generate-models/SKILL.md) | Use when generating 3D models from text or images (Tripo and similar) and preparing them for a world. |
| [import-assets](skills/import-assets/SKILL.md) | Use when bringing third-party or downloaded models, textures and packs into a world: where they live, what stays out of git, and import settings. Sound files are in make-sounds. |
| [use-the-blender-pipeline](skills/use-the-blender-pipeline/SKILL.md) | Use when modelling in Blender for a world: running Blender from scripts, modelling to the kit's rules (real-world forms, welded built-ins, triangle budgets), checking a model, weighted normals on hard surfaces, and exporting FBX to Unity at the right scale. |

### Lighting

| Skill | Read it when |
| --- | --- |
| [light-a-world](skills/light-a-world/SKILL.md) | Use when lighting a world: baked and realtime lights, the per-object light limit on Quest, light probes for moving and small things, Bakery settings in code, baking, lightmap resolution, reflection probes, light the page tints or dims per player (start colours in the scene, tint zones), and soft glows from lit or backlit objects (TV ambilight or backlight, screen glow, backlit signs and panels, LED strips and coves, glowing frames). Also probe layout, light leaks, checking a bake, albedo ranges, and flicker or strobe limits for comfort. |
| [switch-the-world-look](skills/switch-the-world-look/SKILL.md) | Use when a world changes its whole look in play: named presets (day, night, winter, a party) the room fades between, one-shot effects for an event (fireworks, confetti), who may switch (the owner, named players, players the owner grants, a schedule by time of day or date), the stock environment graph that fades fog, ambient, sun, global shader values, the sky and particles, the shader coat (snow on upward faces, wet, tint, glow) a world's own shaders take, night for a baked world by tinting its baked light, and snowfall that follows each player. Also what a look can't reach (players' own objects and avatars) and its Quest budgets. |

### Sound

| Skill | Read it when |
| --- | --- |
| [make-sounds](skills/make-sounds/SKILL.md) | Use when a world needs sound effects, music, voices or ambience: generating them with ElevenLabs and sending numbered previews, levels and loudness, replacing or importing a sound, import settings and what playback costs on Quest; rolloff curves, a world's own mixer (ducking, snapshots per area), variation pools, voice priority, ambience beds and sounds players can locate. |

### Performance

| Skill | Read it when |
| --- | --- |
| [build-for-each-device](skills/build-for-each-device/SKILL.md) | Use when a world must look right and fit on every device: a Quest version by default with an optional richer PC version from the same scene, the SDK's BS and Mobile shaders, mirrors, Gaussian splats, the Quest 2 and Quest 3 platform filter, the Builder's checks (leftover APV data, the Bundle Analyzer) and the bundle size limit. |
| [cull-what-cannot-be-seen](skills/cull-what-cannot-be-seen/SKILL.md) | Use when a world has rooms or areas hidden from each other: occlusion culling (and Unity deprecating its baked form), occluder settings outdoors, and drawing only what can be seen from where the player stands. |
| [find-visual-glitches](skills/find-visual-glitches/SKILL.md) | Use when checking a scene for z-fighting, flicker or ground the player can see through, or comparing views against stored visual baselines after a change (an optimization, a rebake, a regenerated area). |
| [measure-performance](skills/measure-performance/SKILL.md) | Use before and after adding content, to see what limits a frame and measure its cost in the editor. |
| [optimize-meshes-and-materials](skills/optimize-meshes-and-materials/SKILL.md) | Use when a world adds props or materials, or the Builder warns about its budget: merging, colliders, probes for tiny props, decimation, cheap shaders, vertex channels, texture compression, texel density and Read/Write, and lightmaps. |

### Interaction and games

| Skill | Read it when |
| --- | --- |
| [add-fire-v-player](skills/add-fire-v-player/SKILL.md) | Use when a world wants a shared YouTube player, a playlist players vote on, or karaoke: getting Fire-V-Player, the community player many worlds use, and setting it up from its own guide; what trips an agent up with it (placing it by its settings, not its GameObject, one per world, script-tag examples versus the snippet, second screens, a room that keeps its playlist, its log); keeping any YouTube screen playing on Quest (retries, a fallback) and what an always-on browser costs. |
| [build-a-board-game](skills/build-a-board-game/SKILL.md) | Use when adding a table or arcade game: a board game such as chess (pieces, rules, turns, shared state), seated players taking turns with a deadline at several tables, each hosted by its own players, hidden hands dealt by a server or sealed by the table's host, or machines players claim and play while everyone watches (deterministic sessions, 2D circle physics, a drop-and-merge template, runs a score server replays). |
| [build-game-props-and-effects](skills/build-game-props-and-effects/SKILL.md) | Use when a game needs aimed props, things players build during play, a transition for every visible change of state (Animator states, particle effects ending, tints), shots and hit effects, or pools of enemies and particles and what they cost. |
| [capture-photos-and-recordings](skills/capture-photos-and-recordings/SKILL.md) | Use when a world takes photos or recordings of players, offers a photo spot, or shows players' photos on a wall, board or gallery (a photo board, a hall of fame): the SDK's photo and recording calls and its Photo Wall. |
| [make-doors-and-lifts](skills/make-doors-and-lifts/SKILL.md) | Use when adding doors players open, lifts that carry them, or rides and shows everyone sees at the same moment (a tour past scenery, a sky show), including a ride that stays comfortable (constant speed, a cage, a fade for long drops, the world moving past a rider who stands still). |
| [make-grabbables-and-seats](skills/make-grabbables-and-seats/SKILL.md) | Use when adding objects players pick up and throw, seats they sit in, or mounts and vehicles one player rides and drives (a horse, a cart, a boat): the prefab, its drive graph and the page's rider lock and controls. |
| [make-scene-transitions](skills/make-scene-transitions/SKILL.md) | Use when players travel between areas or worlds: fades to black, loading covers and indicators, travel effects and walk-through portals. |
| [port-udon-behaviour](skills/port-udon-behaviour/SKILL.md) | Use when moving Udon, UdonSharp or other existing Unity behaviour to Altspace: preserve authored values, choose supported Creator SDK equivalents, and verify events, ownership and late joins separately. |

### Page script and multiplayer

| Skill | Read it when |
| --- | --- |
| [share-state-and-sessions](skills/share-state-and-sessions/SKILL.md) | Use when a world shares more than a simple game: keys only the owner may write, an owner-only admin panel, room-admin tools or tools for players the owner grants, hidden from everyone else (and from a private instance's creator), server-run matches, private instances and room info, world state every instance shares, XP rewards, files a world saves, leaderboards and saves players can't fake (a score server of the world's own), play credits with stakes and payouts, secrets the server deals each player, a clock every player agrees on, verifying who hosts, keeping bots out, or limiting how fast each player's requests are served. |
| [write-the-page-script](skills/write-the-page-script/SKILL.md) | Use when writing a world's page script (index.html / script.js, the BS API): shared state, trigger zones, player controls, words in the player's language and what the page can reach. |

### Testing and publishing

| Skill | Read it when |
| --- | --- |
| [publish-a-world](skills/publish-a-world/SKILL.md) | Use before building or uploading a world: Builder checklist, baked-light checks, asset uploads on altvr.app, caching, choosing the right target world, and the pre-release gate a release passes first. |
| [test-in-play-mode](skills/test-in-play-mode/SKILL.md) | Use when testing a world in the Unity editor's Play mode: the page running in the editor, Visual Scripting graphs, scene checks (the kit's scene report, a kit rules check, accepting a finding) and what Play mode can't show. For the real app see test-in-the-app; for several players see test-multiplayer-locally. |
| [test-in-the-app](skills/test-in-the-app/SKILL.md) | Use when a world must be tested where Play mode can't reach it: in the real Windows or Quest app, driven by an agent through the app's own MCP server (move, look, click, grab, read state and snapshots), with QA hooks in the page and the app's log. |
| [test-multiplayer-locally](skills/test-multiplayer-locally/SKILL.md) | Use when testing what players share (synced objects and ownership, one-shots, space and user state, seats and attachments, late joiners) with up to four players on one computer in the Unity editor, before publishing: a test matrix of who acts when, and testing under lag and packet loss. |

<!-- /skills -->
