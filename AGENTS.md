# AltspaceVR-Kit

> The creator kit for Altspace worlds: the page package every world's script stands on, the skills an agent follows to build a world in Unity and Blender, the checks every world runs and a template for new worlds.

<!-- agent-steps -->
## No world here

When this folder is the kit's own repository (it holds `skills/` and `rules/WORLD.md`) and the creator asks for
something to build rather than a change to the kit:

1. Before anything else, open every skill whose line in [rules/SKILL-INDEX.md](rules/SKILL-INDEX.md) matches the ask,
   and follow the core rule in [rules/WORLD.md](rules/WORLD.md). The skills link the SDK's docs on GitHub; read the
   pages they link, as there is no local copy of the SDK here.
2. Tell the creator there is no world here, so nothing can be placed in a scene, built or uploaded from this session.
3. Make what the skills say can be made without Unity (models, page code, graph steps, settings), and write the steps
   left for Unity in plain words for someone who doesn't code.
4. Offer to set up a world with them ([onboard-a-new-creator](skills/onboard-a-new-creator/SKILL.md)), so the next
   session works inside it.

## If you are an agent given this link

Do these in order, whichever agent you are. Every step is reading files, plus commands where you can run them.

1. Only if you are Claude; any other agent goes to step 2. Check that you are Claude Code, working in a folder on the
   creator's computer. You are when your own instructions say you are Claude Code, `CLAUDECODE` is `1` in your shell, and
   that folder is the creator's own. A chat or Cowork is not Claude Code, even when it can run code or open files. If any
   of the three is missing or you can't tell, say this to the creator before anything else, in your own plain words: this
   conversation can give advice, but the kit works properly only in Claude Code, opened in the world's folder, where its
   skills, rules and hooks load and Claude can reach Unity. Then give them the way there
   ([onboard-a-new-creator](skills/onboard-a-new-creator/SKILL.md), Claude: use Claude Code). If they would rather stay,
   go to step 8.
2. Find the world. If the folder you work in already holds one (a Unity project with the Creator SDK, with or without a
   `page/` folder), use it and merge the kit into its own agent instructions rather than replacing them
   ([onboard-a-new-creator](skills/onboard-a-new-creator/SKILL.md), Already have a world?). Otherwise start one by
   following [onboard-a-new-creator](skills/onboard-a-new-creator/SKILL.md) from the top.
3. Install the kit in the world's `page/` at the newest release tag of this repository, and use the same tag for the
   Unity tools: `npm install altspacevr-kit@git+https://github.com/<account>/AltspaceVR-Kit.git#vX.Y.Z`, with the
   account and tag from the link you were given.
4. In `page/`, run `npx --no altspacevr-kit-skills` (again after every pin move). It copies the skills into
   `.agents/skills/` and `.claude/skills/`, the world rules and skill index into `.agents/altspacevr-kit/RULES.md`,
   adds an `AGENTS.md`, `CLAUDE.md` and `GEMINI.md` that point at those rules where the world has none, and wires the
   kit's hooks for Claude Code (`.claude/settings.json`) and Codex (`.codex/hooks.json`), merged with the world's own.
5. If the world was built before the kit went in, compare what it built itself with what the app and the kit have, and
   offer the creator what is worth switching ([onboard-a-new-creator](skills/onboard-a-new-creator/SKILL.md), Offer what
   the kit has for it). Change nothing they didn't pick.
6. Tell the creator to start a fresh session in the world root before building anything: `cd <world> && claude` or
   `cd <world> && codex`. Agents read skills, rules files and hooks from the folder a session starts in, when it
   starts, so this session, which synced the kit partway through, and any session started in a parent folder, run
   without some of them.
7. In that session, read `.agents/altspacevr-kit/RULES.md` whole. The hooks open each session with a status line to
   show the creator; without hooks, run `npx --no altspacevr-kit-skills status` in `page/` and show its line instead.
   Before every task, open each skill whose index line or Asked for row matches it (the index links each skill's
   file). Follow the core rule in `rules/WORLD.md`: the app's own feature first, the kit's where it adds something the
   world needs, saying what you use and how it works; the creator chooses. Build on it or around it where it falls
   short, and offer a generic GitHub issue with no personal or world-specific details.
8. No shell, only this link (a chat, a project that reads the repository)? Read [rules/WORLD.md](rules/WORLD.md) and
   [rules/SKILL-INDEX.md](rules/SKILL-INDEX.md) here, open each matching `skills/<name>/SKILL.md` straight from this
   repository, and give the creator steps 3 and 4 to run.
<!-- /agent-steps -->

## Start here

- A solved world-agnostic warning or error that can be detected mechanically becomes a kit check with a test.
  New audits are optional reports, never build gates; agents run them as `rules/WORLD.md` requires.
- This file is the one source of the kit's agent instructions; `CLAUDE.md`, `GEMINI.md` and
  `.github/copilot-instructions.md` only point here.
- Working inside a world: that world's own `AGENTS.md` (copied from [template/](template/)) holds its rules, and the
  kit's skills are synced into it.

## What's in the kit

| Path | What |
| --- | --- |
| `src/` | The page package a world's script imports (`altspacevr-kit/math`, `sdk`, `net`, `ui`, `features`). Tour: [docs/page-package.md](docs/page-package.md); map: [ARCHITECTURE.md](ARCHITECTURE.md). |
| `build/` | The page build a world's `build.mjs` calls (`altspacevr-kit/build`): esbuild with the kit's defaults, readable unless the bundle outgrows a threshold. |
| `checks/` | The checks and CI a world runs: Biome base, style rules, boot check, jscpd, SDK watch, the world CI workflow. |
| `skills/<name>/SKILL.md` | One skill per thing a creator wants to do, in the Agent Skills format. |
| `template/` | A new world's `AGENTS.md`, `CLAUDE.md`, `GEMINI.md` and `.gitignore`, and `score-server/`, the server a world copies for leaderboards and saves players can't fake, and `area-files/`, a Cloudflare host for areas loaded on demand. |
| `unity/` | A Unity package of editor tools, as source (`AltspaceVRKit.*`): collider roles, walkable reach, the placement and flicker scans, what script graphs cost a frame, a build guard against unbaked lights, an opt-in scene report against the kit's rules, page screens, the scene export of marked objects to the page, the environment graph that fades a world's look, snowfall that follows each player, reflections that follow the player's room, wardrobes that fit clothes to any avatar, the XP rewards holder; shaders (`Shaders/`): the environment coat include and a lit shader that uses it, and a deep box behind a flat panel; a Bakery sample for static shadow casters. |
| `tools/` | Creation tools a world runs (`sound.py`: ElevenLabs effects and voices, levelled for Unity). |
| `llms.txt` | A flat index of the kit for any agent. |

## Using the kit in a world

- Pin a release tag in the world's `page/` ([docs/page-package.md](docs/page-package.md), Using it from a world, has the lines).
- Add the Unity tools from the same tag in the world's Package Manager (Add package from git URL):
  `https://github.com/<account>/AltspaceVR-Kit.git?path=/unity#vX.Y.Z`, the path before the tag.
- After installing, and after every pin move, run `npx --no altspacevr-kit-skills` in `page/`: it copies that tag's skills into
  the world's `.agents/skills/` and `.claude/skills/`, and the kit's rules for every world into
  `.agents/altspacevr-kit/RULES.md`, linking each skill to the installed SDK's own docs where the world has them. A
  world missing `AGENTS.md`, `CLAUDE.md` or `GEMINI.md` gets the template's, which point at those rules; a world's own
  is left as it is, and named when it never mentions the rules.
  The sync also wires the kit's skill hooks for Claude Code and Codex ([docs/page-package.md](docs/page-package.md), Using
  it from a world, says what they add and how to turn them off); `npx --no altspacevr-kit-skills status` shows what
  loaded.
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
| [drive-unity-with-mcp](skills/drive-unity-with-mcp/SKILL.md) | Use when an agent inspects, edits or tests a Unity project through MCP for Unity or Creator Works MCP: check the project, choose supported tools, recover a pending or timed-out command without running it twice, and keep the editor from hanging: checks that only read, one call at a time, long work time-sliced or headless, batched asset writes, and keeping Editor.log. Also when an MCP call timed out, the editor freezes, a check changes model imports, or GetComponent returns null but AddComponent never runs. |
| [onboard-a-new-creator](skills/onboard-a-new-creator/SKILL.md) | Use first, when someone new to Unity or world building wants to make an Altspace world, or a computer has never built one (set up this computer): what to install and at which versions, starting the first world, connecting the services the creator chooses, and the check that it all works. Also when the kit goes into a world already built without it: what the kit could replace in it, and what to leave. |
| [set-up-creation-services](skills/set-up-creation-services/SKILL.md) | Use when a creator starts out or a task needs a service the agent can't reach yet: Unity editor control, a Blender MCP server, generated sound (ElevenLabs), generated 3D models (Tripo) or generated images. Says what the kit needs from each, where the provider's own setup guide is, and how to check the service answers. Also when the agent can't reach one of them. |
| [start-a-world](skills/start-a-world/SKILL.md) | Use when creating a new Altspace world (an empty world project) or checking the platform's hard limits: Unity version, SDK registry, URP, layers, upload rules, Quest budgets, object-id limits. Also when a page file 404s once the world is published (web files in a subfolder). |
| [stay-current-with-the-sdk](skills/stay-current-with-the-sdk/SKILL.md) | Use at the start of a working session, before a build, or when the user pastes an SDK changelog: read the SDK docs, check for a newer SDK and, on the creator's yes, bump this world's SDK pin. Also when finding a component without a bridge, checking which SDK package is installed, comparing sources with the same version or checking registry scopes for a custom install. |

### Building the world

| Skill | Read it when |
| --- | --- |
| [build-a-landscape](skills/build-a-landscape/SKILL.md) | Use when making an outdoor world or landscape: picking its style first (low-poly, stylised or realistic), hills and mesas, paths, trees, rocks and scattered props, and the sky, fog, far scenery, far clipping plane and shadows outdoors; mesh ground or Terrain, scatter budgets, impostors and wayfinding (landmarks, paths and light that lead the eye). Also when the horizon looks cut off or empty. |
| [build-a-large-world](skills/build-a-large-world/SKILL.md) | Use when a world is bigger than a few hundred metres (a map several kilometres across), loads and unloads rooms on demand, or replaces an area without reloading the world. Also when an asset snippet (bs-snippet) says loaded but the landing isn't solid, or a host must support HTTP range requests (206) for a .bee file. Covers ready-made features (a video player, a leaderboard, a jukebox) added without writing script. |
| [configure-world-settings](skills/configure-world-settings/SKILL.md) | Use when a world needs settings that live on altvr.app rather than in Unity or the page: zones, player physics (how high players jump, how fast they walk, gravity), player size (make players tiny or giant), ice players slide on, whether scripts may move players, and anti-cheat for signed changes (stop players cheating by changing values). |
| [design-for-comfort-and-access](skills/design-for-comfort-and-access/SKILL.md) | Use when designing how a world feels and who can use it: comfort and motion sickness (players feel sick, slopes, stair layout, walls, ceilings, rides; stair colliders are in generate-geometry), controls that work in VR and on PC (what a desktop player presses instead of a gesture), accessibility (make it work for seated and one-handed players, colour-blind players, text contrast, captions and subtitles, hit targets), spawn and arrival, wayfinding from the arrival point, and safety and moderation by design. Holds the comfort settings each player chooses (snap turning, steady flashing) and the comfort pass a test run checks against. |
| [generate-geometry](skills/generate-geometry/SKILL.md) | Use when building a world's shell, rooms, stairs or terrain from code, or setting up stair and step colliders players walk (players trip on the stairs or bump their heads on a spiral stair): generated meshes, lightmap UVs on a rebuilt mesh (blade-shaped scratches across it), welded built-in forms, a generated skeleton with props as assets, texture families and trim sheets, and depth offset for printed marks. Also when a generator overwrote a change, undid an edit, or needs to stop replacing hand edits. |
| [keep-players-in-bounds](skills/keep-players-in-bounds/SKILL.md) | Use when players must not leave an area, walk out of the play area, fall off the map or teleport where they shouldn't: guards that send them back to the spawn. |
| [place-furniture-and-props](skills/place-furniture-and-props/SKILL.md) | Use when furnishing a room or placing props and scenery players can touch: placement, seats, solidity, real-world plausibility and standard dimensions (a chair or table the wrong size), and a modular grid with pivot conventions. |
| [show-the-outdoors-through-windows](skills/show-the-outdoors-through-windows/SKILL.md) | Use when an indoor world shows an outside view through windows (what players see out the window): skyboxes, backdrops, snow and keeping it cheap. Also when a flat panel should look deep: a tunnel, shaft or room behind a thin arcade cabinet, screen, picture frame or floor hatch, with things moving inside (a depth shader, interior mapping, a fake 3D box, an infinity mirror). |

### Models and assets

| Skill | Read it when |
| --- | --- |
| [build-characters](skills/build-characters/SKILL.md) | Use when making a character or creature: modelling, rigging, poses, animation, colliders a hand stops at, skinning and animation cost, and checking it against its reference. Asked as: a creature that walks around, an NPC, a pet. |
| [build-inventory-objects](skills/build-inventory-objects/SKILL.md) | Use when making an item players keep in their inventory, a player inventory object (a prefab built in the SDK's Builder), shared by every player by default: its versions for each safety level, physics, animation, a sound when it's pressed and particles when it hits something, a toy that reacts when shaken (a snow globe), see-through bodies, light and snow inside a small glass body, looks that hold at Safe (an item that turns white, faint or seamed there), glass that warps what is behind it, hollow shells a player stands inside (a hamster ball, a cage), a slow floaty bounce, and objects that find and read each other (link tags). |
| [check-custom-avatars](skills/check-custom-avatars/SKILL.md) | Use when checking a wearable custom avatar prefab before upload. Also when the Avatars tab is missing, Builder suggests a pickup collider, gaze or blinking looks wrong, accessories differ between variants, or another player can't see my avatar, hat or effects. |
| [generate-images](skills/generate-images/SKILL.md) | Use when a creator wants a picture made by an AI image tool: a world's card and header images, a logo or sign, a poster or painting, a texture, concept art, or an edit of a generated picture. Runs whichever tool the creator already has from the command line (Codex, Antigravity, Grok Build, an image API) and covers what each costs, prompts and reference screenshots, transparent backgrounds, adding the name as its own layer, and checking the result. Asked as: generate an image, make a thumbnail for my world, have Codex or Antigravity draw it. |
| [generate-models](skills/generate-models/SKILL.md) | Use when generating 3D models from a text prompt or a picture (Tripo and similar) and preparing them for a world. |
| [import-assets](skills/import-assets/SKILL.md) | Use when bringing third-party or downloaded models, textures and packs into a world: where they live, what stays out of git, and import settings. Sound files are in make-sounds. Asked as: an asset pack the creator downloaded, where bought models go. |
| [use-the-blender-pipeline](skills/use-the-blender-pipeline/SKILL.md) | Use when modelling in Blender for a world: running Blender from scripts, modelling to the kit's rules (real-world forms, welded built-ins, triangle budgets), checking a model, weighted normals on hard surfaces, and exporting FBX to Unity at the right scale. Asked as: model a detailed prop in Blender, the FBX comes in at the wrong scale. |

### Lighting

| Skill | Read it when |
| --- | --- |
| [light-a-wall-from-a-video](skills/light-a-wall-from-a-video/SKILL.md) | Use when the glow round a TV or video screen should follow the colours of the video that is playing (a live ambilight, bias lighting that changes with the picture): the browser's live texture handed to the scene, a small averaged map of the picture, and a shader that draws the light as one even strip. Also when such a glow flickers with subtitles or credits, shows separate blobs instead of an even strip, is too strong, stays dark beside black bars or ends in a hard line. A backlight of one fixed colour is baked instead: light-a-world. |
| [light-a-world](skills/light-a-world/SKILL.md) | Use when lighting a world or a room is too dark after baking: baked and realtime lights, the per-object light limit on Quest, light probes for moving and small things, Bakery settings in code, baking, lightmap resolution, reflection probes (a box probe fitted to each room, outdoors with or without box projection; a shiny floor that reflects the sky indoors, glass or a mirror showing another room or the outdoors), light the page tints or dims per player (start colours in the scene, tint zones), and soft glows from lit or backlit objects or an object that glows itself (a TV that glows behind it, a fixed backlight, backlit signs and panels, LED strips and coves, glowing frames). Also shadows that don't match their objects or stay where something used to stand, probe layout, light leaks, checking a bake, albedo ranges, flicker or strobe limits for comfort, and patchy shading after taking an object out of the bake. |
| [switch-the-world-look](skills/switch-the-world-look/SKILL.md) | Use when a world changes its whole look in play: named presets (day, night, winter, a party), a season and weather changer other systems subscribe to, season or weather changed events with current state for late joiners, one-shot effects (fireworks, confetti), who may switch (owner, named players, owner grants, schedules by time or date), the environment graph fading fog, ambient, sun, global shader values, sky and particles, the shader coat (snow on upward faces, wet, tint, glow), night for a baked world by tinting its baked light, and snowfall that follows each player. Also what a look can't reach (players' own objects and avatars) and its Quest budgets. |

### Sound

| Skill | Read it when |
| --- | --- |
| [make-sounds](skills/make-sounds/SKILL.md) | Use when a world needs sound effects (footsteps, doors), music, voices or ambience: generating with ElevenLabs and sending previews, loudness, comfortable volumes for music, ambience and effects (the world is too loud or too quiet), a sound settings panel where each player turns sounds up, down or off, replacing or importing sound, rolloff, mixers, ducking, voice priority and Quest cost. Also a music player with a playlist, shuffled tracks and crossfades; mute named sound groups for everyone; sound variation with a shuffle bag, minimum gaps and cooldowns so cues never overlap or repeat too soon; ambience placed along paths or around areas or objects, normalized overlapping emitters and blending between areas; players' voices, such as a stage or podium the whole room hears (a megaphone area) and an echo on voices in a cave or church; an equaliser or audio visualiser that moves to the music. Also when players hear different random sounds for the same event. |

### Performance

| Skill | Read it when |
| --- | --- |
| [build-for-each-device](skills/build-for-each-device/SKILL.md) | Use when a world must look right and fit on every device: a Quest version by default with an optional richer PC version from the same scene, the SDK's BS and Mobile shaders, mirrors, Gaussian splats, the platform filter and its lighter version for older headsets, the Builder's checks (leftover APV data, the Bundle Analyzer) and the bundle size limit. Also when it looks different on Quest and PC, or the bundle is too big to upload. |
| [cull-what-cannot-be-seen](skills/cull-what-cannot-be-seen/SKILL.md) | Use when a world has rooms or areas hidden from each other: occlusion culling (and Unity deprecating its baked form), occluder settings outdoors, and drawing only what can be seen from where the player stands. Also when rooms the player can't see still cost frames. |
| [find-visual-glitches](skills/find-visual-glitches/SKILL.md) | Use when checking a scene for z-fighting (surfaces that flicker where they overlap), ground the player can see through or near-black vertex colours that turn white with Unlit/TextureVertexColor. Also when comparing views against stored visual baselines after a change (an optimization, a rebake, a regenerated area). |
| [measure-performance](skills/measure-performance/SKILL.md) | Use before and after adding content, to see what limits a frame and measure its cost in the editor. Asked as: the world stutters or drops frames on Quest, what makes the frame rate drop. |
| [optimize-meshes-and-materials](skills/optimize-meshes-and-materials/SKILL.md) | Use when a world adds props or materials, or the Builder warns about its budget: merging, colliders, probes for tiny props, decimation, cheap shaders, vertex channels, texture compression, texel density and Read/Write, and lightmaps. Also when there are too many draw calls or batches, SetPass calls are high, textures are too big, or sunlit colours wash out pale. |

### Interaction and games

| Skill | Read it when |
| --- | --- |
| [add-bot-players](skills/add-bot-players/SKILL.md) | Use when a world needs bots, computer-run players that act by rules the creator writes: bots that fill empty places in a match, opponents or teammates for a player alone, villagers with a day of their own, animals that wander and flee, guards who react to what they see. Covers which player's page runs them, what happens when that player leaves, how often a bot thinks, what it can see, sending it anywhere, and making room as people join. Asked as: AI bots, computer players, NPCs that decide for themselves. |
| [add-fire-v-player](skills/add-fire-v-player/SKILL.md) | Use when a world wants a shared YouTube player everyone watches together (videos, a movie night), a playlist players vote on, or a karaoke night: getting Fire-V-Player, the community player many worlds use, and setting it up from its own guide; what trips an agent up with it (placing it by its settings, not its GameObject, one per world, script-tag examples versus the snippet, second screens, a room that keeps its playlist, its log); keeping any YouTube screen playing on Quest (retries, a fallback) and what an always-on browser costs. |
| [author-creator-graphs](skills/author-creator-graphs/SKILL.md) | Use when asked to build, debug or profile a Unity Visual Scripting graph: a button affects the wrong object, an event never fires, a node is unresolved or a port is missing. Also when many graphs together cost frame time: let graphs rest while no player is near. Trace control and values on the right instance. |
| [build-a-board-game](skills/build-a-board-game/SKILL.md) | Use when adding a table or arcade game: a board game such as chess (pieces, rules, turns, shared state), seated players taking turns with a deadline at several tables, each hosted by its own players, hidden hands dealt by a server or sealed by the table's host, or machines players claim and play while everyone watches (deterministic sessions, 2D circle physics, a drop-and-merge template, runs a score server replays). Asked as: a chess or card table, an arcade machine, a match others watch. |
| [build-game-props-and-effects](skills/build-game-props-and-effects/SKILL.md) | Use when a game needs aimed props, things players build during play, a transition for every visible change of state (Animator states, particle effects ending, tints), shots and hit effects, holding a player still in a pose for a moment (freeze tag, a stun, knocked out, caught), or pools of enemies and particles and what they cost. Asked as: a blaster or bow that shoots, hit effects, waves of enemies. |
| [capture-photos-and-recordings](skills/capture-photos-and-recordings/SKILL.md) | Use when a world takes photos or recordings of players, offers a photo spot or photo booth, or shows players' photos on a wall, board or gallery (a photo board, a hall of fame): the SDK's photo and recording calls and its Photo Wall. |
| [dress-avatars](skills/dress-avatars/SKILL.md) | Use when a world lets players put on clothes over whatever avatar they wear: a wardrobe, changing room, costume or uniform with jackets, shirts, trousers, coats and hats that bend with the body and fit tall, short, slim and large avatars. Covers hanging a skinned garment on a player's joints, sizing it to each avatar, looser and tighter buttons for weight and thick clothes, hats with room for hair, and the wearer's own copy in the mirror. Also when a shirt pokes through a jacket, sleeves come away from the arms in your own mirror but look right to others, clothes twist or stay one size on every avatar, or a world should hide what an avatar already wears. |
| [make-an-inventory](skills/make-an-inventory/SKILL.md) | Use when players carry, collect, use, equip, trade or drop things in a world or game: a backpack, bag, hotbar or equipment slots, chests and ground items, stackable items, consumables such as potions and ammo, a wallet with several currencies, item categories and carry limits, a shop with limited stock, selling back to a merchant, stalls where players sell to each other, or a collection kept between visits. Also when two players both get the same item, items double or vanish after a trade, a used item is used twice, or a dropped item isn't there for late joiners. Asked as: an inventory system for my game, pick up and drop weapons, open a chest with loot inside, wear a hat from the backpack. |
| [make-doors-and-lifts](skills/make-doors-and-lifts/SKILL.md) | Use when adding doors players open, lifts and elevators that carry them between floors, moving platforms they stand on (a deck, a moving floor, a turntable), or rides and shows everyone sees at the same moment (a tour past scenery, a sky show), including a ride that stays comfortable (constant speed, a cage, a fade for long drops, the world moving past a rider who stands still). Also when other riders lag behind on a moving platform, or trail it on other players' screens. |
| [make-followers](skills/make-followers/SKILL.md) | Use when something finds its own way to a target and follows it: a pet that keeps by its owner, an enemy that chases the nearest player, a guide that leads players round, a guard on patrol, a delivery robot. Covers walking on a NavMesh in step for everyone, choosing the target, what reaching it means, and doors and obstacles in its way. |
| [make-grabbables-and-seats](skills/make-grabbables-and-seats/SKILL.md) | Use when adding objects players pick up and throw, a wall that stops thrown objects but not avatars, grabbables locked or assigned to one player with grab, release and respawn, seats they sit in (a seat pose forced on everyone over the player's own sitting pose), or mounts and vehicles one player rides and drives (a horse, a cart, a boat): the prefab, its drive graph, a steering wheel the rider grabs and turns, and the page rider lock and controls. Also a mount that rises every step, hidden Animators spamming warnings, and vehicles sliding on low-grip surfaces. Asked as: a horse to ride, custom buttons to steer a cart, steer with a wheel. |
| [make-hold-actions](skills/make-hold-actions/SKILL.md) | Use when players hold a button near a thing for a few seconds to complete an action while a progress bar fills: revive a teammate, repair a generator, capture a flag, open a crate, disarm or plant a device, charge something up. Also when a hold must stop as the player walks away or is hit, or a player can't keep a button held. |
| [make-parts-and-switches](skills/make-parts-and-switches/SKILL.md) | Use when players open, pull, turn or switch things: parts that move between set positions (a drawer, lid, cupboard, hatch, lever, valve or bridge) with things inside that show once they open; a thing that takes several tries or a wait before it opens (a stuck hatch, a lock, a safe, a machine that warms up) and shuts again by itself; and a switch that changes a whole area some seconds later and can be changed back (lights, water, power, an alarm). |
| [make-scene-transitions](skills/make-scene-transitions/SKILL.md) | Use when players travel between areas or worlds: fades to black, loading covers and indicators, travel effects and walk-through portals. Also when a teleport leaves a held object behind, or it flies after the player and drags them into a wall, or far-apart areas should switch off while the player is elsewhere. Asked as: fade to black when players teleport, a portal to another area. |
| [port-udon-behaviour](skills/port-udon-behaviour/SKILL.md) | Use when moving a VRChat world, Udon, UdonSharp or other existing Unity behaviour to Altspace: preserve authored values, choose supported Creator SDK equivalents, and verify events, ownership and late joins separately. |
| [run-game-rounds](skills/run-game-rounds/SKILL.md) | Use when a world plays in rounds: players join, teams or roles are dealt (secret roles or open teams), players are put out, a side wins and the next round opens. Also when a round stalls with only spectators left. Covers random picks that come out the same for everyone (loot spots, spawn points, a map or event each round), and separate places for the lobby, teams and eliminated players so they can't talk to each other. Asked as: deal teams at random, a hidden role only its player sees, move eliminated players to a lobby. |

### Page script and multiplayer

| Skill | Read it when |
| --- | --- |
| [build-a-snippet](skills/build-a-snippet/SKILL.md) | Use when building a snippet: a ready-made feature other creators drop into their own worlds by its slug on altvr.app (a <bs-snippet> tag), not a feature of one world. Covers the snippet's script and asset bundle, its tag settings and gizmos, hosting the script and bundles and cache busting, buttons in a snippet's 3D panel that ignore the laser or mouse, a panel that vanishes for good, admin tools, live votes and quizzes, a pop-up that follows the player, a guide wall and info page, a demo world, testing, releasing, the snippet's README and tag description, and promo screenshots. |
| [share-state-and-sessions](skills/share-state-and-sessions/SKILL.md) | Use when a world shares more than a simple game: cancellable multiplayer session readiness and stale session records; keys only the owner may write; owner-only admin panels (an admin panel that shows to everyone), room-admin tools and players the owner grants; server-run matches, private instances, world state, XP rewards, saved progress kept through a balance change, a save refused before the first award, a device backup of saves, world files, leaderboards whose views show the same numbers, saves players can't cheat or fake, play credits or coins staked and won, server-dealt secrets, VIP areas, supporters-only content and paying members; a clock every player agrees on, a shared game without a host (players clean, dig or build something together), who runs the game, takes over when the host leaves, a player press the host decides on, keeping bots out and limiting each player request rate; seeing where players give up or get bored. |
| [write-the-page-script](skills/write-the-page-script/SKILL.md) | Use when writing a world page script and what players press, read or share: shared state packed into records, late joiners, game resets after an empty room, players on different page versions, timed events everyone sees and countdowns, hello on joining, buffered trigger-zone reports, keys and buttons the app already uses, objects attached to a player the page can't change; menus, buttons, settings sliders, on and off switches, floating panels, summon a panel in front that follows you, pin or dismiss it, spot menus facing players, radial buttons, cards opening and closing, headings, a shop with items to buy, show what the player is holding, huge numbers like 12.5M or a billion, scoreboards, info boards and text that fits (long names, painted frames, web page boards with rows of cards), accessible page sliders and playback transport controls (play, pause, next, previous), nameplates resizing to text, menus in world colours, words in the player language, and what the page can reach. |

### Testing and publishing

| Skill | Read it when |
| --- | --- |
| [make-a-landing-page](skills/make-a-landing-page/SKILL.md) | Use when a world's page address should show a landing page in an ordinary browser (a website for the world, what people see when they open its link): a page hidden inside the app so the world's boards are untouched, link previews for Discord and search, a header player for the page's tracks with play, pause, next and mute, and a picture gallery with a lightbox. |
| [publish-a-world](skills/publish-a-world/SKILL.md) | Use before building or uploading a world (is it ready to upload, wrap it up so I can upload): Builder checklist, baked-light checks, asset uploads on altvr.app, caching, choosing the target world and the pre-release gate. Also when players fall forever, the world loads empty or the scene does not load: world-asset and spawn-floor checks. Also a board showing what is new in this version (patch notes), release status display, update notices and telling players in the room a new version is up. |
| [test-in-play-mode](skills/test-in-play-mode/SKILL.md) | Use when testing a world in the Unity editor's Play mode: the page running in the editor, Visual Scripting graphs, scene checks (the kit's scene report, a kit rules check, accepting a finding), a one-click playground to tune movement feel and what Play mode can't show. For the real app see test-in-the-app; for several players see test-multiplayer-locally. |
| [test-in-the-app](skills/test-in-the-app/SKILL.md) | Use when a world must be tested where Play mode can't reach it (testing on a Quest), or a catalogue loads but playback stays disconnected. Test in the real Windows or Quest app, driven by an agent through the app's own MCP server (move, look, click, grab, read state and snapshots), with QA hooks in the page and the app's log. |
| [test-multiplayer-locally](skills/test-multiplayer-locally/SKILL.md) | Use when players see different things, an observer sees the same action twice or a one-shot effect is missing after an item swap. Test what happens when a player joins a full match or a waiting player cannot join when a slot opens. Test what players share (synced objects and ownership, one-shots, space and user state, seats and attachments, late joiners) with up to four players on one computer in the Unity editor before publishing: who acts when, under lag and packet loss. |

<!-- /skills -->
