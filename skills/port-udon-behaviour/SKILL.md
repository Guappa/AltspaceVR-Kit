---
name: port-udon-behaviour
description: "Use when moving a VRChat world, Udon, UdonSharp or other existing Unity behaviour to Altspace: preserve authored values, choose supported Creator SDK equivalents, and verify events, ownership and late joins separately."
metadata:
  category: "interaction"
  sdk-checked: "4.0.47"
  sdk-checked-on: "2026-12-21"
---

# Port Udon behaviour

Port the behaviour, not the source API. Do the first port on a copy of the object or prefab and keep the original
intact until the replacement passes the intended tests.

## Inspect before changing anything

1. List who triggers the behaviour, which object executes it, and which others observe it. Note what is local,
   what is shared, and what a new player must see.
2. Read the actual saved values and references on the prefab and its scene instances, including overrides. Defaults
   in an UdonSharp field declaration are not proof of what the scene uses. Track object references explicitly; do
   not substitute the first object with a matching name.
3. If a page looks up the object, check the documented lookup method and its registration in the
   [Scene API](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/scene-api.md). Do not treat a
   stable object ID, a hierarchy path and a GameObject name as interchangeable, or change an ID just to make a
   lookup work.

## Choose the replacement

- Read the installed Creator SDK's docs. Use a built-in component for supported behaviour; use
  [Visual Scripting](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/visual-scripting/overview.md) for
  supported scene events and nodes, or the page API when it actually supports the feature. Leave unsupported parts
  disabled or manual and say what's missing, rather than inventing a matching API.
- Map each Udon event to the nearest event node by what starts it
  ([Triggering Things](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/visual-scripting/triggers.md)): a
  network event for something that happens becomes a one-shot, a synced variable for something that is becomes space
  state, so a late joiner gets it. The node reference lists nodes that sit in the finder and do nothing; never port
  onto one.
- For a custom event, verify both sides: target, event name, argument count, order and types. Check that variables
  are declared in the right scope and initialized before the event. A guard inside the receiver does not prove a
  caller's arguments are valid.
- Prefer events to per-frame polling. When a repeated callback is necessary, say why, bound its work and measure it
  on the target device. Do not rewrite a graph just because a validator warns about possible cost.
- Follow [drive-unity-with-mcp](../drive-unity-with-mcp/SKILL.md) for the installed bridge. Check whether the graph
  is embedded in the scene or points to a graph asset. Use a supported editor operation or a manual editor change
  when the tool cannot edit that form; do not overwrite the whole graph or edit serialized scene data just to rewire
  a connection. Confirm saved references and overrides by reopening the copy.

## Prove the behaviour

For a shared workshop lamp, test that the switch invokes the right event naturally, that other players see the
right state, and that someone who joins later sees the lamp's current state without replaying the toggle. Test in
this order and report checks separately:

1. Check references, graph structure and the SDK Builder's node allow list on the saved copy.
   Check whether a unit evaluates only as a value before calling an unused control input broken.
2. Reproduce the intended interaction in [Play Mode](../test-in-play-mode/SKILL.md).
3. Repeat with an owner and a non-owner, and verify ownership transfer and late joins where relevant. See
   [test-multiplayer-locally](../test-multiplayer-locally/SKILL.md); single-player Play Mode proves neither
   synchronization nor authority.
4. Repeat on the intended device in a test world, following [test-in-the-app](../test-in-the-app/SKILL.md). Report
   Editor, build, installed-app and multiplayer results separately.

## SDK docs

The SDK's own pages are the source of truth for component fields, limits and APIs; read the page before relying on an API fact here.

- [visual-scripting/overview.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/visual-scripting/overview.md)
- [visual-scripting/triggers.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/visual-scripting/triggers.md)
- [building-in-unity/builder.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/builder.md)
- [javascript-api/scene-api.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/scene-api.md)
- [multiplayer/overview.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/multiplayer/overview.md)
- [multiplayer/local-testing.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/multiplayer/local-testing.md)
