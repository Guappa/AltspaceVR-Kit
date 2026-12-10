# Changelog

What each release of AltspaceVR-Kit holds. Work merged since the last release waits under Unreleased until the next
tag. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow
[Semantic Versioning](https://semver.org/).

## [Unreleased]

### Fixed

- Hosting: a page that takes over from a silent host settles its claim, so a late beat from the old host can't take
  the role back; a host that turns watch-only hands over at once.
- The owner check asks for the role token when the room info times out, instead of treating the owner as a visitor.
- Boards redraw when composed text changes with the same names; menus rebuild when their item count changes; offer
  cards follow face changes and show tone-less badges; the travel fade can't stay stuck after a failed reopen.
- Skill sync accepts only plain skill names from its manifest, survives an interrupted run, keeps a world's own
  ignore lines and links the SDK docs that match the pinned version.
- The SDK watch checks the download against its published hash, rejects a truncated package and reports a failed
  download as such; the weekly skill review installs its dependencies.

### Changed

- A soft glow from a lit or backlit object onto nearby surfaces (a TV ambilight, a sign, an LED cove) is baked from small
  lights along its edge plus an emissive edge, scaled to the object's size.

## [0.53.0] - 2026-12-10

### Added

- `BS.Scene.FindByPath` in the SDK types: `Find` matches a bare name only, so an object found by its place in the
  hierarchy (one of several objects with the same name) needs the path call.

## [0.52.4] - 2026-12-09

### Changed

- Every skill is checked against SDK 4.0.44: inventory objects build a version per safety level, mirrors start from
  the SDK's ready-made mirror, walk-through portals link areas without a fade, and skills link the SDK's pages instead
  of copying its component lists and registry scopes.

## [0.52.3] - 2026-12-09

### Fixed

- The SDK release report unzips the SDK package before reading it, so it lists the docs a new SDK changes.
- The testing skills find Play mode's player by its camera, for the player SDK 4.0.44 brings.

## [0.52.2] - 2026-12-09

### Changed

- Every object in a world has one owner, a generator or hand edits: the base structure is generated once and handed
  over, what repeats or derives is generated, everything else is placed by hand.
