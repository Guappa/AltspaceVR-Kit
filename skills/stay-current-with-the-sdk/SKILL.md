---
name: stay-current-with-the-sdk
description: "Use at the start of a working session, before a build, or when the user pastes an SDK changelog: read the SDK docs, check for updates and bump every world's pin."
metadata:
  sdk-checked: "4.0.44"
  sdk-checked-on: "2026-12-09"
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
  Read the changed pages, tell the creator what changed and whether it affects the world, and update the SDK when it is
  behind (then `ProjectSetup.FixAll()`, the checklist and a Play-mode test). The online docs describe the newest SDK, so
  a feature there may need an update first.
- A world's SDK update goes through its `sdk-watch` report (the issue its daily workflow keeps, or a hand run of the
  workflow) and then a deliberate pin bump with a Play-mode pass, never a silent bump.
- Every SDK update, docs change or pasted changelog gets read against each world: for every change that could make one
  better, tell the user which world and what it would do there, whether a fix, a change, an addition or something we can
  remove (a workaround the SDK now covers). Say so even when the gain is small; the user decides what to take up.
- A release can reach the registry before its commits reach `SideQuestVR/BanterSDK`, so an update with no docs commits
  still gets a changelog: ask the user for the one posted on Discord, or diff the old and new package.
- Changes announced only on Discord (the user pastes them) are not in the docs until the SDK team writes them; note such
  gaps rather than guessing an API.
