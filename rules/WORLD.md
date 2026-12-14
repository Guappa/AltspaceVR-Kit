# AltspaceVR-Kit: rules for every world

Synced into each world by `npx --no altspacevr-kit-skills` (in `page/`) with the kit's skills, so a world's rules follow its kit pin.
A world's own `AGENTS.md` adds what only that world needs.

## Skills

The kit's skills sit in `.agents/skills/<name>/SKILL.md` (and a copy in `.claude/skills/`). Each starts with a one-line
description of when to read it, and the Skill index at the end of this file lists them all by topic, with each
skill's file. Before any task, open every skill whose line in the index matches it, by reading its file: no agent's
skill loader is needed. They are synced from the pinned kit and git-ignored; this world's own skills sit beside them
and are tracked.

Before writing any page feature (anything players see, press, share or are timed by), name the skill and the kit
feature that does it, from the index's Asked for table or the skill itself, or say that none fits and why. When one
fits, use the kit's feature: one written again by hand misses what the kit already handles (a room not yet known, a
host that changes, a clock another player doesn't share).

A skill keeps the method; the SDK's docs keep every fact the SDK owns (versions, limits, sizes, layers, menus, APIs), and
a world's own skills and notes follow the same rule. Before relying on a component field, limit, layer rule or
API from a skill, read the SDK page it links under `## SDK docs`: the docs win where they disagree with the skill, unless
the skill says it measured the app doing otherwise. A skill checked against an older SDK than the installed one (its
`sdk-checked`) may be behind.

## Definition of done

Work is done only when it is built into the scene, the SDK build checklist passes on the saved world scene
(`publish-a-world` says how), the world's checks pass, and screenshots from the creator's own angles
have been shown. Until then call it queued or not built yet.

## Rules

- The creator starts Unity. Never launch the interactive editor from a shell; a headless batch run on a disposable copy
  of the project is allowed (`drive-unity-with-mcp`).
- Bake lighting only with the creator's yes, once per batch of changes, never between requests.
- Every object has one owner: a generator or hand edits, never both. Generate the base structure once, with what follows
  its edges or shape, and what repeats at scale or derives from other geometry; place everything else by hand in the
  scene; model in Blender only what needs detail Unity can't make. Once a generated area is accepted it is handed over
  and edited in place, committed before each batch of edits, with git as the safety net (Undo can merge steps); never
  regenerate an area for a small change ([generate-geometry](../skills/generate-geometry/SKILL.md), Who owns an object).
- Show the creator every visual change as pictures.
- Confirm with the creator before every upload, and give every player-visible upload short plain-words patch notes.
- Every world holds the headset's frame rate on every headset, Quest 2 included, with savings no player notices.
- Built-in elements (shaped with the room: a bench along a wall, a shelf, a counter) are one continuous form welded
  into walls and ceiling, never stacked or butted pieces, and never a soft rounded edge meeting a crisp line. Only real
  seams (piping, stitching) show. Installed furniture (made apart and fitted in: a wardrobe, a display tube) keeps its
  construction: cushions on flat supports, tube collars around acrylic, straight trim against walls, small radii on
  hard parts. Things look like real life: real objects, real edges and joins.
- Bought or downloaded assets stay in this world under `Assets/ThirdParty/`, never in a personal asset library: they
  aren't ours to share.
- Nothing a tool regenerates is committed; `.gitignore` lists them. Add a new kind of generated file to it the moment
  it appears. The exception is generated output that ships or that Unity holds by asset ID, which is committed: the
  uploaded page bundle (`Assets/WebRoot/script.js`), layout JSON Unity reads, installed model FBX files and baked
  animation clips. A fresh clone then builds and uploads the same world without rerunning every generator. A
  handed-over area is no longer regenerated, so its scene and assets are committed like any hand work.
- Secrets (API keys) live in environment variables, never in a file in the repo; the world's CI scans every change for them.
