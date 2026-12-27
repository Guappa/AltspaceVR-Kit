---
name: make-parts-and-switches
description: "Use when players open, pull, turn or switch things: parts that move between set positions (a drawer, lid, cupboard, hatch, lever, valve or bridge) with things inside that show once they open; a thing that takes several tries or a wait before it opens (a stuck hatch, a lock, a safe, a machine that warms up) and shuts again by itself; and a switch that changes a whole area some seconds later and can be changed back (lights, water, power, an alarm)."
metadata:
  category: "interaction"
  sdk-checked: "4.0.50"
  sdk-checked-on: "2026-12-27"
---

# Make parts and switches

Three pieces that work alone or together: what a thing looks like as it moves is a graph, and what players may do with it,
where that needs deciding, is the page.

## Parts that move between positions

A drawer, a lid, a two-leaf cupboard, a lever with three settings, a valve and a drawbridge are one thing: a part with
saved positions, and a click asks for the next. It needs no page.

1. Select what moves (the leaf, not the frame), with its origin where it turns, standing at rest. Run
   `Tools > AltspaceVR-Kit > Moving parts > Save this pose as the next position`.
2. Move or turn it in the Scene view and save again, once for each position. A turn of half a circle needs one on the way.
3. Run `Show the next position` until it rests again, before saving or baking.

- One graph asset serves every part. It rests until the part's number changes in space state, eases the part there and
  stops. Someone who arrives finds each part where the room has it. The part's object variables hold the rest: `Seconds`
  for each step, `Sound`, `Contents` and `At rest`.
- **Sounds.** `Sound` is an Audio Source, the part's own when it has one, and plays its clip as the part sets off. To sound
  different each way, fill the list `Sounds` with one clip for each position it heads for: the first for shutting, the
  second for opening. A lever with three settings takes three. An empty place plays the source's own clip.
- **Contents.** An object named `Contents`, under the part or beside it, is off while the part rests, so a hundred shut
  drawers don't draw what is in them. Keep it for what stays there. A thing players take away stays out of it, or it
  vanishes from their hand as the drawer shuts. What only some players may know of isn't safe there: everyone's copy has it.
- **At rest.** An object named `At rest`, under the part or beside it, is the opposite: there while the part rests, gone as
  soon as it sets off. Use it for a collider that blocks a doorway only while the door is shut, a seal or steam over a
  closed lid, or a cheap one-piece front in place of a shut cabinet. A collider comes back as the part comes to rest, so
  keep it thin and look at what happens to a player standing there.
- Saving or showing a position finds both by name, also when they were added later: after adding one, run `Show the next
  position` until the part rests again. Parts that move apart each need their own, as the last one moved decides for both.
- **Moving together.** Parts given the same `Key` move together, so one click opens both leaves of a cupboard and a lever
  lowers its bridge; give them equal numbers of positions. A `Key` left empty is the part's own, also after it is copied.
- **Who decides.** Clear `Moves on click` and the page moves the part instead, by writing its number as text under a `Key`
  you named: `store.write("parts.hatch", "1", "Hatch")`.
- The click box is a child named `Press` on the UI layer, which players walk through. What must block the way needs a
  collider of its own on the moving shape. Give small parts a larger box, so a pointer hits them from a seat.
- A leaf that moves shows the light it was baked with, or none; [light-a-world](../light-a-world/SKILL.md) says how moving
  parts are lit. Look at every part open before a bake, for what its inside shows.
- Lifts, decks players stand on and rides need more: [make-doors-and-lifts](../make-doors-and-lifts/SKILL.md).

## Things that give way

`wireGivingWay(scene, store, room, { path, tag, things, allowed })` (`altspacevr-kit/features`) keeps, for everyone, how
often a thing was tried and whether it stands open. Each thing's rule is a few numbers:

| Use | Rule |
| --- | --- |
| A stuck hatch | `{ tries: 3, pauseSeconds: 1.5, forgetSeconds: 10 }` |
| A safe that whirs, then opens | `{ tries: 1, waitSeconds: 8, closesAfterSeconds: 30 }` |
| A bolted door that takes a while to bolt again | `{ tries: 3, pauseSeconds: 1.5, mendSeconds: 20 }` |
| A piñata, a tree to fell | `{ tries: 12, pauseSeconds: 0.5 }` |

- Everyone's tries count together and two in one moment count once; the pause holds for all of them. `attempt`, `close`
  and `open` answer at once with a refusal and a sentence to show.
- `allowed(name, want, uid)` says who may: `open` skips the tries, for a key holder or the side with the handle.
- `subscribe` moves the part and plays the rattle. On the host, write the part's number as it opens and closes; on every
  page, play a shake or a sound when `tries` goes up, and not for a call whose `live` is false.
- A thing one player works at by holding a button is [make-hold-actions](../make-hold-actions/SKILL.md).

## Switches with a delay

`wireDelayedSwitches(scene, store, room, { path, tag, switches, allowed })` is one shared on or off for a whole area, with
time to get away between the press and the change: `{ startsOn: true, offDelaySeconds: 15 }` for a building's lights,
`{ onDelaySeconds: 5, returns: { to: "off", afterSeconds: 60 } }` for a sprinkler or an alarm that ends by itself.

- However many levers work it, there is one switch. `turn(name, "on")` from any of them; asking for the state it is in
  calls off a change under way.
- `offRestSeconds` is how long after a change nobody can turn it off, and `onRestSeconds` the same for on. With
  `{ startsOn: true, offDelaySeconds: 15, offRestSeconds: 30 }` the lights can come back at once, and not go straight out again.
- What the area does is the world's: from `subscribe`, turn the lights' and emissive materials' roots on or off, or call a
  look from [switch-the-world-look](../switch-the-world-look/SKILL.md) for fog, ambient and baked light. A switch for one
  thing with no delay is a graph and a space state value ([triggers](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/visual-scripting/triggers.md)).
- `view(name).changesIn` gives the seconds left, for a countdown, a warning light or a rising hum. Say it with a sound and
  a sign too, never by colour alone.
- Leave enough light to walk by, or a player in a headset loses the floor
  ([design-for-comfort-and-access](../design-for-comfort-and-access/SKILL.md)).

Both features' `reset()` is the host's, for a round that starts afresh ([run-game-rounds](../run-game-rounds/SKILL.md)).

*Needs an app test:* the page's half has run in the kit's own tests and the parts' graph in Unity's Play mode with a
stand-in for the room, never in the app, on a headset or with two real players.

## SDK docs

The SDK's own pages are the source of truth for component fields, limits and APIs; read the page before relying on an API fact here.

- [visual-scripting/triggers.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/visual-scripting/triggers.md)
- [multiplayer/overview.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/multiplayer/overview.md)
- [building-in-unity/layers.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/layers.md)
