---
name: test-multiplayer-locally
description: "Use when testing what players share (synced objects and ownership, one-shots, space and user state, seats and attachments, late joiners) with up to four players on one computer in the Unity editor, before publishing."
metadata:
  sdk-checked: "4.0.38"
  sdk-checked-on: "2026-12-08"
---

# Test multiplayer locally

The SDK runs up to four players on one computer with Unity's Multiplayer Play Mode: each extra player is a second copy
of the editor, and all of them meet in a room on a relay inside the main editor that follows the live servers' rules.
The page and Visual Scripting run unchanged. Setup, the Local Multiplayer window, its settings (world owner,
moderators) and how it differs from the live servers are in the SDK's `multiplayer/local-testing.md`; follow it.

## Kit notes

- Install Multiplayer Play Mode and turn on Run In Background from the SDK's Setup panel (`Creator SDK > Setup`); leave
  Run In Background on.
- The other players load the scene from disk: save before pressing Play, and wait until every player's editor shows the
  scene.
- An agent drives the main editor through the Unity MCP ([drive-unity-with-mcp](../drive-unity-with-mcp/SKILL.md));
  the extra players are driven by clicking into their Game views, so a multiplayer test needs either the creator at the
  keyboard or checks the page logs on its own (each player's console).
- Test from both sides: one player acts, every player checks the result, and one leaves and rejoins to see what a
  newcomer gets.
- Local testing covers what players share; the real rig, the app's caching and the uploaded world still need
  [test-in-the-app](../test-in-the-app/SKILL.md).

## To explore

Not yet proven in a world: driving the extra players from an agent, and which of a world's shared-state tests can run
here unattended. Work it out and write it here.

## SDK docs

The SDK's own pages are the source of truth for component fields, limits and APIs; read the page before relying on an API fact here.

- [multiplayer/local-testing.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/multiplayer/local-testing.md)
- [multiplayer/overview.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/multiplayer/overview.md)
