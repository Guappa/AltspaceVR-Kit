---
name: port-udon-behaviour
description: "Use when moving a VRChat world, Udon, UdonSharp or other existing Unity behaviour to Altspace: preserve authored values, choose supported Creator SDK equivalents, and verify events, ownership and late joins separately."
metadata:
  category: "interaction"
  sdk-checked: "4.0.48"
  sdk-checked-on: "2026-12-22"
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
4. For each action, pair the original receiver and its replacement with the exact targets that should change
   and a neighbour that should not. Follow any saved link from a proxy to its backing behaviour. Check the
   child that gets the hit as well as the parent holding the logic. Preserve explicit false and empty overrides.
   For duplicate switches, establish whether they share just the logic or also a lamp and a state key.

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
- For a delayed event, send it again before the first finishes. Match whether the original queues, replaces
  or ignores the second request. Reset during the wait and check that stale work cannot undo the reset.
- Prefer events to per-frame polling. When a repeated callback is necessary, say why, bound its work and measure it
  on the target device. Do not rewrite a graph just because a validator warns about possible cost.
- For a graph, use [author-creator-graphs](../author-creator-graphs/SKILL.md) to trace the instance, its wires
  and any shared asset in the editor. With a bridge, check its [supported operations](../drive-unity-with-mcp/SKILL.md)
  first. Reopen the copy and confirm the saved references and overrides.

## Compare the actual action

- **Player trigger:** walk the player into the [zone](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/visual-scripting/triggers.md),
  out and back in. Trace the entering collider to the player it represents, the local or remote filter and the
  receiver on each client. Count effects per crossing. Try a loose prop and a second player separately. For a
  local teleport, only the entrant should move. A test collider or a direct call doesn't prove player detection.
- **Movement:** compare the original and replacement from the same starting pose. Check the actual target's
  world position and rotation at the destination and again after motion resumes. Check remaining linear and
  angular velocity against the original. Matching enabled component counts won't catch the wrong body moving.
- **Ownership:** for each source ownership check, ask whether it grants permission, selects the writer of a
  [synced object](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/multiplayer/overview.md#synced-objects)
  or just chooses who sees an effect. Don't give the requester all three roles by default. With matching
  [client and world revisions](../test-multiplayer-locally/SKILL.md), try a denied request and transfer
  ownership during a delayed action. Check on both clients that the former writer stops and a stale
  completion cannot move the object back. Don't add per-frame writes to hide a disagreement.

## Prove the behaviour

For a shared workshop lamp, press the switch and count the chime at each intended listener. Check the
sender too: a local effect and a message handler could both play it. Compare the lamp on both clients
and check that a late joiner sees its current state without replaying the toggle. Test in this order:

1. Check references, graph structure and the [Builder checklist](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/builder.md)
   on the saved copy, including [node support](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/visual-scripting/overview.md#build-validation).
   Check whether a unit evaluates only as a value before calling an unused control input broken.
2. Reproduce the intended interaction in [Play Mode](../test-in-play-mode/SKILL.md).
3. Repeat with an owner and a non-owner, and verify ownership transfer and late joins where relevant. See
   [test-multiplayer-locally](../test-multiplayer-locally/SKILL.md) and check what
   [local testing](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/multiplayer/local-testing.md)
   covers. Single-player Play Mode proves neither synchronization nor authority.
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
