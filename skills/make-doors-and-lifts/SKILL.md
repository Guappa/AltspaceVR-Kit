---
name: make-doors-and-lifts
description: "Use when adding doors players open, lifts and elevators that carry them between floors, or rides and shows everyone sees at the same moment (a tour past scenery, a sky show), including a ride that stays comfortable (constant speed, a cage, a fade for long drops, the world moving past a rider who stands still)."
metadata:
  category: "interaction"
  sdk-checked: "4.0.50"
  sdk-checked-on: "2026-12-25"
---

# Make doors, lifts and rides

## Doors

Doors open for everyone through shared state and start closed. A sliding door moves along its local x (`slide`, signed), a
hinged one turns about its local y (`swing`). A door that blocks a walkway when hinged slides along the wall instead. A door's
spill light is in [light-a-world](../light-a-world/SKILL.md). Whether a door stands open also feeds the room views that decide
what draws (see [cull-what-cannot-be-seen](../cull-what-cannot-be-seen/SKILL.md)).
- A door anyone may open needs no page: a graph's On Click sets a space state value, and On Space State Value Changed
  plays the door's Animator (the SDK's Networking samples in the
  [multiplayer overview](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/multiplayer/overview.md)). On arrival,
  the graph re-applies the room's current state after the Animator initializes: its default pose otherwise overrides
  the synced pose for late joiners. A door gated by who may open it (a VIP area, a grant,
  members) has the page decide and write the state, and the same graph plays it.
- A door that shuts by itself stores when it opened as a shared event rather than open or shut
  ([write-the-page-script](../write-the-page-script/SKILL.md), Shared time): every player's copy closes it at the same
  moment, and a player loading in later finds it shut without anyone having to reset the state.
- Where opening a door should be deliberate (a horror world), the door answers only to the button on the control plate
  beside it, one on each side, never to a click on the doorway: each button is its own UI-layer trigger with a BS Object
  Id sized to the plate, and plays a short click from the plate for players nearby. Every door needs a plate on both
  sides, so a doorway that fills its wall gets its plate on the wall beside it.
- A door's zone counts presence as [write-the-page-script](../write-the-page-script/SKILL.md) does: by the avatar
  part's tag, hands left out, so reaching into the doorway doesn't count as standing in it.

## Lifts

- A ride is shared as where it left from, where it goes and when it started, never as a position: every player computes
  the car's height from that shared event ([write-the-page-script](../write-the-page-script/SKILL.md), Shared time), so
  all copies agree and a late joiner finds it where it really is. A call while a ride
  is running is ignored, and a deck that isn't built yet has its button dark and refuses.
- The phases run gates closing, car moving, gates opening, each with its own sound (a clank as they shut, the motor loop
  switched on only while moving, a chime where it arrives).
- A ride stays comfortable when it moves at one constant speed with short, rare changes of speed (the inner ear feels
  acceleration, not speed), and when the car has walls, a cage or a frame round the rider, so most of the view moves
  with them ([locomotion comfort](https://developers.meta.com/horizon/design/locomotion-comfort-usability/)). A long
  drop (several decks, a mine shaft) fades to black, carries the rider in one teleport and fades back
  ([make-scene-transitions](../make-scene-transitions/SKILL.md)) rather than riding the whole way. The comfort pass:
  [design-for-comfort-and-access](../design-for-comfort-and-access/SKILL.md).
- A rider is whoever stands in a trigger that is a child of the car, so it moves with it. While the car moves, the rider is carried with `TeleportTo` to the car's floor every frame (it needs the world's
  "Scripts may move players" setting on altvr.app, and it is the one per-frame call the kit accepts, for lack of a
  native way): a
  moving collider alone leaves the player behind on a vertical ride (each call fires `player-teleported` and moves their
  return point). A BS Attached Object set to Avatar Attachment Type Ride Zone moves nobody, whatever the docs suggest; it
  only makes other players draw the rider relative to the car, so add it as well (with a trigger over the floor tall
  enough to hold a jumping player, a stable BS Object Id, and the car moving the same way for every player). If the car
  is a synced object, turn `takeOwnershipOnCollision` and `takeOwnershipOnProximity` off, or stepping in claims it and it
  falls.
- With room views, the shaft below the top deck lies in no zone, so a rider standing in the car counts as nowhere or
  still in the zone they left, and the room behind a lower deck's gates doesn't draw (the sky shows through). While the
  car carries a rider, the views drawn are those of the landing zone the car is nearest, a zone the lift table names for
  each deck.
- The car and gate leaves are the only moving parts of the deck and are never batching static; how each is lit (the
  riding car from probes, a leaf in its shut pose) is in [light-a-world](../light-a-world/SKILL.md), Who receives what.

## Rides and shows

- **Move the world, not the rider.** On a ride longer than a lift's hop (a tour, a sleigh over rooftops, a dark ride),
  the rider stands still on a floor or a seat and the scenery passes them, played by a scene Animation or Timeline. The
  page starts it and never carries anyone along frame by frame, so nothing jitters through the asynchronous bridge and
  the rider's inner ear has nothing to disagree with. Riders are whoever stands in the boarding zone at the moment of
  departure; each is teleported once onto the ride's own floor and once back at the end
  ([scene settings](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/scene-settings.md), Player
  Control Methods), to the spot matching where
  they stood. A ride set built far from the rest of the world keeps its sound and sight to its riders with no culling
  to write. The comfort pass the ride must meet: [design-for-comfort-and-access](../design-for-comfort-and-access/SKILL.md).
- A vehicle players sit in that runs a fixed loop (a train, a carousel) needs no page at all: a Spline Clock Rider on a
  kinematic Rigidbody carries its seated players, in step on every screen
  ([multiplayer overview](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/multiplayer/overview.md), Shared time).
- **One shared start.** Whoever starts a ride or show writes one record (`stampedAt` and the countdown's
  `leadSeconds`) through the host; every page turns it into a start with the kit's `timelineStartedAt` (a start heard
  live counts from now, one read on joining from its stamp) and plays the cues with `runShow`
  (`altspacevr-kit/features`). A player arriving mid-show gets the cue under way and how many seconds into it, which
  goes to the Animator as `CrossFadeInFixedTime`'s offset, so they see the frame everyone else sees.
- Every rider's own page brings them home: at the end, when they press the ride's leave sign, and when the ride is
  stopped early, so nobody is left on a still floor far out. A rider who respawns mid-ride is off it.
- Effects a show fires (bursts of sparks, a rumble) come from scene-built pools the page places and switches on, as
  [build-game-props-and-effects](../build-game-props-and-effects/SKILL.md) says.

## SDK docs

The SDK's own pages are the source of truth for component fields, limits and APIs; read the page before relying on an API fact here.

- [components/vr-interaction.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/vr-interaction.md)
- [building-in-unity/tags.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/tags.md)
- [multiplayer/overview.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/multiplayer/overview.md)
- [javascript-api/scene-settings.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/scene-settings.md)
