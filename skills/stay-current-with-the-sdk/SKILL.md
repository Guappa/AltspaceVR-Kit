---
name: stay-current-with-the-sdk
description: "Use at the start of a working session, before a build, or when the user pastes an SDK changelog: read the SDK docs, check for a newer SDK and, on the creator's yes, bump this world's SDK pin. Also when finding a component without a bridge, checking which SDK package is installed, comparing sources with the same version or checking registry scopes for a custom install."
metadata:
  category: "start"
  sdk-checked: "4.0.45"
  sdk-checked-on: "2026-12-11"
---

# Stay current with the SDK

## Which SDK does this world use?

Start in the intended project folder. You can check the files without a Unity bridge.

1. Note the editor in `ProjectSettings/ProjectVersion.txt`. Compare the request in Unity's
   [project manifest](https://docs.unity.com/en-us/engine/6000.3/manual/packages-list/managing-packages-manifest/upm-manifest-prj)
   (`Packages/manifest.json`) with the source and version in its last
   [resolution](https://docs.unity.com/en-us/engine/6000.3/manual/packages-list/dependencies-lp/upm-conflicts-auto)
   (`Packages/packages-lock.json`, if present). Check for an
   [embedded package](https://docs.unity.com/en-us/engine/6000.3/manual/packages-list/dependencies-lp/upm-embed)
   in `Packages/` even when the manifest names a registry version.
2. Follow the registry, Git, local or embedded package to its own `package.json`. Record the source, declared
   version and revision if known. A `file:` path isn't a version. If versions match, compare revisions and the
   files that implement the feature, including local edits. Neither a match in `Library/PackageCache/` nor a
   synced docs link proves which copy Unity loaded. If uncertain, ask for this project's resolved package path.
3. Check the dependencies that copy declares. For each registry dependency compare the matching SDK
   [installation guide](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/getting-started/installation.md)
   with the project's [scoped registries](https://docs.unity.com/en-us/engine/6000.3/manual/packages-list/upm-scoped/use).
   Compare the registry URL and scopes, then check which registry most closely matches each package name.
   Check the source and version actually resolved, including any local overrides. Report gaps without
   replacing unrelated scopes or hand-editing the lock file.
4. For a missing member error, compare the failing call with what the resolved dependency actually declares.
   Keep both pins and local changes intact while diagnosing. A registry comparison alone can't establish
   compatibility with a custom build.

## Find a component

- Search the resolved package's `Docs/` (start at `_sidebar.md`) for the behaviour, then follow the name into
  source. For a script already attached, follow its Inspector reference or match the saved script GUID to the
  script's [`.meta` file](https://docs.unity.com/en-us/engine/6000.3/manual/assets-and-media/import-assets/asset-metadata).
- Check project scripts and other packages for namesakes. Identify the owner, assembly and full type including
  namespace. Check the type is concrete and attachable, not an editor helper or stub. Verify required companions
  and fields at the declaration. Don't translate between SDKs by changing a prefix. For a graph node, follow
  [author-creator-graphs](../author-creator-graphs/SKILL.md).
- Cite the definition you found. A catalogue hit doesn't prove installation, and an empty search doesn't prove
  absence. After a clean compile, check the selected component in the Inspector or through a
  [bridge](../drive-unity-with-mcp/SKILL.md). If several types still fit, ask before choosing. Keep source
  findings, editor checks and [behaviour in the app](../test-in-the-app/SKILL.md) separate.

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

## SDK docs

- [getting-started/installation.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/getting-started/installation.md)
- [reference/performance.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/reference/performance.md)
