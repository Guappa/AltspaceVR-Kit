# Let graphs rest when nobody needs them

A graph with an On Update node runs every frame on every player's device, also when its exhibit is three rooms away: hiding what
can't be seen stops the drawing, never the graph. One costs next to nothing, but they add up. In a world with about 240 graphs they
took 11 ms of a 15 ms editor frame on a PC, more than everything drawn; letting them rest took the frame to 10 ms (measured
on SDK 4.0.50). The world ran smoothly in the app on a PC laptop afterwards, together with other savings. *Needs a headset
test:* what it saves on Quest.

It suits anything many of which stand around: machines and exhibits, arcade and board games, characters and animals, shop
counters, doors with moving parts, ambient movement.

## Before anything rests

- Measure first: stand where players gather in Play mode and run `Tools/AltspaceVR-Kit/Measure graph cost`
  ([measure-performance](../measure-performance/SKILL.md), Measuring in the editor). Start with the kinds of graph at the top.
- Leave the frame event out where an [event](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/visual-scripting/triggers.md)
  can do it. The SDK advises the same ([performance](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/reference/performance.md)).
- What only has to be checked now and then needs no frame event either: a loop that waits a fifth of a second between looks,
  started from On Enable with Coroutine ticked. Make the first wait a random part of one, so copies don't all look at once.

## How a graph rests

Keep three numbers in object variables: `nextLook`, `runsFrom` and `awakeUntil`, all 0 at the start.

1. On Update, compare the time with `runsFrom`, and stop there while it is earlier. That comparison is all a resting graph costs.
2. When the time has passed `nextLook`, look for a reason to be awake (below), and set `nextLook` to 0.2 to 0.3 s from now,
   drawn at random so the world's graphs don't all look in the same frame.
3. With a reason, set `awakeUntil` to 6 s from now: long enough for a door, a lid or a sound to end what it began. Each later look
   renews it. Every graph takes its first look in the frame the world loads, so let that one buy only 1 s.
4. Set `runsFrom` to 0 while `awakeUntil` lies ahead, so the graph runs every frame, and to `nextLook` otherwise.
5. The rest of the graph runs on from there.

| Reason to be awake | Example |
| --- | --- |
| The local player's head is near, as far as the movement can be seen or heard | A machine in the next room |
| This player holds, rides or owns something of it | A vehicle being driven |
| Something goes on whoever is near | A round, a thing on its way home, a sound fading out |

Something that can't wait for the next look (a hit, a press) sets `runsFrom` to 0 and `awakeUntil` to
6 s from now, from its own event. With `runsFrom` alone it would run one frame and rest again.

## What stays right

- Events are always heard, resting or not: clicks, grabs, triggers, messages and changes in space state. Rounds, clocks and results
  belong on those, never on the part that rests.
- What others see is worked out from what is shared (space state, a shared start time), not from what the graph did last frame, so
  a player who walks up, teleports in or joins late finds it right within one look.
- A step that adds up time uses the time since it last ran, or starts afresh. Nothing may jump, or play its sound again, on waking.
- One resting graph to an object, since object variables belong to the object: a second one gets a child object of its own.
- Declare every variable on the object. The app stops a graph with an error at one nobody declared.
- Some graphs must not rest: what carries players or moves them (moving floors, swimming), and what would pop into view.

## Check it

Stand still away from it until it rests, start its round, walk off for longer than it stays awake, come back and end the round. Then
join late while it runs ([test-multiplayer-locally](../test-multiplayer-locally/SKILL.md)). Measure again from the same spot.
