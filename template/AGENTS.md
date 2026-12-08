# <World name>

> An Altspace world built with AltspaceVR-Kit: a Unity project plus a page script, made by prompting a coding agent.

Every agent (Claude Code, Codex, Cursor, Gemini CLI, Copilot) reads this file. Read
`.agents/altspacevr-kit/RULES.md` next: the kit's rules for every world, synced from the pinned kit, with how to use its
skills. This file adds only what this world needs.

## First run

If the creator is new to Unity or world building, or this machine has never built a world, follow the
`onboard-a-new-creator` skill from the start: it installs the tools, starts the world and checks everything works. If
the skills aren't synced yet, read it from the kit: `skills/onboard-a-new-creator/SKILL.md` in the AltspaceVR-Kit repo.

Otherwise:

1. Copy the kit's `template/` into the new world's repo root (this file, `CLAUDE.md`, `.gitignore`).
2. In `page/`, pin the kit to a tag and install it:
   `npm install altspacevr-kit@git+https://github.com/<account>/AltspaceVR-Kit.git#vX.Y.Z`.
3. Sync the kit's skills into this repo: in `page/`, run `npx altspacevr-kit-skills` (again after every kit pin bump).
4. Set up the creation services the world will use (Unity, Blender, sound, models): follow the
   `set-up-creation-services` skill.
5. Read the `start-a-world` skill before creating the Unity project.

## This world

Style target, world-only rules, third-party asset sources (pack, where it came from, path) and restore steps go here.
