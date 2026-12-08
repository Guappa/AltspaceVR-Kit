---
name: onboard-a-new-creator
description: "Use first, when someone new to Unity or world building wants to make an Altspace world, or a machine has never built one: what to install and at which versions, starting the first world, connecting the services the creator chooses, and the check that it all works."
metadata:
  sdk-checked: "4.0.38"
  sdk-checked-on: "2026-12-08"
---

# Onboard a new creator

Set the creator up in order, check each step before the next, and explain new terms the first time they come up. Look up
current install steps for the creator's system yourself; this skill holds only what the kit requires. Ask once for
permission to install software, for the whole list.

## Ask first

- Their system, and which devices the world is for (assume Quest unless told otherwise).
- Which creation services they have accounts for (sound, 3D models, others); only those get set up.

## Dependencies

Everything the kit relies on.

| Tool | Needed for | Version | Check |
| --- | --- | --- | --- |
| Git | The world's history; installing the kit | any current | `git --version` |
| Node.js | The page script's build and checks; `npx altspacevr-kit-skills` | 22.18 or newer; 24 LTS recommended | `node --version` |
| Python | `tools/sound.py`, the Blender pipeline's helpers | 3.11 or newer | `python --version` |
| Python packages | `tools/requirements.txt` in the kit (`python -m pip install -r` it) | as listed | `python -c "import numpy"` |
| ffmpeg | Audio conversion in `sound.py` | any current | `ffmpeg -version` |
| uv | Starting MCP servers (Unity, Blender) | any current | `uv --version` |
| Unity Hub and the Unity editor | The world itself | exactly the editor version in [start-a-world](../start-a-world/SKILL.md), with **Android Build Support** (OpenJDK, Android SDK & NDK) for Quest and **Windows Build Support** | the Hub lists that editor with both modules |
| Blender | Building models from scripts | current LTS (5.1 or newer for Blender's own MCP server) | `blender --version` |
| GitHub CLI (optional) | The SDK docs check | any current | `gh --version` |

The creator signs in to Unity Hub themselves (a free Personal licence works) and opens Unity themselves; an agent never
launches the editor from a shell.

## Start the world

1. A new git repo with the kit's `template/` files at its root (`AGENTS.md`, `CLAUDE.md`, `.gitignore`), the world's
   name filled in.
2. A Unity project there from the Universal 3D (URP) template on the exact editor, with the SDK added as
   [start-a-world](../start-a-world/SKILL.md) says, and the kit's Unity tools from the same tag as the page's pin
   (Package Manager, git URL `https://github.com/<account>/AltspaceVR-Kit.git?path=/unity#vX.Y.Z`).
3. `page/` with the kit pinned to a release tag, then `npx altspacevr-kit-skills` there.
4. A first commit with no generated folders in it (`git status` shows no `Library/`).

## Services

Follow [set-up-creation-services](../set-up-creation-services/SKILL.md) for MCP for Unity (recommended for everyone)
and for each service the creator chose.

## First-run check

Report each line as passed or failed with what to do:

- Every tool in the table answers its check in a fresh terminal.
- With the world open in Unity, the agent reads the scene through MCP for Unity.
- The SDK's Builder checklist runs on the saved scene ([publish-a-world](../publish-a-world/SKILL.md)).
- The kit's skills are in `.agents/skills/`.
- Each chosen service passes its check.

Then suggest a small first goal (a room with a light, a seat and a door) and the skills it will use.

## SDK docs

The SDK's own pages are the source of truth for component fields, limits and APIs; read the page before relying on an API fact here.

- [getting-started/installation.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/getting-started/installation.md)
