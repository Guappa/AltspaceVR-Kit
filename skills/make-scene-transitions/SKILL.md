---
name: make-scene-transitions
description: "Use when players travel between areas or worlds: fades to black, loading covers and indicators, travel effects and walk-through portals. Also when a teleport leaves a held object behind, or it flies after the player and drags them into a wall, or far-apart areas should switch off while the player is elsewhere. Asked as: fade to black when players teleport, a portal to another area."
metadata:
  category: "interaction"
  sdk-checked: "4.0.50"
  sdk-checked-on: "2026-12-25"
---

# Make scene transitions

## Transitions

- For an area loaded on demand, check [the landing and return](../build-a-large-world/rooms-on-demand.md) on each client
  before opening a portal or carrying anyone. A loading cover can't supply a missing floor.
- A doorway between two areas can be a walk-through portal pair ([easy prefabs](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/easy-prefabs.md)): the player
  keeps walking through it with no stop or fade, so it needs no transition. Keep fades and loading covers for travel
  that jumps. What they hold still needs [the graph below](#bring-held-objects-along).
- Any jump or hitch is covered: fade to black before the player is moved or anything heavy loads, keep the head tracked
  the whole time, play sound while the view is black, and fade back once the far side is ready
  ([maintain head tracking](https://developers.google.com/vr/develop/unity/guides/maintain-head-tracking)). The cover is
  an unlit black shell on the head (an inside-out sphere attached at `HEAD`,
  [player setup](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/player-setup.md)) faded by a clip
  the page starts, never by the page per frame. *Needs an app test:* a graph on On Player Teleported can start the
  same fade for every jump, the app's own included, with no page. A wait longer than the fade shows a loading indicator fixed in the world
  in front of the player, not pinned to the view, so the room around it still answers their head; Meta lists blinks and
  environmental sound among the ways to soften a teleport
  ([locomotion comfort](https://developers.meta.com/horizon/design/locomotion-comfort-usability/)).
- Players who go where they like need only the SDK's portals and teleporters. For a room that moves between areas together
  (a round that starts in another area, a reset back to the first one) the kit's `wireAreaTravel`
  (`altspacevr-kit/features`) adds one area for everyone: the host
  decides the room's area, every page moves its spawn point with it, and a player standing in another area is carried
  once per decision, after a joiner's room settles, behind the kit's `travelVeil` where the world has one. Decide with
  `carry` only when the moment needs everyone there; a decision without it just moves where a respawn lands. Its
  optional doorway is a walk-through zone that carries a player into the current area while the host holds it open.
  Carrying needs the world setting in [configure-world-settings](../configure-world-settings/SKILL.md) (Scripts may
  move players). Players who belong in different places at once (a lobby, two teams, those who are out) are in
  [run-game-rounds](../run-game-rounds/SKILL.md), Player groups.
- Areas that can't be seen from one another can each switch off whole, graphs included, while this player is elsewhere, and be
  ready before the view opens on arrival: [switched-areas.md](switched-areas.md).
- Back at spawn unexpectedly? Compare a normal join, [fall recovery](../keep-players-in-bounds/SKILL.md) and
  deliberate travel. For each, note the last input or trigger, whether the room or session changed, and any host
  decision to carry the player. Compare the player's world position, facing and remaining motion just before and
  after arrival. The landing point alone doesn't tell you what moved them.
- How a thing in the world changes state (an Animator transition, a particle effect ending, a tint easing) is in
  [build-game-props-and-effects](../build-game-props-and-effects/SKILL.md), State changes.

## Bring held objects along

A teleport moves the player's body and hands but leaves what the hands hold where it was. The grip then hauls the object
across in the next physics step: it streaks after the player, catches on a wall and drags them off their landing spot, or
pins them there. Every world with something to hold and a way to be teleported can meet this, whatever does the
teleporting: a teleporter pad, a walk-through portal, a graph, the page's `TeleportTo`, a spawn, a seat's exit or the
fall safety net.

Walking through a portal with a prop in the hand works in the app. *Needs an app test:* every other way of being
teleported, the left hand, one object held in both hands, and how a second player sees it. In the editor's Play mode on a
PC, with the right hand, 66 of 66 trips kept their hold with the graph below and 7 of 62 without it, and in a full scene
10 of 10 teleports and 37 of 37 walks through a portal did.

One graph on one object, in the scene from the start, covers them all, since it needs no knowledge of what moved the player:

1. **Find the local player's hands once.** Overlap a sphere of arm's reach round the local user's position on the hand
   layer ([layers](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/layers.md)). The colliders tagged
   `BSLocalCharacterLeftHand` and `BSLocalCharacterRightHand` are theirs; keep each one's attached Rigidbody. Read no
   other player's hands: each player's copy of the graph looks after its own player.
2. **On Fixed Update, remember the hold.** A hand holds something while its `ConfigurableJoint` has a `connectedBody`. Store
   that body, and its position, forward and up measured from the hand.
3. **On On Player Teleported, put it back** ([triggers](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/visual-scripting/triggers.md)). Give the
   same body that place and turn from the hand's new pose, and the hand's linear and angular velocity. The event comes
   when the hands are already across and before the next physics step, so one move is enough.

- Read and write `Rigidbody.position` and `rotation`, never the Transform's: a hand's Transform stays behind until the next
  physics step.
- Skip a kinematic body, a body taken since the last step (nothing is remembered for it yet) and a body already moved for
  the other hand. Skip a body that hangs on a joint of its own too (a wrecking ball on a beam): the move tears it off.
- Two short moves fire no event, so the graph doesn't cover them: the player's own teleport hop, where in the same test a
  heavy crate trailed for one step, and sitting down, where a held prop trailed the player for a moment and settled.
- **A walk-through portal needs one thing more.** Hands and held objects trail the head, so they can arrive inside the
  wall behind the exit. While the player is in the doorway, add that wall's layer to `excludeLayers` on the local hands and on
  the bodies their joints hold, and take it off once they are clear. Never do it for everything near the player, or
  thrown objects leave through the wall.
- **Test it far and heavy.** Hold a heavy object, then a light one, and teleport 8 m or more: a short trip often passes
  without the graph. Log the distance from hand to object on every physics step, since an object can fly off and
  be back in the hand by the time you look.

## SDK docs

The SDK's own pages are the source of truth for component fields, limits and APIs; read the page before relying on an API fact here.

- [components/rendering.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/rendering.md)
- [building-in-unity/easy-prefabs.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/easy-prefabs.md)
- [components/audio.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/audio.md)
- [building-in-unity/layers.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/layers.md)
- [visual-scripting/triggers.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/visual-scripting/triggers.md)
