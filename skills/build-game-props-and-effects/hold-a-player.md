# Hold a player still in a pose

For freeze tag, a stun, being knocked out until a teammate comes, being caught, or a still pose for a photo or a story scene. The app's
Lock Player Position node ([Visual Scripting](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/visual-scripting/overview.md)) and
`SetCanMove` ([scene settings](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/scene-settings.md)) stop a player
moving, and are enough where the pose doesn't matter. For a pose everyone sees, use a hidden
[seat](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/seats.md): the player
sits in the air on a seat nobody sees, in the pose it holds, and everyone sees them on it. It holds two people's players in the app
(SDK 4.0.50); hits under lag and at the same moment were tried only in SDK local multiplayer.

Ask the creator whether players should be held at all. Being unable to move is unpleasant: keep it short (5 s here), show the time
left, give a safe time after it (3 s here), and never let one player hold another for good
([design-for-comfort-and-access](../design-for-comfort-and-access/SKILL.md)).

## The seats

- Park a few seats under the floor, out of reach, one for each player who can be held at once. Each is a kinematic Rigidbody with a BS
  Object Id and a BS Synced Object, its ways of changing owner by touch, nearness and grab all off, and no reset.
- Turn Unseat On Move and Unseat On Jump off, Use Exit Position on, and Personal Pose to Use Seat Pose. Give it a click collider that is
  switched off, so nobody can sit on it by hand.
- **Put the seat's origin at the player's eyes, not at a cushion**, and author the pose from there. The seat then holds the same way on the
  ground, on a slope, in the air and in water, and the view stays where it was. Limp reads best with the hips bent, the knees loose
  and the arms hanging, with a slow sway as a looping pose. The head follows the player's own view whatever the pose, and in
  a headset the hands follow the controllers.

## Holding someone

No one can seat another player: only a player's own copy can. So whoever hits tells everyone who was hit with a
[one-shot](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/multiplayer/overview.md#one-shots), and the graph on the struck
player's copy does the rest. It never comes back to its sender, so the hitter's copy plays its own effects. Anyone can send a one-shot, so drop one that is short or odd.

1. Do nothing if this player is already held, still safe or waiting for a seat. Mark them as waiting before asking for one, and clear it on
   every way out, or a second hit during the wait claims a second seat.
2. Pick a free seat at random, not the first: two players struck at once then seldom want the same one. Take its ownership.
3. **Wait until the seat is this player's** before moving it, or its old owner pulls it back. Ask again each second, give up after about 4,
   and draw another seat if someone else got this one. Under lag this takes a second or two.
4. Let go of what both hands hold (Release Grab): a held object keeps its arm stretched out whatever the pose.
5. Move the seat to the player's eyes, turned the way they look and upright, sit them down, and switch their teleport off.
6. Keep setting the seat's place while they are held: for a moment after the handover its last place under the old owner can still arrive.

## Letting go

- Feel for the ground with a ray down from the seat, set the exit point's height by it, and only then stand them up. Over water with no
  floor near, set the feet no more than 1.3 m under the eyes, or the view goes under.
- Switch teleport on again and start the safe time on every way out: the time is up, a teleport or respawn took them off early, or no
  seat came.
- Standing up swings the hands from the pose back to the player's own. Anything that reads hand movement (swimming strokes, throwing,
  climbing) ignores it for half a second.
- Say why a hit did nothing (already held, still safe, no free seat) where players can read it. Otherwise it looks broken.

## Check it

- Alone: a button that holds the player who presses it, on flat ground, a ramp, in the air, in water, in a vehicle, and with something
  in each hand. The eyes should move a few centimetres at most, and the feet land clear.
- With two players: hits both ways, both at the same moment, right after joining, and with lag
  ([test-multiplayer-locally](../test-multiplayer-locally/SKILL.md)). A player who leaves while held can keep their seat taken for half
  a minute, so have a seat to spare.
- In the app: what the other player sees, since local multiplayer draws no real avatars.
