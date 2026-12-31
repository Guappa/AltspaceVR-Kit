# Contributing

Fixes, new skills and better methods are welcome. Questions and ideas go to
[Discussions](../../discussions); a bug, a skill request or a skill that is wrong
goes to an issue from its template. Open an issue to discuss anything large first; a small fix can go straight to a
pull request: fork the repository, branch, and open the pull request against `main`, filling in its template. Report a
security problem privately, as [SECURITY.md](SECURITY.md) says.

## What belongs in the kit

- What any world can stand on: page code, checks, skills, the world template and tools we wrote ourselves, all as
  readable source anyone can inspect and change.
- A solved warning or error that is world-agnostic and mechanically detectable becomes a kit check with a test.
  New audits report findings without gating builds; agents run them after saves, builds and Play as WORLD.md requires.
- No SDK files, no models, textures, sounds or other assets, and nothing bought or downloaded: those keep their own
  terms and stay in the world that uses them.
- No game's rules (a battle, a shop, a score): those belong to the world that plays them.
- Nothing that names a real person, world, account, machine path or id. Examples are invented.

## Before a pull request

```sh
npm ci
npm run check
```

`npm run check` runs lint, typecheck, build, the boot check, unused-code and duplicate checks, the tests, `npm audit`
and the skill checks. A pull request passes it, and its commits follow
[Conventional Commits](https://www.conventionalcommits.org/) (`feat(ui): ...`, `fix(skills): ...`).

A pull request that changes what creators or worlds get adds a line under `## [Unreleased]` in
[CHANGELOG.md](CHANGELOG.md); releases are tagged in batches.

CI also scans the commits a pull request adds for keys and tokens (gitleaks). Keys belong in environment variables;
if the scan flags one, its run summary says what it found and how to clear it.

## Skills

A skill is `skills/<name>/SKILL.md` in the [Agent Skills](https://agentskills.io/specification) format:

- Frontmatter is valid YAML: `name` equals the folder name (lowercase, hyphens, at most 64 characters), and
  `description` is a quoted string of at most 1,024 characters that says when to read the skill ("Use when ...").
- `metadata` holds `sdk-checked` (the SDK version it was checked against) and `sdk-checked-on` (the date).
- The body stays under 500 lines and 20,000 characters (about 5,000 tokens). It holds the method only: how to get a good
  result, tips, and workarounds measured in the app.
- Longer material moves to files beside `SKILL.md`, one topic each. `SKILL.md` links every one of them itself and says when to
  open it; a file over 100 lines starts with a list of its contents. What applies to every task stays in `SKILL.md`.
- Nothing the SDK owns is copied into a skill: no versions, limits, sizes, ports, cache times, layer numbers, menu paths
  or API details. The skill links the SDK docs page that states it, in the same bullet and in its `## SDK docs`
  section, so the fact stays current when the SDK moves. A value you measured in the app may stay, marked
  `(measured on SDK x.y.z)`. A fact another tool owns (Unity, Bakery, Meta) links that tool's own docs.
  `npm run check:facts` fails on an SDK figure, version, port, layer number or menu path that does neither.
- A skill names a file or function as the kit's only when the kit holds it; what a world writes itself is described, not
  named. `npm run check:names` fails on one that doesn't exist.
- Skills link each other as `../<name>/SKILL.md` and never point at a file outside the kit.
- A provider's setup (accounts, keys, MCP servers) points at that provider's own guide; a skill keeps only what the kit
  needs from it and how to check it works.
- The description names what a creator would say, symptoms included ("the world stutters on Quest", "my menu shows
  to everyone"), not only the method's own terms.
- `skills/asks.json` lists the asks each skill owns, at least two per skill, each with the kit feature (an export of
  `altspacevr-kit/features`, `net` or `ui`) that does it where one does; every area of those entries has one. The
  next ask is one line there. An ask has one owner, and `test/skillAsks.test.ts` fails unless its words, matched
  against every description, rank its own skill first.
- `skills/app-first.json` says for each of those kit features what the app itself has, the SDK page that documents it and what
  the kit adds, or `null` where the SDK's docs name nothing. A feature that adds nothing over the app's does not belong here.
- After adding a skill or changing a `name`, `description` or ask, run `npm run skills` to rewrite the index in
  `AGENTS.md`, `llms.txt` and `rules/SKILL-INDEX.md` (with its Asked for table), and the agent steps `AGENTS.md` keeps
  for `README.md` and `llms.txt`; `npm run check` fails when they disagree. The first ask of each feature is also its line in
  the list of what the kit solves in `rules/WORLD.md`, which every session loads: make it short and the plainest one.

## Code

- Names say what a thing is; no abbreviations beyond well-known ones.
- Comments are rare and say why, never what.
- Every message a player or creator reads lives in `src/text.ts` (the maths' in `src/math/messages.ts`) and says
  what happened, why, and what to try.
- The page package's areas import only the ones below them ([ARCHITECTURE.md](ARCHITECTURE.md)); Biome enforces it.

## Licence

By contributing you agree that your contribution is licensed under the kit's [MIT licence](LICENSE).
