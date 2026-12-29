# Areas that switch off while nobody there is you

Areas that can't be seen from one another (a town and a cave, a harbour and an island) needn't all run at once. Hang
everything an area needs only while its player is there under one object, and switch that object off on each player's own
copy while they are elsewhere. Unlike hiding, this stops its graphs, animations, physics, sounds and lights too, which is
often where the time goes. In a trial with two areas 300 m apart (500 objects and 200 graphs running every frame in each),
one area switched off took the editor's frame from 13 to 17 ms down to 7 to 9 ms (measured on SDK 4.0.50, Play mode on a PC).

It frees no memory: both areas stay loaded, the memory in use was the same before and after in that trial. A world short of memory needs smaller
textures and meshes, or [areas loaded on demand](../build-a-large-world/rooms-on-demand.md); one world can use both. *Needs an app test:* the travel itself, several real players in different areas, and what it
saves on Quest.

Use it for areas a player reaches by a jump or a closed way. Rooms seen from one another only stop drawing
([cull-what-cannot-be-seen](../cull-what-cannot-be-seen/SKILL.md)); a few busy exhibits in one place can rest instead
([resting graphs](../author-creator-graphs/resting-graphs.md)).

## What goes under the switch, and what stays outside

| Under the area's object | Outside it, always on |
| --- | --- |
| Scenery, furniture, machines, their graphs and colliders | The trigger zone that covers the area |
| Lights, particles, ambience and music heard only there | The floor where players arrive and respawn, and the fall guards |
| Mirrors, screens and boards read only there | Anything with a BS Synced Object, all that can be held, seats and vehicles |
| | Graphs that count, time or share something for the room |

- **Synced objects stay outside.** Another player may be moving one while your copy is off, and a whole area of them coming on
  together asks the app to register them all at once, which it may refuse. The same goes for what a player may be holding or
  sitting on as they leave.
- **The floor stays outside** so a player who lands before the area is on has something to stand on.
- **Save the scene with every area on.** The page finds an object once it has been on.
- What a graph under the switch must know on waking it reads from shared state in On Enable, as for a late joiner.
- Baked light is fine under the switch.

## The travel

The kit does it: give each area in `wireAreaTravel` its `scenery`, or call `wireAreaScenery` alone in a world whose players each go
their own way (`altspacevr-kit/features`; [page package](../../docs/page-package.md), Travel between areas). Whichever the world uses, the order is what matters:

1. The view closes ([Transitions](SKILL.md#transitions)).
2. The far area comes on, and only once the app says it has does the player move.
3. The zone they arrive in reports them, and only then does the old area go off. Should the move fail, they still stand in a
   working area.
4. The view opens.

- Each player's own copy decides from where its own player stands, so players can be in different areas at once. A late joiner
  has everything on until a zone reports them.
- Between areas, in no zone, the last area stays on. Cover each area out to where it can first be seen, and leave no gap a player
  can look in from.
- The area where a respawn lands stays on too, since nothing announces a respawn.
- A teleporter, portal or seat exit moves the player without waiting. The area then comes on as they arrive (one frame late in the
  trial), so it may pop into view: move them from the page where that matters.
- What players hold needs [Bring held objects along](SKILL.md#bring-held-objects-along), as in any jump. *Needs an app test:* arriving in a
  vehicle.
- Coming on costs one longer frame: all its objects start at once. In the trial it stayed under 45 ms on a PC; a heavy area on a headset
  can take far longer, which the closed view hides.

## Check it

In Play mode, stand in each area and see in the Hierarchy that only that area (and the respawn area) is on. Then travel both ways,
respawn from the far area, walk out of every zone, and join late while others are elsewhere
([test-multiplayer-locally](../test-multiplayer-locally/SKILL.md)). Measure before and after from the same spot
([measure-performance](../measure-performance/SKILL.md)).
