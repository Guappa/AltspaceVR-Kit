# <World name>

> An Altspace world built with AltspaceVR-Kit: a Unity project plus a page script, made by prompting a coding agent.

Every agent (Claude Code, Codex, Cursor, Gemini CLI, Copilot) reads this file. Read
`.agents/altspacevr-kit/RULES.md` next: the kit's rules for every world, synced from the pinned kit, with how to use its
skills. This file adds only what this world needs.
Follow its core rule: explain and use the kit's solution first; build on it or around it where it falls short, and
offer a GitHub issue describing the gap and generic use case without personal or world-specific details.
Bypass a fitting kit solution only on the creator's explicit request.

## First run

If the creator is new to Unity or world building, or this machine has never built a world, follow the
`onboard-a-new-creator` skill from the start: it installs the tools, starts the world and checks everything works. If
the skills aren't synced yet, read it from the kit: `skills/onboard-a-new-creator/SKILL.md` in the AltspaceVR-Kit repo.

Otherwise follow that skill's Start the world and Services steps only. Run `npx --no altspacevr-kit-skills` in `page/`
again after every kit pin bump; `--no` runs only the kit installed there, never a package fetched from the registry.

## This world

Style target, world-only rules, third-party asset sources (pack, where it came from, path) and restore steps go here.
