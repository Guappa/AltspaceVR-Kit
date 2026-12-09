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
| `template/` | A new world's `AGENTS.md`, `CLAUDE.md` and `.gitignore`. |
| `unity/` | A Unity package of editor tools, as source (`AltspaceVRKit.*`): collider roles, walkable reach, the placement and flicker scans, a build guard against unbaked lights, page screens; a Bakery sample for static shadow casters. |
| `tools/` | Creation tools a world runs (`sound.py`: ElevenLabs effects and voices, levelled for Unity). |
| `llms.txt` | A flat index of the kit for any agent. |

## Using the kit in a world

- Pin a release tag in the world's `page/` ([docs/page-package.md](docs/page-package.md), Using it from a world, has the lines).
- Add the Unity tools from the same tag in the world's Package Manager (Add package from git URL):
  `https://github.com/<account>/AltspaceVR-Kit.git?path=/unity#vX.Y.Z`, the path before the tag.
- After installing, and after every pin move, run `npx altspacevr-kit-skills` in `page/`: it copies that tag's skills into
  the world's `.agents/skills/` and `.claude/skills/`, and the kit's rules for every world into
  `.agents/altspacevr-kit/RULES.md`, linking each skill to the installed SDK's own docs where the world has them.
  `npx altspacevr-kit-skills --check` fails when the page's kit, the synced skills and the Unity package disagree.
- The world's CI calls the kit's reusable workflows at the pinned tag (`checks/world-checks.yml`, `checks/sdk-watch.yml`).
- A skill links the SDK pages its API facts come from and says which SDK version it was checked against; read the
  linked page before relying on an API fact.
- Code a world needs that the kit doesn't carry (a game's rules) is the world's own.

## Skills

<!-- skills -->
| Skill | Read it when |
| --- | --- |
| [add-fire-v-player](skills/add-fire-v-player/SKILL.md) | Use when a world wants a shared YouTube player, a playlist players vote on, or karaoke: getting Fire-V-Player, the community player many worlds use, and setting it up from its own guide. |
| [bake-lighting](skills/bake-lighting/SKILL.md) | Use when lighting a world: lights, light probes for moving and small things, Bakery settings in code, baking, lightmap resolution and reflection probes. |
| [block-out-a-concept](skills/block-out-a-concept/SKILL.md) | Use before building a new world or area in Unity: agree its layout and look with the creator through a code-built three.js blockout rendered headless to eye-level views, plans and an overview. |
| [build-a-board-game](skills/build-a-board-game/SKILL.md) | Use when adding a table game such as chess: pieces, rules, turns and shared state. |
| [build-a-large-world](skills/build-a-large-world/SKILL.md) | Use when a world is bigger than a few hundred metres, or wants a ready-made feature (a video player, a leaderboard, a jukebox) without writing script: the SDK's large-world support and snippets. |
| [build-a-low-poly-landscape](skills/build-a-low-poly-landscape/SKILL.md) | Use when making an outdoor low-poly landscape: big simple faces, mesas, paths and props for detail. |
| [build-characters](skills/build-characters/SKILL.md) | Use when making a character or creature: modelling, rigging, poses, animation and checking it against its reference. |
| [build-for-each-device](skills/build-for-each-device/SKILL.md) | Use when a world must look right and fit on every device: the SDK's BS and Mobile shaders, mirrors, Gaussian splats, the Quest 2 and Quest 3 platform filter, the Builder's checks (leftover APV data, the Bundle Analyzer) and the bundle size limit. |
| [build-game-props-and-effects](skills/build-game-props-and-effects/SKILL.md) | Use when a game needs aimed props, things players build during play, or shots and hit effects. |
| [build-inventory-objects](skills/build-inventory-objects/SKILL.md) | Use when making a player inventory object (a prefab built with the Inventory Builder): allowed components, physics, animation and see-through bodies. |
| [capture-photos-and-recordings](skills/capture-photos-and-recordings/SKILL.md) | Use when a world takes photos or recordings of players, or offers a photo spot: the SDK's photo and recording calls. |
| [configure-world-settings](skills/configure-world-settings/SKILL.md) | Use when a world needs settings that live on altvr.app rather than in Unity or the page: zones, player physics, whether scripts may move players, and anti-cheat for signed changes. |
| [cull-what-cannot-be-seen](skills/cull-what-cannot-be-seen/SKILL.md) | Use when a world has rooms or areas hidden from each other: occlusion culling and drawing only what can be seen from where the player stands. |
| [drive-unity-with-mcp](skills/drive-unity-with-mcp/SKILL.md) | Use when an agent inspects, edits or tests a Unity project through MCP for Unity or Creator Works MCP: check the project, choose supported tools, and recover a pending command without running it twice. |
| [find-visual-glitches](skills/find-visual-glitches/SKILL.md) | Use when checking a scene for z-fighting, flicker or ground the player can see through. |
| [generate-geometry](skills/generate-geometry/SKILL.md) | Use when building a world's shell, rooms or terrain from code: generated meshes, welded built-in forms, a generated skeleton with props as assets. |
| [generate-models](skills/generate-models/SKILL.md) | Use when generating 3D models from text or images (Tripo and similar) and preparing them for a world. |
| [generate-sounds](skills/generate-sounds/SKILL.md) | Use when a world needs sound effects, music or voices: generating them with ElevenLabs and sending numbered previews. |
| [import-assets](skills/import-assets/SKILL.md) | Use when bringing third-party or downloaded assets into a world: where they live, what stays out of git, and import settings. |
| [keep-players-in-bounds](skills/keep-players-in-bounds/SKILL.md) | Use when players must not leave an area, fall off the map or teleport where they shouldn't. |
| [make-doors-and-lifts](skills/make-doors-and-lifts/SKILL.md) | Use when adding doors players open or lifts that carry them. |
| [make-grabbables-and-seats](skills/make-grabbables-and-seats/SKILL.md) | Use when adding objects players pick up and throw, or seats they sit in. |
| [make-scene-transitions](skills/make-scene-transitions/SKILL.md) | Use when players travel between areas or worlds: fades, loading covers and travel effects. |
| [measure-performance](skills/measure-performance/SKILL.md) | Use before and after adding content, to see what limits a frame and measure its cost in the editor. |
| [onboard-a-new-creator](skills/onboard-a-new-creator/SKILL.md) | Use first, when someone new to Unity or world building wants to make an Altspace world, or a machine has never built one: what to install and at which versions, starting the first world, connecting the services the creator chooses, and the check that it all works. |
| [optimize-lights-effects-and-audio](skills/optimize-lights-effects-and-audio/SKILL.md) | Use when a world adds realtime lights, a large outdoor view, many animated enemies, particles or audio, and must still hold frame rate on Quest. |
| [optimize-meshes-and-materials](skills/optimize-meshes-and-materials/SKILL.md) | Use when a world adds props or materials, or the Builder warns about its budget: merging, colliders, probes for tiny props, decimation, cheap shaders, textures and lightmaps. |
| [place-furniture-and-props](skills/place-furniture-and-props/SKILL.md) | Use when furnishing a room or placing props and scenery players can touch: placement, seats, solidity and real-world plausibility. |
| [port-udon-behaviour](skills/port-udon-behaviour/SKILL.md) | Use when moving Udon, UdonSharp or other existing Unity behaviour to Altspace: preserve authored values, choose supported Creator SDK equivalents, and verify events, ownership and late joins separately. |
| [publish-a-world](skills/publish-a-world/SKILL.md) | Use before building or uploading a world: Builder checklist, baked-light checks, asset uploads on altvr.app, caching and choosing the right target world. |
| [set-up-creation-services](skills/set-up-creation-services/SKILL.md) | Use when a creator starts out or a task needs a service the agent can't reach yet: Unity editor control, a Blender MCP server, generated sound (ElevenLabs) or generated 3D models (Tripo). Says what the kit needs from each, where the provider's own setup guide is, and how to check the service answers. |
| [share-state-and-sessions](skills/share-state-and-sessions/SKILL.md) | Use when a world shares more than a simple game: keys only the owner may write, server-run matches, private instances and room info, files a world saves, a clock every player agrees on, verifying who hosts, or keeping bots out. |
| [show-the-outdoors-through-windows](skills/show-the-outdoors-through-windows/SKILL.md) | Use when an indoor world shows an outside view through windows: skyboxes, backdrops, snow and keeping it cheap. |
| [start-a-world](skills/start-a-world/SKILL.md) | Use when creating a new Altspace world, or a template world players clone and decorate in the in-game editor, or checking the platform's hard limits: Unity version, SDK registry, URP, layers, upload rules, Quest budgets, object-id limits. |
| [stay-current-with-the-sdk](skills/stay-current-with-the-sdk/SKILL.md) | Use at the start of a working session, before a build, or when the user pastes an SDK changelog: read the SDK docs, check for updates and bump every world's pin. |
| [test-in-play-mode](skills/test-in-play-mode/SKILL.md) | Use when testing a world in the Unity editor's Play mode: the page running in the editor, Visual Scripting graphs, scene checks and what Play mode can't show. For the real app see test-in-the-app; for several players see test-multiplayer-locally. |
| [test-in-the-app](skills/test-in-the-app/SKILL.md) | Use when a world must be tested where Play mode can't reach it: in the real Windows or Quest app, driven by an agent through the app's own MCP server (move, look, click, grab, read state and snapshots), with QA hooks in the page and the app's log. |
| [test-multiplayer-locally](skills/test-multiplayer-locally/SKILL.md) | Use when testing what players share (synced objects and ownership, one-shots, space and user state, seats and attachments, late joiners) with up to four players on one computer in the Unity editor, before publishing. |
| [use-the-blender-pipeline](skills/use-the-blender-pipeline/SKILL.md) | Use when modelling in Blender for a world: running Blender from scripts, modelling to the kit's rules (real-world forms, welded built-ins, triangle budgets), checking a model and exporting FBX to Unity. |
| [write-the-page-script](skills/write-the-page-script/SKILL.md) | Use when writing a world's page script (index.html / script.js, the BS API): shared state, trigger zones, player controls and what the page can reach. |
<!-- /skills -->
