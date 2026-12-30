---
name: make-followers
description: "Use when something finds its own way to a target and follows it: a pet that keeps by its owner, an enemy that chases the nearest player, a guide that leads players round, a guard on patrol, a delivery robot. Covers walking on a NavMesh in step for everyone, choosing the target, what reaching it means, and doors and obstacles in its way."
metadata:
  category: "interaction"
  sdk-checked: "4.0.50"
  sdk-checked-on: "2026-12-27"
---

# Make something that follows

A graph walks the character along the NavMesh. One player's copy, the synced object's owner, does the walking and everyone
else sees it move, so it is in one place for all and goes on when that player leaves. The world says whom it goes to and
what happens when it gets there.

1. Bake a NavMesh for the ground it walks with a NavMesh Surface (Unity's AI Navigation package, which the app
   [includes](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/reference/troubleshooting.md)), with the agent's radius
   and height set to the character's.
2. Select the character's top object, its origin at its feet and its model as a child, and run
   `Tools > AltspaceVR-Kit > Make selection a follower`. It adds a Nav Mesh Agent (its speed and turning are yours), a synced
   object and the graph.
3. Set the object variables: `Sight`, how far it notices players; `Reach`, how close counts as reached; and `Places`, the
   scene objects it can be sent to, counted from 0.
4. On the page, `wireFollowers(scene, store, room, { tag, followers, onReached })` (`altspacevr-kit/features`), with
   `followers` naming each object by its name in the scene (`{ Dog: dogObject }`).

The host gives the orders with `order(name, …)`, and `onReached(name, reached)` runs there once each time it arrives:

| Use | Order | On reaching |
| --- | --- | --- |
| A pet | `{ only: [ownerUid] }` | It sits; nothing else to do |
| A chaser | `{ except: outOfTheGame }` | Put that player out and give the order again without them |
| A guide or a patrol | `{ place: 0 }` | The next place, after a pause |
| A guard | `{ place: n }`, and `{ only: [intruder] }` once an alarm goes | Raise it, then back to the patrol |
| An errand | `{ spot: { x, y, z } }` | The next errand; any point on the NavMesh does |
| Sent somewhere at once | `{ stand: { x, y, z } }` | It is there without walking, as at the start of a round |
| At rest | `null` | |

Characters that decide for themselves, or fill in for missing players, are [add-bot-players](../add-bot-players/SKILL.md),
which stands on this.

- `onReached` runs once for each arrival, also when another player takes over the walking. Only when the host leaves as it
  arrives can the next host hear it twice, so check that what it does still applies.
- A copy takes orders of its own under its new name: `followers.` and the object's name, unless you fill in `Key`. Give
  each its own name.
- It picks the nearest allowed player within `Sight`, also through a wall, as it only measures distance; it then walks round
  by the NavMesh. With nobody in sight it ends where it last saw them. Set `Sight` below a storey's height to keep it to
  one floor.
- **Doors.** Bake the NavMesh without the leaves for something that passes through shut doors. For one they stop, put a Nav
  Mesh Obstacle that carves on the leaf.
- It looks around about three times a second on its owner's copy only, and not at all without an order. Give an order only
  while it matters, and keep to a handful of them.
- A target sees it a moment late, so reach for them generously and give a warning first: a sound as it comes, and a speed
  below walking where players should be able to get away.
- Its body's animation is the world's: every copy sees it move, so drive the walk from how far it went since the last
  look, not from the agent, which rests on every copy but one ([build-characters](../build-characters/SKILL.md)).
- Something that moves on a fixed path needs none of this: a Spline Clock Rider or an animation in step
  ([make-doors-and-lifts](../make-doors-and-lifts/SKILL.md), Rides and shows).
- *Needs an app test:* whether it finds other people's avatars in the app, and how smoothly they see it walk. So far it has
  only chased stand-ins in the editor.

## SDK docs

The SDK's own pages are the source of truth for component fields, limits and APIs; read the page before relying on an API fact here.

- [multiplayer/overview.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/multiplayer/overview.md)
- [visual-scripting/overview.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/visual-scripting/overview.md)
- [reference/troubleshooting.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/reference/troubleshooting.md)
