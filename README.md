# AltspaceVR-Kit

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

Build worlds for the relaunched Altspace (SideQuest's Creator SDK) by talking to a coding agent. The kit gives the
agent what it needs to do the work well: how-to skills for Unity, Blender and the SDK, a tested foundation for the
world's page script, editor tools, and the checks every world runs.

**Status:** AltspaceVR-Kit is in active development before 1.0, with frequent updates. Pin a release tag, move to the
latest one often, and read the [changelog](CHANGELOG.md) when you do.

**Agent-first:** an agent does the building, and the kit is written for it to read. Running one usually means a
subscription with its AI provider; a local model you run yourself works too, if it can follow long instructions and
use tools.

**Who it's for:** anyone building an Altspace world with an agent, including people who have never opened Unity. Any
agent that reads `AGENTS.md` and Agent Skills works: Claude Code, Codex, Cursor, Gemini CLI, Copilot.

**What works out of the box:** the skills, the world template and the page package. MCP for Unity runs every Unity
skill, including the kit's checks that run C# in the editor; Creator Works MCP covers scene work and the SDK's Visual
Scripting, and the agent hands the C#-only steps to the creator. A fresh machine usually lacks Node.js and a few other tools; the onboarding skill checks
what is there and installs what is missing, so a short install list is the normal first step, not a problem.

**Safe to try:** everything is readable source under the MIT licence. The kit's scripts only copy its skills into a
world's own folder, its Unity tools are editor-only, and nothing calls home.

## What's included

| Part | What it is | Where |
| --- | --- | --- |
| Page package | TypeScript the world's page script imports: the SDK layer, shared state and hosting, UI panels and boards, shared features, maths. | `src/` ([tour](docs/page-package.md), [map](ARCHITECTURE.md)) |
| Skills | One skill per thing a creator wants to do: lighting, doors, seats, performance on Quest, testing in the app, publishing and more. | `skills/` ([index](AGENTS.md#skills)) |
| Unity tools | An editor package, as source: collider roles, placement and flicker scans, what script graphs cost a frame, walkable reach, an unbaked-light build guard, page screens, the scene export of marked objects to the page. | `unity/` |
| World template | A new world's `AGENTS.md`, `CLAUDE.md`, `GEMINI.md` and `.gitignore`. | `template/` |
| Checks | Lint, style, boot and duplicate checks and the CI a world copies, plus a daily SDK watch. | `checks/` |
| Tools | `sound.py`: sound effects and voices from ElevenLabs, levelled for Unity. | `tools/` |

The kit carries no SDK files and no assets: those keep their own terms and stay in the world that uses them.

## Requirements

Unity at the exact version the Creator SDK needs (with Android and Windows build support), Node.js 22.18 or newer,
Git, and a coding agent (usually a provider subscription, or a capable local model). Python, ffmpeg, uv and Blender are needed for the sound tool, the Blender pipeline and the
MCP servers. The [onboarding skill](skills/onboard-a-new-creator/SKILL.md) lists every version and how to check it.

## Quick start

Open a coding agent in an empty folder and ask it to follow this kit's onboarding skill. With Claude, use Claude Code (the
Code tab of the Claude desktop app, or `claude` in a terminal), not a normal chat: a chat can advise, but the kit's
skills, rules and hooks load only in Claude Code, opened in the world's folder.

> Build me an Altspace world with AltspaceVR-Kit. Follow
> https://github.com/Guappa/AltspaceVR-Kit/blob/main/skills/onboard-a-new-creator/SKILL.md

It installs what's missing, starts the world from the template, connects to Unity and the services you choose, and
checks that it all works. Then describe what you want to build.

## Install in a world

Pick the newest tag from the [releases](https://github.com/Guappa/AltspaceVR-Kit/tags) and use it for all three:

1. The page package, in the world's `page/`:

   ```sh
   npm install altspacevr-kit@git+https://github.com/Guappa/AltspaceVR-Kit.git#vX.Y.Z
   ```

2. The skills, copied into the world where agents look for them (again after every version move), run in `page/`;
   `--no` runs only the kit installed there, never a package of that name fetched from the registry:

   ```sh
   npx --no altspacevr-kit-skills
   ```

   It also wires the kit's hooks for Claude Code and Codex. Then start a fresh agent session in the world root
   (`cd <world> && claude` or `cd <world> && codex`): agents load skills, rules and hooks only when a session starts
   there. `npx --no altspacevr-kit-skills status` shows what loaded.

3. The Unity tools, in Unity's Package Manager > Add package from git URL:

   ```
   https://github.com/Guappa/AltspaceVR-Kit.git?path=/unity#vX.Y.Z
   ```

## Use

- Import from the page package by area: `altspacevr-kit/sdk`, `net`, `ui`, `features`, `math`. The
  [tour](docs/page-package.md) has examples and the lines a world's own checks take from the kit.
- Agents read the world's `AGENTS.md` and the synced skills; each skill links the SDK docs pages it relies on.
- Run the world's checks from `page/` with `npm run check`; its CI starts from `checks/world-checks.yml`.

## Contributing, security and licence

- [CONTRIBUTING.md](CONTRIBUTING.md): proposing a fix or a skill, the checks a pull request passes, the skill rules.
- [SECURITY.md](SECURITY.md): reporting a vulnerability privately.
- [MIT licence](LICENSE).
