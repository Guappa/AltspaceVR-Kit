---
name: make-doors-and-lifts
description: "Use when adding doors players open, lifts and elevators that carry them between floors, moving platforms they stand on (a deck, a moving floor, a turntable), or rides and shows everyone sees at the same moment (a tour past scenery, a sky show), including a ride that stays comfortable (constant speed, a cage, a fade for long drops, the world moving past a rider who stands still). Also when other riders lag behind on a moving platform, or trail it on other players' screens."
metadata:
  category: "interaction"
  sdk-checked: "4.0.50"
  sdk-checked-on: "2026-12-25"
---

# Make doors, moving platforms, lifts and rides

## Doors

Doors open for everyone through shared state and start closed. A sliding door moves along its local x (`slide`, signed), a
hinged one turns about its local y (`swing`). A door that blocks a walkway when hinged slides along the wall instead. A door's
spill light is in [light-a-world](../light-a-world/SKILL.md). Whether a door stands open also feeds the room views that decide
what draws (see [cull-what-cannot-be-seen](../cull-what-cannot-be-seen/SKILL.md)).
- For a door, drawer, lid or hatch that moves between set positions, the kit's editor menu saves the positions and adds
  that graph ([make-parts-and-switches](../make-parts-and-switches/SKILL.md)), which also covers a door that takes several
  tries. What follows is the same by hand.
- A door anyone may open needs no page: a graph's On Click sets a space state value, and On Space State Value Changed
  plays the door's Animator (the Networking sample in the SDK's
  [Visual Scripting overview](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/visual-scripting/overview.md), Sample Graphs). On arrival,
  the graph re-applies the room's current state after the Animator initializes: its default pose otherwise overrides
  the synced pose for late joiners. A door gated by who may open it (a VIP area, a grant,
  members) has the page decide and write the state, and the same graph plays it.
- A door that shuts by itself stores when it opened as a shared event rather than open or shut
  ([write-the-page-script](../write-the-page-script/shared-time.md), Shared time): every player's copy closes it at the same
  moment, and a player loading in later finds it shut without anyone having to reset the state.
- Where opening a door should be deliberate (a horror world), the door answers only to the button on the control plate
  beside it, one on each side, never to a click on the doorway: each button is its own UI-layer trigger with a BS Object
  Id sized to the plate, and plays a short click from the plate for players nearby. Every door needs a plate on both
  sides, so a doorway that fills its wall gets its plate on the wall beside it.
- A door's zone counts presence as [write-the-page-script](../write-the-page-script/SKILL.md) does: by the avatar
  part's tag, hands left out, so reaching into the doorway doesn't count as standing in it.

## Moving platforms

For anything players stand on while it moves: a deck, a moving floor, a turntable, a lift's car.

- **Always give it a Ride Zone.** Without one, other riders lag behind on a moving platform: your own ride looks right,
  but everyone else is drawn where the network last had them, trailing the deck. With one, each player's copy draws the
  riders where they stand on its own deck. Add a BS Attached Object with Avatar Attachment Type set to Ride Zone, on the
  platform or a child that moves with it, with a stable BS Object Id and a trigger over all the standing room, tall
  enough to hold a jumping player
  ([Ride zones](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/vr-interaction.md#ride-zones)). It
  only changes how riders are drawn and carries nobody.
- **Let the platform carry its riders by friction.** Make it a kinematic Rigidbody with interpolation on, moved by a
  graph with Move Position or Move Rotation in On Fixed Update. Decks with a Ride Zone that slide,
  rise or turn have carried players smoothly this way in the app.
- **Move it the same way for every player.** The graph works out its place from the shared clock
  ([write-the-page-script](../write-the-page-script/shared-time.md), Shared time), so nothing is sent while it moves and a
  late joiner finds it where it is. If it is a synced object instead, turn `takeOwnershipOnCollision` and
  `takeOwnershipOnProximity` off, or stepping on claims it and it falls.
- **Test it with two players in the app:** one rides, the other watches. A lone rider never sees the lag.

## Lifts

- The car is a moving platform: it needs everything under Moving platforms, its Ride Zone included.
- A ride is shared as where it left from, where it goes and when it started, never as a position: every player computes
  the car's height from that shared event ([write-the-page-script](../write-the-page-script/shared-time.md), Shared time), so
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
- A car the page moves leaves the player behind on a vertical ride, so the page carries the riders:
  whoever stands in a trigger that is a child of the car goes to the car's floor with `TeleportTo` every frame. It needs
  the world's "Scripts may move players" setting on altvr.app, and each call fires `player-teleported` and moves the
  rider's return point. It is the one per-frame call the kit accepts; use it only where friction doesn't carry them.
- With room views, the shaft below the top deck lies in no zone, so a rider standing in the car counts as nowhere or
  still in the zone they left, and the room behind a lower deck's gates doesn't draw (the sky shows through). While the
  car carries a rider, the views drawn are those of the landing zone the car is nearest, a zone the lift table names for
  each deck.
- The car and gate leaves are the only moving parts of the deck and are never batching static; how each is lit (the
  riding car from probes, a leaf in its shut pose) is in [light-a-world](../light-a-world/who-receives-what.md), Who receives what.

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
