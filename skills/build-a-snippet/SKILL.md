---
name: build-a-snippet
description: "Use when building a snippet: a ready-made feature other creators drop into their own worlds by its slug on altvr.app (a <bs-snippet> tag), not a feature of one world. Covers the snippet's script and asset bundle, its tag settings and gizmos, hosting the script and bundles and cache busting, buttons in a snippet's 3D panel that ignore the laser or mouse, a panel that vanishes for good, admin tools, live votes and quizzes, a pop-up that follows the player, a guide wall and info page, a demo world, testing, releasing, the snippet's README and tag description, and promo screenshots."
metadata:
  category: "page"
  sdk-checked: "4.0.50"
  sdk-checked-on: "2026-12-25"
---

# Build a snippet

A snippet is a feature hosted once and placed by many creators: they add **BS > Snippet** with its slug, or paste its
`<bs-snippet>` tag into their `index.html`, and its script and bundle load from your host
([snippets.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/snippets.md)). Everything
here comes from shipped snippets, from a small helper to a live vote with an admin panel. A world's own features
belong in
[write-the-page-script](../write-the-page-script/SKILL.md); use a snippet when the same feature should drop into worlds
you don't own. To swap rooms on one world's page with an asset snippet, follow
[rooms-on-demand.md](../build-a-large-world/rooms-on-demand.md) instead.

## Plan it

- Agree the spec with the creator before code: who uses it (admins or everyone), what is shared between players, what
  must outlast a visit, how it behaves on a flat screen and in VR, and which settings a placing creator gets.
- Offer the extras you would add as a numbered list and let the creator pick. Name each feature in words a player
  reads the same way ("4 CHOICES", not "4 ANSWERS", which reads as answers received).
- Pick the slug, the display name, a short file prefix for its Unity objects and Visual Scripting keys (`abc_`,
  `abc.*`) and a theme colour, and keep them in the world's notes.
- Change only what the creator asked. A side change to volume, sizes, colours, wording or framing gets offered in one
  line, not made. The creator's hand edits in the scene win over anything a builder script would write.

## Architecture: the script is the brain, the bundle is the look

- The script owns all state and logic: it reads the tag's attributes with fallbacks, builds the UI Kit panels, writes
  shared state and drives the bundle's Visual Scripting with `scene.SendToVisualScripting(key, value)`. Send a key only
  when its value changed: keep the last value per key and skip repeats.
- Register it with `BS.snippets.register(name, { mount, unmount })`
  ([snippets.md, Authoring a Snippet](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/snippets.md#authoring-a-snippet)).
  Register every name whose element's `script` resolves to this script's own URL, not only the default slug, so a
  creator's renamed or self-hosted copy still mounts. Register on `bs-loaded` when `BS.snippets` isn't there yet, and
  skip a name `BS.snippets.isRegistered` already holds.
- The look is one `.bee` file from the Builder's Snippet bundles tab, which holds the prefab for Windows and Quest
  ([Encrypted Bundles](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/encrypted-bundles.md)). A snippet that is only a
  prefab needs no script: its tag's `asset` is that file.
- A script snippet loads its look as an asset snippet: in `mount` the script adds a `bs-snippet` element of its own with
  `asset`, `position` and `rotation`, and removes it in `unmount`. Resolve the address against the script's own URL, so a copy
  hosted elsewhere loads its own. The prefab arrives later than the element, so wait for it before sending it keys
  ([rooms-on-demand.md](../build-a-large-world/rooms-on-demand.md), When can the player cross?). *Needs an app test:* a script
  snippet driving a `.bee` look this way; the snippets this skill comes from load two plain bundles, one per platform, with
  `BS.AssetBundle`, the older form.
- The bundle is a prefab made by an editor builder script, never by hand, so it rebuilds the same way every time:
  meshes, materials, text, and Visual Scripting graphs that listen for the script's keys (`abc.question`, `abc.chime`).
  A builder finds its objects from the scene root (`GameObject.Find` misses inactive ones) and deletes the old copy by
  its real name, or every build stacks another copy. Before a rebuild that recreates a scene, copy the creator's hand
  edits into the builder.
- Keep settings flat strings (numbers, `"x y z"`, `true`/`false`, comma lists), give each a default, validate each, and
  add a `<bs-gizmo type="position">` for anything placed. Set `single="true"` when two copies would fight over one
  shared key or one stage.
- A placing creator moves the snippet with its `position` setting or handle; the GameObject's own Transform is ignored
  at runtime, so leave it at the origin
  ([snippets.md, Gizmos](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/snippets.md#gizmos)).

## Buttons, panels and the pop-up

- **A snippet's world-space canvas gets no laser or mouse input** (`BS.KitItem` strips its raycasters), and the laser
  tries UI panels before 3D colliders and passes through triggers (measured on SDK 4.0.45). What works: one invisible
  `BS.UIPanel` over the 3D controls, holding transparent absolutely placed `BS.UIKitButton`s, one per 3D button, whose
  presses the script handles ([ui-kit.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/ui-kit.md)).
  Keep it to one panel: a panel per button loses hover on a flat screen.
- **Never deactivate an object holding a script-built `BS.UIPanel`, or its parent.** Its UI tree is destroyed for good
  (measured on SDK 4.0.45), and every button on it stops answering. Scale it to 0 to hide it, or destroy and rebuild it.
- A clickable solid collider on the UI layer needs its own kinematic Rigidbody
  ([layers.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/layers.md)).
- A grab takes the first collider a small sphere around the hand finds, not the nearest (measured on SDK 4.0.45): keep
  grab colliders few and apart.
- Copying text (an export, a CSV) through `navigator.clipboard` is blocked in the page. Send the text to a Visual
  Scripting key whose graph runs **Copy Text To Clipboard**
  ([visual-scripting/overview.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/visual-scripting/overview.md)).
- A support or info link opens with `scene.OpenPage(url)`, which asks the player first
  ([scene-api.md, Opening a Website](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/scene-api.md#opening-a-website)).
- In graphs, `Camera.main` is not allowed: use `Camera.GetAllCameras` with a generous buffer, such as 64, and
  `CompareTag("MainCamera")`, and re-find it when it goes null or disabled. A buffer smaller than the world's camera count
  throws. The VR head pose comes from the local user state. Graphs can't use `Behaviour.isActiveAndEnabled` or
  CanvasGroup; `Graphic.raycastTarget` is fine. Never touch scene variables in OnDisable.
- **One pop-up, two placements**, set every frame in `LateUpdate` by whether the player is in VR:
  - Flat screen: docked bottom-right, never parented to the camera. Place it a short way in front of the camera and size
    it from the camera's field of view and aspect so it fits any window; keep 3D buttons thin, as deep sides show that
    close.
  - VR: a lazy follow ahead of and a little below the head, using the head's yaw only. Snap there when it first shows,
    then move only when it drifts past a threshold and stop just short of the target, so it doesn't swim with every head
    turn; turn it to face the head smoothly.
  - Park it beside the admin panel while an admin stands near it, so it never covers the host's controls.
  - Show and hide by fading alpha and easing scale, then scale to 0 when hidden (never deactivate it).
- A 2D AudioSource at a moderate volume plays sounds the script asks for. Play a chime once per new event id, not per
  redraw, or redraws double-chime and replaced events arrive silent.
- Strip rich-text tags from anything players type before showing it.

## Shared state

The rules for any page's shared state are in [share-state-and-sessions](../share-state-and-sessions/SKILL.md) and
[write-the-page-script](../write-the-page-script/SKILL.md); these are the ones a snippet in someone else's world hits.

- Space state keys, values and counts are capped
  ([scene-api.md, Limits](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/scene-api.md#limits)),
  and a value lasts a day after its last change
  ([saving-data.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/saving-data.md)). Split a
  long list into parts (`key`, `key_p1`…, plus a count key) and remove spare parts when it shrinks. A prefix delete is
  refused: delete keys one by one. Keep fast-changing status in a small key apart from long text.
- **One key per writer:** each player's vote goes to its own key (`abc.vote.<pollId>.<userId>`) and every client
  counts them; two players writing one tally lose votes. Progress players add to together merges the same way
  ([shared-progress.md](../share-state-and-sessions/shared-progress.md)). Give every question or round a fresh id, so old answers never
  leak into a re-asked one.
- Writes in the first seconds after joining fail as not connected (measured on SDK 4.0.45): retry for about 20
  seconds, return whether the write saved, and undo any optimistic UI when it didn't.
- A change event can arrive with an empty value first: ignore empties.
- Admin-only rules on public keys are enforced only in each client; only protected keys are checked by the server, and
  only the world's owner and its group's moderators may write them
  ([multiplayer/overview.md, Who can write](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/multiplayer/overview.md#who-can-write-and-what-lasts)).
  Say so in the snippet's docs; don't promise anti-cheat.
- A world file outlasts the day, but only the world's owner can write it
  ([saving-data.md, World files](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/saving-data.md#world-files)).
  Save only what an admin changed, never the tag's defaults, or later changes to the tag never take effect, and offer a
  reset to the tag's settings.
- Networked copies can't be spawned from graphs: pre-place a pool of synced objects in the prefab.
- **No flicker on toggles:** after a press, show the new value at once and hold it as pending until shared state
  confirms it or a few seconds pass.

## A live vote or quiz

- Store an end time, never a countdown; each client computes what is left on a clock every player agrees on, never the
  device's ([share-state-and-sessions](../share-state-and-sessions/SKILL.md)).
- One page closes it when time is up, so it closes once even after the admin leaves or moves to another tab. The kit
  has this: shared events record which page decides, and `timesSharedEvent` (`altspacevr-kit/net`) keeps that page
  deciding while it is here and hands over to the host when it leaves; see
  [write-the-page-script](../write-the-page-script/SKILL.md). Every page racing after a random delay closes some
  questions twice.
- A late joiner gets a pop-up only for a question still open, with the time left. One who arrives while results are
  showing gets nothing until the next question: keep, in memory, the ids of questions this client saw open.
- Show players their press landed: "Vote received", then "Waiting for results" with a spinner. Results bars grow with an
  ease, label "% (count)" and mark the winner.
- A survey mode leaves all questions open for hours and closes at its end time into a capped history.
- Admin tabs that worked: Questions (add, edit, reorder, import and export, reload from the tag), Settings, Access,
  Voters with a CSV export, History and Info. Confirm before anything destructive, and toast every confirmation.

## The guide wall and info page

- Keep one source for the guide: an array of `{ heading, body }` sections in the script between marker comments, read
  by both the info tab and the editor script that writes the wall. Sections a placing creator needs: what it's for, how to use it,
  the main features, keeping your data, settings, adding it to your world (the slug, or the tag from
  `https://altvr.app/api/snippets/<slug>`), and every tag setting with its values and default.
- A world canvas gets raycasters added unless it has a BoxCollider, so bake the guide wall into a picture (a quad and a
  texture) and keep the canvas it was rendered from inactive.
- Page the info tab by a text budget (characters plus a cost per line) so no page pushes the footer off, and check the
  longest page after every text change. Leave room for any credit the author places.
- The guide, info tab, README and tag description use the same button names and defaults.

## Test

1. **A Node harness first:** stub `BS` (UI classes as plain objects), a shared fake space state, a fake clock, and two or
   three app instances (an admin and players). Load the real script and print what each client sees. Cover late joins,
   a host who leaves mid-question, clock skew, refused writes, slow round trips (no flicker) and long lists.
2. **Play mode with local multiplayer**
   ([multiplayer/local-testing.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/multiplayer/local-testing.md)):
   space state is kept between plays, so clear it to test a first run. Unity reloads scripts only when focused and out
   of Play mode: stop Play before waiting for a compile. See [test-in-play-mode](../test-in-play-mode/SKILL.md) and
   [test-multiplayer-locally](../test-multiplayer-locally/SKILL.md).
3. **In the app**, on a flat screen and in a headset ([test-in-the-app](../test-in-the-app/SKILL.md)). The page's console
   reaches the app's log: check which script version actually ran.
4. Before saying fixed or live, check the behaviour, not only that the file was served, and say what wasn't tried in the
   app.

## Release

- Host the script and its `.bee` file at an https address, one folder per snippet. The host must answer range requests for the
  `.bee`: check it first ([rooms-on-demand.md](../build-a-large-world/rooms-on-demand.md), Host the files).
- The host and the app's web view both cache the script: the demo world's page loads it with `?v=<release>` and bumps
  that on every release. After pushing, fetch the script with a throwaway query until it holds the change.
- Keep a demo world per snippet whose release scene holds only the snippet object (slug set, at the origin) and a test
  environment. Clear any world link copied from another project, and check the builder's selected world before an
  upload. Uploads, world builds and pushes to the live host wait for the creator's yes.
- The tag (`snippet.html`, the README and the demo's `index.html` match): `name`, `title`, `description`, `script`,
  `single`, `position`, `rotation`, every setting with its default and a position gizmo. The description says what it
  does in a sentence or two, then `Settings:` and each attribute as `name: values, meaning (default x).`
- The README: a one-paragraph pitch, quick use (the slug in Unity, or the tag pasted into `index.html`), a table of every
  setting with its default, feature notes and credit.

## Promo screenshots

- Render from Play mode once the script has run, with the product in a lively state written through shared state (a
  poll with votes, results showing). Hide only what the creator names, in Play mode, never in the saved scene, and hide
  the local avatar.
- Render with a scripted camera at twice the final size and downscale. Make a plain version and one with a title, the
  slug and its altvr.app link on a darkened side kept clear for text.
- Flat shots of each pop-up page come from an orthographic camera square to it.
- Paint out the desktop pointer's line and any far copy of the pop-up. Change only what the creator named on each pass.

## SDK docs

The SDK's own pages are the source of truth for component fields, limits and APIs; read the page before relying on an API fact here.

- [building-in-unity/snippets.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/snippets.md)
- [building-in-unity/layers.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/layers.md)
- [components/ui-kit.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/ui-kit.md)
- [javascript-api/scene-api.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/scene-api.md)
- [javascript-api/saving-data.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/saving-data.md)
- [multiplayer/overview.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/multiplayer/overview.md)
- [multiplayer/local-testing.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/multiplayer/local-testing.md)
- [visual-scripting/overview.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/visual-scripting/overview.md)
