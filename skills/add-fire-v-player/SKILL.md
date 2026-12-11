---
name: add-fire-v-player
description: "Use when a world wants a shared YouTube player, a playlist players vote on, or karaoke: getting Fire-V-Player, the community player many worlds use, and setting it up from its own guide; keeping any YouTube screen playing on Quest (retries, a fallback) and what an always-on browser costs."
metadata:
  category: "interaction"
  sdk-checked: "4.0.45"
  sdk-checked-on: "2026-12-11"
---

# Add Fire-V-Player

[Fire-V-Player](https://github.com/FireRat666/Fire-V-Player) is a community video player for Altspace and Banter worlds:
synced YouTube playback with a shared playlist or a karaoke queue, host controls and an in-world panel. Its own repo
owns how to get it, how to set it up and what every setting does, so this skill only says where to look and what to
check around it.

## Where its instructions live

- [Setup guide](https://firer.at/pages/FireVPlayer/): the author's walkthrough.
- [USAGE.md](https://github.com/FireRat666/Fire-V-Player/blob/master/USAGE.md): adding it to a world (in Unity or on the
  website), its settings, second screens and the optional editor scripts.
- [DEPLOYMENT.md](https://github.com/FireRat666/Fire-V-Player/blob/master/DEPLOYMENT.md): running your own server
  instead of the author's.

Read the current USAGE.md each time before setting it up or changing its settings: the player changes often, and its
slug, settings and limits are its author's to change. Never copy its steps or settings into a world's docs or a skill;
link the guide.

## Choosing it

- Check the SDK's own snippets first (see [build-a-large-world](../build-a-large-world/SKILL.md)): Fire-V-Player is
  one of them, added the same way, and the list shows what else is ready-made.
- Pick it when players should queue, vote on and watch YouTube together, or sing in turns. For a single video file the
  world owns, the SDK's own video player is simpler.
- It runs on its author's server by default, so the world's player depends on that server. A world that needs to
  control uptime or data runs its own copy, per DEPLOYMENT.md.
- Its code is GPL-3.0-or-later (its [LICENSE.md](https://github.com/FireRat666/Fire-V-Player/blob/master/LICENSE.md)).
  Adding it as a snippet copies none of it; its optional editor scripts, copied into a world's `Assets/`, keep that
  licence, so say so in the world's notes when you copy them.

## Setting it up

1. Follow USAGE.md's getting-started section to add it, in Unity where the world is built there.
2. Confirm it landed: the snippet's section is in the world's `Assets/WebRoot/index.html`, and its settings show on
   the snippet's component.
3. Place the screen, buttons and panel with the settings and handles its guide describes, and keep the screen off
   the walls by the gap it recommends; then run [find-visual-glitches](../find-visual-glitches/SKILL.md) from where
   players stand.
4. If the world's page puts buttons on a player's wrist, check they don't land on the player's own wrist controls;
   [write-the-page-script](../write-the-page-script/SKILL.md) has the method.
5. If the world's own build writes `Assets/WebRoot/index.html`, build once and check the snippet's section survives.

## Keeping YouTube playing

What follows holds for any YouTube screen in a world, Fire-V-Player's or one the world's own page shows in a BS
Browser.

- **Leave the browser's own user agent on Quest.** The SDK measured YouTube embeds stopping shortly after starting under
  every desktop user agent it tried, while the headset's own played on
  ([The BS Browser](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/browser/bs-browser.md), User agent).
- **Retry by building the player again.** The headset pauses a browser it isn't drawing, and an embed can stop on an
  error. The page hosting the embed listens for the player's error and for the page being shown again
  (`visibilitychange`), and makes the embed afresh rather than seeking the old one; after a long absence it sets the
  browser's address again with a fresh query so nothing stale is reused. Space the tries out and stop after a few.
- **Fall back to something that plays.** When the tries run out, the screen shows a video the world holds itself
  through the SDK's own video player
  ([Media & Content](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/media.md), VideoPlayer), or a
  still with a line saying the video can't play here, never a black screen. That player says itself why a video
  stopped for good ([Media & Content](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/media.md),
  When a video fails): on that, the page tries its next source once, then shows the still, and logs the reason.
- **An always-on browser costs every Quest player.** Each BS Browser is a whole browser whose page is copied into a
  texture every frame, on Quest too, watched or not
  ([performance](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/reference/performance.md), Browsers). Keep one
  screen rather than several, size its page to what it shows, and switch the screen off on each player's own page
  while they are out of sight of it (away on a ride, in another room), starting it again when they come back.

## Testing it

- Synced playback is what matters, and Play mode can't show it with real players: test it in the app with two
  players ([test-in-the-app](../test-in-the-app/SKILL.md)), checking that both see the same video at the same point,
  and that a late joiner catches up.
- Problems with the player itself go to its repo's issues, with the world's settings and what each player saw.

## SDK docs

The SDK's own pages are the source of truth for component fields, limits and APIs; read the page before relying on an API fact here.

- [building-in-unity/snippets.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/snippets.md)
- [browser/bs-browser.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/browser/bs-browser.md)
- [components/media.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/media.md)
- [reference/performance.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/reference/performance.md)
