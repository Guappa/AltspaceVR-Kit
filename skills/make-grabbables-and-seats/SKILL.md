---
name: make-grabbables-and-seats
description: "Use when adding objects players pick up and throw, a wall that stops thrown objects but not avatars, grabbables locked or assigned to one player with grab, release and respawn, seats they sit in (a seat pose forced on everyone over the player's own sitting pose), or mounts and vehicles one player rides and drives (a horse, a cart, a boat): the prefab, its drive graph, a steering wheel the rider grabs and turns, and the page rider lock and controls. Also a mount that rises every step, hidden Animators spamming warnings, and vehicles sliding on low-grip surfaces. Asked as: a horse to ride, custom buttons to steer a cart, steer with a wheel."
metadata:
  category: "interaction"
  sdk-checked: "4.0.50"
  sdk-checked-on: "2026-12-25"
---

# Make grabbables and seats

## Files beside this one

Before you plan or build, open each file whose line matches the task.

- [mounts.md](mounts.md): open it when a player rides or drives something (a horse, a cart, a boat): the prefab, the rider lock, controls in VR and on PC, getting on and off, comfort and testing. Its graph is in the next file.
- [drive-graph.md](drive-graph.md): open it when building or fixing the graph that moves a mount: messages, controller reading, forces, steering, jumping, going home, animation and sound.
- [steering-wheel.md](steering-wheel.md): open it when a rider steers by grabbing and turning a wheel.
- [hold-poses.md](hold-poses.md): open it when fingers or a grip look wrong, a held thing needs its own hand pose, or a player aims a weapon fixed to a mount.
- [assigned-grabbables.md](assigned-grabbables.md): open it when only one named player may pick a thing up, with its release and way home.

## Grabbables

- Anything a player can grab also takes a distance pull (distance grab, `EnableForceGrab`, is on by default, but a `BS.BSSettings` built in a page script starts with it false, so set it there; settings saved on altvr.app override both, and each player can turn it off in Controls): players expect to pull an object to their hand from afar almost
  everywhere. Switch it off only for one object with a reason (a mounted weapon that must stay on its mount). A distance grab changes a synced object's owner the way a hand grab does (`takeOwnershipOnGrab` is on by default). If a first pull from a player who never held the object fails, make that player the owner as the interaction starts.
- A held synced object passes to another player who closes a hand on it (`takeFromHand`, on by default with
  `takeOwnershipOnGrab`; a distance pull doesn't take it), so players hand things over. Turn it off for something that
  must stay with its holder (a ball being carried in a game); a script can change it at any time
  ([synced objects](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/multiplayer/overview.md#synced-objects)).
- Physics hands collide with the Grabbable layer and get stuck between and under solid colliders. Grabbables packed close
  together (chess pieces) get trigger colliders: the app's grab scan and the desktop grab ray both include triggers. A body
  with only trigger colliders needs its centre of mass and inertia set by hand.
- The hand holds an object with a joint, so a held object must be dynamic: a kinematic one pins the hand. Switch it dynamic
  on grab and kinematic again on drop.
- A teleport leaves a held object behind, and the joint then drags the player after it into walls: one graph for the whole
  world brings it along ([make-scene-transitions](../make-scene-transitions/SKILL.md), Bring held objects along).
- A synced object at rest until someone claims it (a crate on the floor, a prop on a shelf) sets `kinematicIfNotOwned`,
  so nobody's physics moves it before it has an owner.
- Only the right player may move a piece: release the grab at once (`ReleaseGrab`) when it isn't theirs.
- The SDK already shows what a grab will do: a hand hologram of the next grab's pose (Show Runtime Visual, on by
  default, [easy prefabs](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/easy-prefabs.md)).
  Leave it on rather than adding a highlight of your own, and add a short sound on grab or press where the action needs
  confirming.
- Keep scene-placed synced objects few: the first player in the room owns them all and sends every one's pose, and with
  50 or more that player turned invisible to everyone else. Things everyone takes their own of come from a Spawner Object:
  each copy belongs to the player who grabbed it, so the load spreads, and `maxSpawned` caps the copies.
- The SDK's Spawner Object ([VR interaction](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/vr-interaction.md)) comes as a thin stick: set the scale back to one
  before giving it your own mesh, or the mesh is squashed to a sliver.
- Copies pile up where players drop them: the spawner's Synced Object `resetAfterSeconds` removes a copy that long after
  nobody holds it (a spawner's copies are removed, not put back).
- The page can't find a spawned copy or hear its held input, but a Script Machine on the spawner goes with every copy, and
  its held events (On GunTrigger) fire on the copy the local player holds. To tell the page, Inject BullSchript a call to a
  function the page put on `window`, built with `string.Format` from the copy's own transform (`Vector3.ToString("F3")`
  writes the same text in any locale). Graph members must be on the SDK's allow list (`VsStubsAllowed.cs`):
  `Transform.GetChild` is, `Transform.Find` isn't; `ValidateVisualScripting.CollectDisallowedElements` checks a scene.
  A call with an `out` result (`Physics.Raycast`'s hit) fills it only when flow passes through the call, so it goes in
  the trigger's chain, not only on a value wire. A float formatted into the call reads with the player's decimal comma;
  send whole numbers (centimetres) instead.
- A graph that reacts to touch (On BS Trigger Enter) runs on every player's copy, and every copy touches: report only
  from the copy the local player moves. Copies anyone else holds follow kinematically, so "Rigidbody not kinematic" picks
  the holder's, and a speed floor on its `linearVelocity` keeps a dropped weapon from striking whatever walks into it.
- The SDK's inspector builds a preview object for the selected grabbable, under its name; a tool that makes spawners
  and then saves the scene clears the selection first, or the preview is saved as a second, broken copy.
- In Play mode, `EventBus.Trigger("OnGunTrigger", new CustomEventArgs(BSScene.UnityId(holder).ToString(), new object[] {
  HandSide.RIGHT }))` fires a held object's trigger graph as a controller would; `"OnGrab"` and `"OnRelease"` the same way.

## A wall that stops objects but not players

No layer stops thrown or held objects while letting the player's body through: every blocking layer stops the body
too. The body and hands have layers of their own (CharacterColliders and CharacterHandColliders), so a world's graph
takes them out of the wall's collisions ([layers](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/layers.md)):

- Put the wall's collider on one of the free blocking layers the SDK's [layers](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/layers.md)
  table names, which only this kind of wall uses.
- A world graph that runs once at start calls `Physics.IgnoreLayerCollision` for that layer against the body layer and
  against the hand layer. Grabbables, thrown objects and spawned items then hit the wall, and players walk through it.
  `Physics.IgnoreCollision` does the same for one pair of colliders.
- The change lasts until the world unloads. It works only in a world's own graph: an inventory item's graph can't call
  either ([what content may use](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/what-content-may-use.md)).
- The method is the platform's own answer, given by its developers.

## Seats

The SDK's Seat prefab; see [place-furniture-and-props](../place-furniture-and-props/SKILL.md) for placement. Sitting does not always report a teleport, so a seat's
click counts as sitting and with Use Exit Position on, the teleport to its exit as standing up.

- If the Builder finds nothing to click, check how the rider boards. For click-to-sit, trace the
  [pointer hit](../test-in-play-mode/SKILL.md). For scripted boarding, test the actual control and its assigned
  seat instead of adding a second way in. A click is a request, not proof of sitting.
- Check the intended seat's occupant, the rider's pose and view, then stand and check that the seat is free
  and the rider's feet land clear. Board another seat and verify only that one is held.
- When making a seat, ask the creator whether it should have a custom pose for everyone or let each player sit in their
  own saved pose. A custom pose is authored on the seat (posed in the Scene, a preset or a looping seated animation)
  and forced over the player's own with **Personal Pose** set to **Use Seat Pose**
  ([Seats](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/seats.md), Inspector settings and
  Pose the sitter).
- Holding a player still in a pose for a moment (frozen, stunned, caught) uses a hidden seat:
  [hold-a-player.md](../build-game-props-and-effects/hold-a-player.md).
- Seats and vehicles have more depth than this skill covers (seat offsets, riders seen by other players, vehicles):
  read the SDK's Seats page before building either.

## SDK docs

The SDK's own pages are the source of truth for component fields, limits and APIs; read the page before relying on an API fact here.

- [components/vr-interaction.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/vr-interaction.md)
- [components/joints.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/joints.md)
- [javascript-api/gameobject-api.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/gameobject-api.md)
- [components/player-setup.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/player-setup.md)
- [building-in-unity/seats.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/seats.md)
- [building-in-unity/layers.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/layers.md)
- [javascript-api/scene-settings.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/scene-settings.md)
- [multiplayer/overview.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/multiplayer/overview.md)
- [visual-scripting/overview.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/visual-scripting/overview.md)
- [browser/space-browser.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/browser/space-browser.md)
- [visual-scripting/triggers.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/visual-scripting/triggers.md)
- [components/physics.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/physics.md)
- [reference/enums.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/reference/enums.md)
- [getting-started/testing-in-play-mode.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/getting-started/testing-in-play-mode.md)
- [visual-scripting/javascript.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/visual-scripting/javascript.md)
