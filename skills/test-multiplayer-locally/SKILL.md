---
name: test-multiplayer-locally
description: "Use when players see different things, an observer sees the same action twice or a one-shot effect is missing after an item swap. Test what happens when a player joins a full match or a waiting player cannot join when a slot opens. Test what players share (synced objects and ownership, one-shots, space and user state, seats and attachments, late joiners) with up to four players on one computer in the Unity editor before publishing: who acts when, under lag and packet loss."
metadata:
  category: "testing"
  sdk-checked: "4.0.50"
  sdk-checked-on: "2026-12-25"
---

# Test multiplayer locally

The SDK runs up to four players on one computer with Unity's Multiplayer Play Mode: each extra player is a second copy
of the editor, and all of them meet in a room on a relay inside the main editor that follows the live servers' rules.
The page and Visual Scripting run unchanged. Setup, the Local Multiplayer window, its settings (world owner,
moderators) and how it differs from the live servers are in the SDK's `multiplayer/local-testing.md`; follow it.

## Kit notes

- Install Multiplayer Play Mode, with Run In Background on as
  [test-in-play-mode](../test-in-play-mode/SKILL.md) says.
- The other players load the scene from disk: save before pressing Play, and wait until every player's editor shows the
  scene.
- An agent drives the main editor through the Unity MCP ([drive-unity-with-mcp](../drive-unity-with-mcp/SKILL.md));
  the extra players are driven by clicking into their Game views, so a multiplayer test needs either the creator at the
  keyboard or checks the page logs on its own (each player's console). One player's log can't stand in for another's.
- Before testing ownership, check that the players see each other in the same room on the same scene and script
  revisions. Check the generated page each player runs, not just the source you changed.
- World state and XP refuse every call here, local multiplayer included, and no overflow forms on one computer
  ([local testing](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/multiplayer/local-testing.md)): test what
  a world shares across its instances in the app.
- Local testing covers what players share; the real rig, the app's caching and the uploaded world still need
  [test-in-the-app](../test-in-the-app/SKILL.md).

## The test matrix

Every shared feature (a door, a game, a synced prop) runs through the same cases, and every player checks the result
each time:

1. The owner (or host) acts.
2. A player who isn't the owner acts.
3. Two players act at the same moment.
4. A player joins while the action is under way (the overlay's Rejoin).
5. The host or owner leaves while the action is under way.
6. A player disconnects and reconnects (Leave, then Join).

For each case, compare what changed on both sides:

- For a synced prop, note the host, object owner and which copy actually moves the body before and after the
  handover. Repeat with roles reversed before changing who writes the motion.
- For a protected value, have an authorised player change it, then have an ordinary player try a different
  value. Check that both players still read the authorised value, not just that one control was hidden.
- Join after the action ends. Check lasting state separately from one-shot effects: an open door should already
  be open without replaying its opening sound. On reconnect, check whether the
  [session changed](../share-state-and-sessions/SKILL.md). A returning player shouldn't regain a seat claim
  tied to an earlier session.
- Swap one item for another in an occupied slot. Resend the same request: expect one replacement and one
  effect on an observer's page. Make a fresh swap and expect a fresh effect. Compare item identity, not just
  whether the slot is full. A late joiner should see the latest item without either effect.
- For a walk-in game that fills vacancies, use fewer places than test players. Fill the game, then have another
  player join the room. They should keep control outside the game. Free a place, delay and duplicate the join
  request, and check for one admission with earlier progress and items intact. Report scripted peers and real
  players separately. With [`wireRounds`](../run-game-rounds/SKILL.md) check the next round instead. Don't
  expect spectators or refills after the start in the app's [Matches](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/matches.md).

Leaving here never fires `user-leaving` (the SDK's page lists what differs from the app), so case 5 is tested again in
the app ([test-in-the-app](../test-in-the-app/SKILL.md)).

## Lag and packet loss

The local relay runs on the same computer with no network delay
([local testing](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/multiplayer/local-testing.md)), so it shows
none of the races lag causes. A tool that delays and drops packets system-wide, such as clumsy on Windows, adds them:
test at about 100, 200 and 500 ms of lag with a few percent of loss, as Unity's netcode guide suggests
([artificial conditions](https://mp-docs.dl.it.unity3d.com/netcode/2.3.2/tutorials/testing/testing_with_artificial_conditions/)).
Before trusting a run, check the delay reaches the relay (the overlay's round-trip time rises with the setting), since
the relay talks over the loopback address and not every such tool shapes loopback traffic. If it doesn't rise, test lag
in the app with two clients on separate machines or a phone hotspot instead.

## To explore

Not yet proven in a world: driving the extra players from an agent, and which of a world's shared-state tests can run
here unattended. Work it out and write it here.

## SDK docs

The SDK's own pages are the source of truth for component fields, limits and APIs; read the page before relying on an API fact here.

- [multiplayer/local-testing.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/multiplayer/local-testing.md)
- [multiplayer/overview.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/multiplayer/overview.md)
- [javascript-api/matches.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/matches.md)
