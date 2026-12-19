---
name: stay-current-with-the-sdk
description: "Use at the start of a working session, before a build, or when the user pastes an SDK changelog: read the SDK docs, check for a newer SDK and, on the creator's yes, bump this world's SDK pin."
metadata:
  category: "start"
  sdk-checked: "4.0.45"
  sdk-checked-on: "2026-12-11"
---

# Stay current with the SDK

## SDK docs and staying current

- The SDK ships its docs inside the package, matching the installed version:
  `<world>/Library/PackageCache/com.sidequest.creator-sdk@*/Docs/` (start at `_sidebar.md`). Read the page before
  using a component or API; don't guess `BS.*` names. `Docs/reference/performance.md` states what the app does on Quest.
- Online copy: https://altvr.app/docs/ is a docsify shell over the `Docs/` folder of `SideQuestVR/BanterSDK`, so fetch the
  raw Markdown, not the page.
- At the start of a working session and before any build, check whether the world's pinned SDK is the newest: the
  world's SDK watch (`checks/sdk-watch.yml`, copied from the kit) runs daily and keeps one issue open while a newer SDK
  is out, listing the docs pages that changed and any SDK name the world or the kit uses that the new version drops.
  Read the changed pages and tell the creator what changed and whether it affects the world. The online docs describe
  the newest SDK, so a feature there may need an update first.
- An SDK update is proposed, never silent: from the `sdk-watch` report (the issue its daily workflow keeps, or a hand
  run of the workflow), propose it to the creator with what it changes. On their yes, bump this world's SDK pin (the
  Setup panel's SDK version item updates it as Package Manager would, and replaces a copy in `Packages/` that never
  updates:
  [installation](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/getting-started/installation.md)), compare
  the scoped registry's scopes with the installation page ([start-a-world](../start-a-world/SKILL.md)), run
  `ProjectSetup.FixAll()`, the build checklist ([publish-a-world](../publish-a-world/SKILL.md)) and a Play-mode pass.
- Every SDK update, docs change or pasted changelog gets read against the world: for every change that could make it
  better, tell the user what it would do there, whether a fix, a change, an addition or something we can
  remove (a workaround the SDK now covers). Say so even when the gain is small; the user decides what to take up.
- A release can reach the registry before its commits reach `SideQuestVR/BanterSDK`, so an update with no docs commits
  still gets a changelog: ask the user for the one posted on Discord, or diff the old and new package.
- Changes announced only on Discord (the user pastes them) are not in the docs until the SDK team writes them; note such
  gaps rather than guessing an API.

## Kit updates

- The kit's session-start hook checks at most once a day whether a newer kit release is out than the one `page/` pins.
  When one is, it hands over every CHANGELOG release between the two: tell the creator in plain words what's new
  across all of them, name each Breaking change with its migration steps, and offer the update. On their yes, in
  `page/`: `npm install` with the pin moved to the new tag; where the world has the Unity tools, the
  `com.altspacevr-kit.creator-tools` git URL in `Packages/manifest.json` moved to the same `#vX.Y.Z`; then
  `npx --no altspacevr-kit-skills` in `page/`, the world's checks, and a fresh session in the world root so the new
  skills and hooks load. The status line then names the newer release on every session start and status run until
  the pin moves, so an agent without hooks sees it through `npx --no altspacevr-kit-skills status`. An offline or
  failed check keeps the release an earlier check found and tries again the next day.
- This is the creator's kit, not the players' world: `versionBoard` and `watchForUpdates`
  ([publish-a-world](../publish-a-world/SKILL.md)) tell players in the room that a newer build of the world is up.
