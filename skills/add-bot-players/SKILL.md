---
name: add-bot-players
description: "Use when a world needs bots, computer-run players that act by rules the creator writes: bots that fill empty places in a match, opponents or teammates for a player alone, villagers with a day of their own, animals that wander and flee, guards who react to what they see. Covers which player's page runs them, what happens when that player leaves, how often a bot thinks, what it can see, sending it anywhere, and making room as people join. Asked as: AI bots, computer players, NPCs that decide for themselves."
metadata:
  category: "interaction"
  sdk-checked: "4.0.50"
  sdk-checked-on: "2026-12-30"
---

# Add bots

The kit runs the bots and the world writes what they decide. One player's page, the room's host, thinks for all of them;
the scene's graph walks each one and the app shows it to everyone, so nobody else's page has any work. A character that
only goes to a player or along a route needs no thinking: use [make-followers](../make-followers/SKILL.md).
Dozens at once, such as waves of enemies on a road, are a simulation on every page instead
([write-the-page-script](../write-the-page-script/SKILL.md)).

*Needs an app test:* all of it, on a headset and with two players above all.

## In Unity

1. Bake the NavMesh as [make-followers](../make-followers/SKILL.md) says.
2. Select the top object of every bot there can ever be, each with a name of its own, and run
   `Tools > AltspaceVR-Kit > Make selection bots`. Each becomes a follower. One new object, `Bots`, carries a graph that tells
   the page where every player and bot is and what stands between them.
3. Leave each follower's `Key` empty, and keep its model on a child object, so the page can hide it while the synced
   object stays on.
4. `Walls` on `Bots` holds the layers that block a bot's sight: every solid one but UserLayer9, Grabbable and
   Invisible
   ([layers](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/layers.md)). Put the bots' own colliders there, or they hide each other; the tool names any that aren't.
5. Keep each follower's `Sight` at least as large as `sightMetres`, or a bot sees a player it then can't find. New bots get
   25 m, the page's default; a character that was a follower before keeps its own.

## On the page

```ts
const bots = wireBots(scene, store, room, {
  tag: "park-bots",
  eyes: botsObject,
  bodies: { Ash: ashObject, Birch: birchObject },
  playing: () => botsToFill(["Ash", "Birch"], 6, room.room().size),
  onPlaying: (name, isPlaying) => models[name].SetActive(isPlaying),
  begin: () => ({ stop: 0 }),
  think({ at, order, orderSeconds, reached, memory }, { players }) {
    const seen = players.find(({ inSight, metres }) => inSight && metres < 8);
    if (seen) return { spot: awayFrom(seen.at, at) };
    if (order && !reached && orderSeconds < 20) return order;
    memory.stop = (memory.stop + 1) % stops.length;
    return { spot: stops[memory.stop]! };
  },
});
```

- **`think` is the creator's own part.** It gets the bot and everyone around it, nearest first, and returns an order from
  make-followers' table: a point to walk to, a place, a player to follow, or `null` to rest. Return `bot.order` to carry
  on. It moves nothing itself; whatever else it decides, such as a shot, a word or a score, goes through the world's own
  shared state like a player's action would.
- **It runs in steps**, by default four times a second with a player near and once a second otherwise (`nearSeconds`,
  `farSeconds`, `nearMetres`), and at once on arrival. Between two steps the graph keeps the bot walking.
- **`inSight`** is a clear line within `sightMetres` to one of the four nearest. A world whose bots needn't see sets it to 0.
- **Notice when it is stuck.** `orderSeconds` counts how long it has been under an order: give up after a while and pick
  another, since a point off the NavMesh is never reached.
- **To chase someone, return `{ only: [uid] }`**, not their place at each step: the graph follows a moving player by
  itself and the room hears one order. `reached` names a player only at the first turn after the bot got to them; look at
  their `metres` after that. Bots aren't players to it, so follow another bot by its `spot`.
- Place a bot with `{ stand: point }`, as at the start of a round; `bots.order(name, order)` does it from outside `think`.

| Use | What `think` returns |
| --- | --- |
| Someone who wanders | A new `spot` when the last is reached or takes too long |
| A shy animal | A `spot` away from the nearest player it sees, `null` when nobody is near |
| An opponent | `{ only: [uid] }` for one it can see, the last place it saw them for a while, then a search |
| A teammate | A `spot` beside its player, or the job nobody has taken |
| A shopkeeper | `null` at the counter, a `spot` at the shelf when the world's own state says a customer asked |

## Who plays

- `playing()` runs on every page and must answer the same on each, so work it out from what everyone knows: the players
  in the room, or the round. `botsToFill(names, places, people)` leaves places to players, the last bots going first.
- In a round, give `wireRounds` the option `bots: { names, fillTo }`
  ([run-game-rounds](../run-game-rounds/SKILL.md)) and let `playing()` return the names of the round's players with
  `isBot` that aren't out. They then keep their place until the round ends, and players join the next one.
- Tell players who is a bot, by its name or a mark over it.

## When the host leaves

The next host thinks for them from then on. Each bot stands still for about a second and starts with new notes from
`begin`, as `memory` lives on one page. What must last, such as a score, a bot's health or what it carries, goes in the
world's shared state ([share-state-and-sessions](../share-state-and-sessions/SKILL.md)), never in `memory`.

## Fair and bearable

- A page answers faster than any player. Wait a moment between seeing and acting, and miss now and then.
- Keep them out of a player's face: stop a step short and never crowd a doorway or the spawn.
- Each bot costs its host path finding and, while it is seen, its animation everywhere. Start with a few, measure on
  the lowest headset ([measure-performance](../measure-performance/SKILL.md)), then add.

## Check it

1. Alone: each bot walks, arrives, and goes on after a dead end.
2. With two players: both see the same bots in the same places; then the host leaves and they go on.
3. A player joins and leaves: a bot gives way and comes back.
4. The page's console names a bot whose rules failed, one the scene doesn't know, and a graph that doesn't answer.

## SDK docs

The SDK's own pages are the source of truth for component fields, limits and APIs; read the page before relying on an API fact here.

- [multiplayer/overview.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/multiplayer/overview.md)
- [visual-scripting/overview.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/visual-scripting/overview.md)
