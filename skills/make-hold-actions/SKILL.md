---
name: make-hold-actions
description: "Use when players hold a button near a thing for a few seconds to complete an action while a progress bar fills: revive a teammate, repair a generator, capture a flag, open a crate, disarm or plant a device, charge something up. Also when a hold must stop as the player walks away or is hit, or a player can't keep a button held."
metadata:
  category: "interaction"
  sdk-checked: "4.0.50"
  sdk-checked-on: "2026-12-27"
---

# Make hold actions

A player stands by a thing and holds the grab; a bar fills; letting go, walking off or being hit empties it; a full bar
does the deed once for everyone. Reviving, repairing, capturing, opening and disarming are all this, with a different
`offered` and `onDone`.

- **A press that needs no wait** is the app's own click or grab ([triggers](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/visual-scripting/triggers.md)), and a thing
  only one player ever sees can be a graph alone. The kit adds what a shared hold needs: one hold at a time, the others
  seeing it, and the host checking it.
- **The graph does the hold.** `Tools > AltspaceVR-Kit > Build hold graph on selection` puts one graph on the bar's top
  object, which stays active: it listens for the hand's grab, times the hold, stretches the child named `Fill` through an
  Animator and tells the page when it begins, stops and is done. It rests between events, and one graph and one bar serve
  every action in the world. `Fill` is an empty object at the end the bar grows from, scale 1, with the bar's shape under it.
- **The page says what is there to do.** `wireHoldActions(scene, room, { tag, graph: "hold", holder, actions, offered,
  onDone, onOffer })` (`altspacevr-kit/features`) watches each action's trigger zone and tells the graph how long the one
  within reach takes. `offered(name, uid)` is the world's rule: is this teammate down, is this flag not already ours, does
  this player have the tool. `onOffer` moves the bar and its words there and turns it to the player.
- **The host has the last word.** It checks that the hold lasted long enough and is still `offered`, then calls `onDone`
  once, where the world changes its own state. Two players who finish together don't do it twice.
- Shape each zone to the room. A plain distance reaches through walls and floors.
- `onWorkers(name, workers)` runs on every page with who is working and how far, for a second bar others see, a sound, or
  a capture that runs only while one side is there.
- Call `interrupt()` when the player is hit, stunned or put out. Progress never carries over to another thing.
- **Every hand and device.** Either hand's grab works, and E, G or H on a keyboard. Players who can't keep a button held
  get press-to-start, press-to-stop through `tapInstead`; give it a switch among the world's comfort settings
  ([design-for-comfort-and-access](../design-for-comfort-and-access/SKILL.md)). Write the action on the bar, so its
  colour never says it alone.
- Lengths of 2 to 6 seconds read as work without boring anyone; we recommend trying the shortest that still leaves
  others time to react.
- *Needs an app test:* the graph, the bar and the keys have not run in the app or in Unity's Play mode; the page's half
  has run in the kit's own tests.

## SDK docs

The SDK's own pages are the source of truth for component fields, limits and APIs; read the page before relying on an API fact here.

- [visual-scripting/triggers.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/visual-scripting/triggers.md)
- [visual-scripting/javascript.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/visual-scripting/javascript.md)
- [javascript-api/scene-events.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/scene-events.md)
