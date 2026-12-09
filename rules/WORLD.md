# AltspaceVR-Kit: rules for every world

Synced into each world by `npx altspacevr-kit-skills` with the kit's skills, so a world's rules follow its kit pin.
A world's own `AGENTS.md` adds what only that world needs.

## Skills

The kit's skills sit in `.agents/skills/<name>/SKILL.md` (and a copy in `.claude/skills/`). Each starts with a one-line
description of when to read it. Before any task, list them and read every skill whose description matches the task.
They are synced from the pinned kit and git-ignored; this world's own skills sit beside them and are tracked.

A skill keeps the method; the SDK's docs keep every fact the SDK owns (versions, limits, sizes, layers, menus, APIs), and
a world's own skills and notes follow the same rule. Before relying on a component field, limit, layer rule or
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
- Change what exists by editing it in place, in the scene or its prefab, and commit the edit; git and Undo are the
  safety net. A generator creates something new once and never runs again over what the scene already holds, because
  regenerating a whole area for a small change costs a rebuild and a bake and can wipe hand work in one failed step.
  Placing, moving, resizing and simple shapes happen in Unity; Blender is for detailed props and models.
- Show the creator every visual change as pictures.
- Confirm with the creator before every upload, and give every player-visible upload short plain-words patch notes.
- Every world holds the headset's frame rate on every headset, Quest 2 included, with savings no player notices.
- Built-in elements are one continuous form welded into walls and ceiling, never stacked or butted pieces. Only real
  seams (piping, stitching) show. Things look like real life: real objects, real edges and joins.
- Bought or downloaded assets stay in this world under `Assets/ThirdParty/`, never in a personal asset library: they
  aren't ours to share.
- Nothing a tool regenerates is committed; `.gitignore` lists them. Add a new kind of generated file to it the moment
  it appears. The exception is generated output that ships or that Unity holds by asset ID, which is committed: the
  uploaded page bundle (`Assets/WebRoot/script.js`), layout JSON Unity reads, installed model FBX files and baked
  animation clips. A fresh clone then builds and uploads the same world without rerunning every generator.
- Secrets (API keys) live in environment variables, never in a file in the repo; the world's CI scans every change for them.
