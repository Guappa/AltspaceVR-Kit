# AltspaceVR-Kit

A creator kit for building worlds for the relaunched Altspace (SideQuest's Creator SDK) by talking to a coding agent.
It gives the world's page script a tested foundation, gives the agent the know-how to build in Unity and Blender, and
gives every world the same checks, so someone new to Unity can describe a world and have their agent build it.

It works with any agent that reads `AGENTS.md` and Agent Skills: Claude Code, Codex, Cursor, Gemini CLI, Copilot.

## What's included

| Part | What it is | Where |
| --- | --- | --- |
| Page package | TypeScript the world's page script imports: the SDK layer, shared state and hosting, UI panels and boards, shared features, maths. | `src/` ([tour](docs/page-package.md), [map](ARCHITECTURE.md)) |
| Skills | One skill per thing a creator wants to do: lighting, doors, seats, performance on Quest, testing in the app, publishing and more. | `skills/` ([index](AGENTS.md#skills)) |
| Unity tools | An editor package, as source: collider roles, placement and flicker scans, walkable reach, an unbaked-light build guard, page screens. | `unity/` |
| World template | A new world's `AGENTS.md`, `CLAUDE.md` and `.gitignore`. | `template/` |
| Checks | Lint, style, boot and duplicate checks and the CI a world copies, plus a daily SDK watch. | `checks/` |
| Tools | `sound.py`: sound effects and voices from ElevenLabs, levelled for Unity. | `tools/` |

The kit carries no SDK files and no assets: those keep their own terms and stay in the world that uses them.

## Requirements

Unity at the exact version the Creator SDK needs (with Android and Windows build support), Node.js 22.18 or newer,
Git, and a coding agent. Python, ffmpeg, uv and Blender are needed for the sound tool, the Blender pipeline and the
MCP servers. The [onboarding skill](skills/onboard-a-new-creator/SKILL.md) lists every version and how to check it.

## Quick start

Open a coding agent in an empty folder and ask it to follow this kit's onboarding skill:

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

2. The skills, copied into the world where agents look for them (again after every version move):

   ```sh
   npx altspacevr-kit-skills
   ```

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
