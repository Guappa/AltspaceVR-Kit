# <World name>

> An Altspace world built with AltspaceVR-Kit: a Unity project plus a page script, made by prompting a coding agent.

Every agent (Claude Code, Codex, Cursor, Gemini CLI, Copilot) reads this file. It holds the rules for this world; the
how-to for each task lives in the kit's skills.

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

## Skills

The kit's skills sit in `.agents/skills/<name>/SKILL.md` (and a copy in `.claude/skills/`). Each starts with a one-line
description of when to read it. Before any task, list them and read every skill whose description matches the task.
They are synced from the pinned kit and git-ignored; this world's own skills sit beside them and are tracked.

A skill keeps the method; the SDK's docs keep the API facts. Before relying on a component field, limit, layer rule or
API from a skill, read the SDK page it links under `## SDK docs`: the docs win where they disagree with the skill, unless
the skill says it measured the app doing otherwise. A skill checked against an older SDK than the installed one (its
`sdk-checked`) may be behind.

## Definition of done

Work is done only when it is built into the scene, the SDK build checklist passes on the saved world scene
(`start-a-world` and `publish-a-world` say how), the world's checks pass, and screenshots from the creator's own angles
have been shown. Until then call it queued or not built yet.

## Rules

- The creator starts Unity. Never launch the editor from a shell.
- Bake lighting only with the creator's yes, once per batch of changes, never between requests.
- Show the creator every visual change as pictures.
- Confirm with the creator before every upload, and give every player-visible upload short plain-words patch notes.
- Every world holds the headset's frame rate on every headset, Quest 2 included, with savings no player notices.
- Built-in elements are one continuous form welded into walls and ceiling, never stacked or butted pieces. Only real
  seams (piping, stitching) show. Things look like real life: real objects, real edges and joins.
- Bought or downloaded assets stay in this world under `Assets/ThirdParty/`, never in a personal asset library: they
  aren't ours to share.
- Nothing a tool regenerates is committed; `.gitignore` lists them. Add a new kind of generated file to it the moment
  it appears.
- Secrets (API keys) live in environment variables, never in a file in the repo.

## This world

Style target, world-only rules, third-party asset sources (pack, where it came from, path) and restore steps go here.
