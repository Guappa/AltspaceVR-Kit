# Hollow shells, cages and floaty bounces

## Hollow shells and cages

- A shell a player stands inside (a hamster ball) is many separate convex mesh colliders, one curved tile each, under
  one Rigidbody: an inverted sphere fills solid when the app makes it convex. Sixty tiles on a 2.8 m ball stayed hollow
  and rolled at walking pace in an editor simulation, with a player of 36 kg inside a 10 kg ball. Freeze no rotation on
  a ball that should roll. *Needs an app test:* the walk itself.
- A closed shell keeps its player out as well, so the owner's graph opens and closes it: the tiles' colliders off and
  the body kinematic while open, on once a capsule check at the middle finds the player's body, and off again on a
  trigger pull while held. Only the owner's copy decides, so each rider spawns their own. *Needs an app test.*
- A cage to drop over a player is a box collider for each wall and the roof, with no floor collider. Keep the
  colliders' weight low by shape, as a custom centre of mass is lost when the item spawns.
- Nothing on an item stops a grab: every collider can be held, and the graph nodes an item may use have no way to
  release a hand ([what content may use](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/what-content-may-use.md)). A
  kinematic body can't be pushed, yet a hand still lifts it. A grabbed collider with no Rigidbody holds the hand to the
  world like a climbing handhold ([VR interaction](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/vr-interaction.md)), so leaving
  the Rigidbody off may make an item nobody can lift. *Needs an app test.*

## A slow, floaty bounce

- Settings alone can't make a light ball drift: Unity gives no bounce below the project's
  [bounce threshold](https://docs.unity3d.com/ScriptReference/Physics-bounceThreshold.html), which the app owns, gravity
  is only on or off for each body, and damping slows the glide along with the fall. A bubble tuned that way made a few
  bounces and stopped dead (seen in the app).
- The owner's graph does it each physics step: find the live body through a collider's `attachedRigidbody`, since a
  saved reference is empty after spawning, turn its gravity off, add a gentle fall, ease any speed over a cap
  back down, and when the velocity jumps from a hit, set the bounce it should have had. A fall of 0.8 m/s², 93 % of the
  speed kept in each bounce, a cap of 1.8 m/s and friction 0 made a normal throw glide and bounce softly for about 20 s
  and then slide to rest, in an editor simulation. Leave gravity on in the prefab, so it still falls where scripts are off.
  *Needs an app test:* the feel, and how it moves when another player throws it.
- Ownership of an item passes on only when a player grabs it, so one player can't kick or bump another's ball the way a
  shared ball needs (seen in the app). BS Synced Object, which has proximity and collision transfer, is refused on items
  ([what content may use](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/what-content-may-use.md)): build a football into the
  world instead.
