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
- Before writing any page feature, look in `SKILL-INDEX.md` (Kit features, Asked for): it says what the app has for it
  and what the kit's adds. Write the page's own only when neither fits, and say why.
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
- Interaction and games: add-bot-players, add-fire-v-player, author-creator-graphs, build-a-board-game, build-game-props-and-effects, capture-photos-and-recordings, make-an-inventory, make-doors-and-lifts, make-followers, make-grabbables-and-seats, make-hold-actions, make-parts-and-switches, make-scene-transitions, port-udon-behaviour, run-game-rounds
- Page script and multiplayer: build-a-snippet, share-state-and-sessions, write-the-page-script
- Testing and publishing: make-a-landing-page, publish-a-world, test-in-play-mode, test-in-the-app, test-multiplayer-locally
<!-- /skill-list -->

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
