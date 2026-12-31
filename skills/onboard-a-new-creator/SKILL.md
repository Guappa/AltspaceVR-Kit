---
name: onboard-a-new-creator
description: "Use first, when someone new to Unity or world building wants to make an Altspace world, or a computer has never built one (set up this computer): what to install and at which versions, starting the first world, connecting the services the creator chooses, and the check that it all works. Also when the kit goes into a world already built without it: what the kit could replace in it, and what to leave."
metadata:
  category: "start"
  sdk-checked: "4.0.50"
  sdk-checked-on: "2026-12-25"
---

# Onboard a new creator

Set the creator up in order, check each step before the next, and explain new terms the first time they come up, in
the words of the SDK's [glossary](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/reference/glossary.md) so
they match the docs the creator will read. Look up
current install steps for the creator's system yourself; this skill holds only what the kit requires.

## Claude: use Claude Code

Other agents skip this. A Claude chat or Cowork doesn't load a world's hooks and rules the way Claude Code does, so set
up in Claude Code from the start. If you are Claude and your instructions don't say you are Claude Code, `CLAUDECODE` isn't
`1` in your shell, or the folder you work in isn't on the creator's computer (a cloud session), tell the creator so
before any setup and give them these steps:

1. Open Claude Code: the Code tab of the Claude desktop app, which needs no terminal
   ([Anthropic's guide](https://code.claude.com/docs/en/desktop-quickstart), with the plans it needs), or `claude` in a
   terminal ([install guide](https://code.claude.com/docs/en/quickstart)).
2. Choose a local session, not a cloud one, and open the world's folder: the one holding `page/` and `Assets/`. With no
   world yet, open a new empty folder.
3. Paste the kit's link there and ask again. Once the kit is installed in the world, start a fresh session in that folder.

If they would rather stay in the chat, help with advice and written steps, and say what only Claude Code can do.

## Ask first

- Their system, and which devices the world is for (assume Quest unless told otherwise).
- Which creation services they have accounts for (sound, 3D models, others); only those get set up.
- Whether they would rather wire graphs than write code: the SDK's
  [Getting Started with Graphs](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/visual-scripting/getting-started.md)
  is their first world's walkthrough then, and the page script waits until they want it.

## What to install

Check the required tools and the ones for the creator's chosen features first. List what's missing and why
it's needed. Ask once for the whole list, install only what the creator approves, then check again.

**Required for every world**

| Tool | Needed for | Version | Check |
| --- | --- | --- | --- |
| Git | The world's history; installing the kit | a current release | `git --version` |
| Node.js | The page script's build and checks; `npx --no altspacevr-kit-skills` | 22.18 or newer (the current LTS is best) | `node --version` |
| Unity Hub and the Unity editor | The world itself | as [start-a-world](../start-a-world/SKILL.md) names it | the Hub lists that editor with both build modules |
| A Unity bridge for the agent | The agent working in the editor | see [set-up-creation-services](../set-up-creation-services/SKILL.md) | the agent lists the open scene |

**Per feature: install only when the world uses it**

| Tool | Needed for | Version | Check |
| --- | --- | --- | --- |
| uv | When the chosen bridge or its install guide requires it | a current release | `uv --version` |
| Python and the kit's `tools/requirements.txt` | Generated sound (`sound.py`) | 3.11 or newer | `python -c "import numpy"` |
| ffmpeg | Generated sound | a current release | `ffmpeg -version` |
| Blender | Building models from scripts | the current LTS | `blender --version` |
| GitHub CLI | Opening issues and pull requests from the agent | a current release | `gh --version` |

An old Git still works; update it when the creator agrees.

The creator signs in to Unity Hub themselves (a free Personal licence works) and opens Unity themselves; an agent never
launches the interactive editor from a shell.

## Start the world

Before creating the Unity project, compare the SDK's
[installation guide](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/getting-started/installation.md)
with the editors Unity Hub lists. If the right one is missing, include it in the install request before starting:
a project made on another version may not load in the app, and an existing project on another version isn't the
place to start a new world.

1. A new git repo with the kit's `template/` files at its root (`AGENTS.md`, `CLAUDE.md`, `GEMINI.md`, `.gitignore`), the world's
   name filled in.
2. A Unity project there from the Universal 3D (URP) template on the exact editor, with the SDK added as
   [start-a-world](../start-a-world/SKILL.md) says, and the kit's Unity tools from the same tag as the page's pin
   (Package Manager, git URL `https://github.com/<account>/AltspaceVR-Kit.git?path=/unity#vX.Y.Z`).
3. `page/` with the kit pinned to a release tag, then `npx --no altspacevr-kit-skills` there (`--no` runs only that installed kit, never one fetched from the registry).
   Sync supplies the kit's `template/WebRoot/index.html` at `Assets/WebRoot/index.html` only if no page exists.
   Keep its bare `world-asset` on `<html>` so the scene loads
   ([page attributes](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/publishing.md#page-attributes));
   the kit's checks and Unity build guard enforce it. Existing pages are checked, never overwritten.
   Sync also supplies `template/page/build.mjs` when missing. Set the page's build script to `node build.mjs`, add
   `src/main.ts` and esbuild, and run it: the kit build stamps `script.js`. Follow WORLD.md's core rule for kit defaults.
4. A first commit with no generated folders in it (`git status` shows no `Library/`).

## Services

Follow [set-up-creation-services](../set-up-creation-services/SKILL.md) for the chosen Unity bridge and other services.
Keep an existing working bridge unless a required step needs a different capability. See
[drive-unity-with-mcp](../drive-unity-with-mcp/SKILL.md) for the differences.

## Already have a world?

A world is any Unity project with the Creator SDK, also one with no `page/` folder whose script sits inside
`Assets/WebRoot/index.html`. Give such a world a `page/` for the kit and leave its script where it is. The kit's build
writes `Assets/WebRoot/script.js`: where the world wrote that file by hand, don't build until that code has moved into
`page/src/`, and say so in its `AGENTS.md`.

Try the Kit on a disposable working copy first. Keep the existing Unity and SDK pins, assets, scene, page entry point,
and per-project AI connection. Compare the template with the project's agent instructions and merge what applies
instead of replacing those instructions, the package manifest, or ProjectSettings. Add the page dependency and sync
the skills and adapt the existing page build to call `buildPage` from `altspacevr-kit/build`, keeping its options.
Follow WORLD.md's core rule: the app's own feature first, the kit's where it adds something the world needs, and the
creator chooses. What the world already does with the app's own features stays as it is. Review the diff before adding the Unity tools.
Before adding the kit's Unity package, check for old copies of the kit's editor scripts: keeping both causes
CS0436 type conflicts and duplicate menu items. Compare any local edits, keep a recoverable copy and get approval
before removing duplicates. Open the working copy in its existing editor version, check the scene and any bridge
target, then run the saved-scene checklist.

## Offer what the kit has for it

Do this once for a world built without the kit: right after the kit goes in, or when the creator asks what the kit could
do for a world they already have. It only reads. Nothing changes until the creator picks.

1. Read the world's own page code whole, scripts inside `index.html` included, and its graphs and scene where you can
   reach them. List each thing it does itself, and say what you couldn't see.
2. Look each one up in What the kit already solves (`rules/WORLD.md`, synced as `RULES.md`) and its line under Kit
   features in `SKILL-INDEX.md`, then open the skill of each match. Compare what the creator's code handles with what the
   feature handles, not the names. Where the app's own feature does the job, that is the one to offer.
   Look hardest at what players share and who runs the room. Faults there stay hidden until several players meet a bad
   moment, and it is where the kit's code has been hardened most
   ([share-state-and-sessions](../share-state-and-sessions/SKILL.md), Who runs a game). Follow the creator's code through
   each of these: the page in charge freezes while its player is still in the room; a dropped connection comes back and
   two pages think they are in charge; a player joins before the values or the player list have arrived; two press at
   once; a press or a write gets lost; a device's clock is minutes off; the room was left empty halfway.
3. Give each a verdict:
   - **Worth switching:** their version has a fault or gap players can meet, you can point at it in their code, and the
     app's or the kit's closes it.
   - **Their choice:** theirs works, and switching leaves them less code to look after, or for syncing, code hardened for
     the cases above. Name what the kit's own docs still mark **Needs an app test**.
   - **Leave it:** nothing fits, it already uses the app's own feature or somebody's snippet, or theirs does more.

   Most of a working world is often Leave it. Having a kit feature for something is no reason to switch.
4. Show the creator a short list in plain words, the most useful first: what they built, what the app or the kit has for
   it, what they or their players would gain, and what it costs (work, testing again, saves or shared values that would
   change). Say what you would leave in one line, and what you only read and didn't see run. With nothing worth
   switching, say that in a sentence. Ask which they want, if any.
5. Write in the world's `AGENTS.md` that this was done, what they picked and what stays theirs, so no later session
   asks again.
6. Convert only what they picked, in the fresh session, one thing at a time with a commit each. Keep how it looks and
   plays, and players' saves. Take the old code out as the new goes in: two versions writing the same shared value
   fight. Test it with two players before the next one
   ([test-multiplayer-locally](../test-multiplayer-locally/SKILL.md)).

## First-run check

Report each applicable check as passed, failed or not tested. Say who checked it and give the next step for any
failure or gap. Skip optional tools the creator didn't choose.

- Each required or chosen tool answers its check (use a fresh terminal for commands).
- With the world open in Unity, the agent reads the intended scene through the chosen editor bridge.
- The SDK's Builder checklist runs on the saved scene ([publish-a-world](../publish-a-world/SKILL.md)).
- The page-attribute and spawn-floor checks pass ([publish-a-world](../publish-a-world/SKILL.md)); the arrival point has a solid floor.
- The kit's skills are in `.agents/skills/` and `.claude/skills/`, and the world's `AGENTS.md`, `CLAUDE.md` and
  `GEMINI.md` lead to `.agents/altspacevr-kit/RULES.md`.
- `npx --no altspacevr-kit-skills status` in `page/` names the kit, the skills' version and the hook wiring with no
  problem listed.
- Each chosen service passes its check.

Then end the setup by telling the creator to close this session and start a fresh one in the world root:
`cd <world> && claude` for Claude Code, `cd <world> && codex` for Codex. Both read skills, rules files and hooks from
the folder a session starts in, when it starts, so a session started elsewhere, or the one that just synced the kit,
works without some of them (Codex runs the world's hooks only once the folder is trusted and the hooks are reviewed in
`/hooks`). The new session opens with the kit's status line; a problem it names comes with its fix. Suggest a small
first goal for that session (a room with a light, a seat and a door) and the skills it will use.

## SDK docs

The SDK's own pages are the source of truth for component fields, limits and APIs; read the page before relying on an API fact here.

- [building-in-unity/publishing.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/publishing.md#page-attributes)
- [getting-started/installation.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/getting-started/installation.md)
- [reference/glossary.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/reference/glossary.md)
- [visual-scripting/getting-started.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/visual-scripting/getting-started.md)
