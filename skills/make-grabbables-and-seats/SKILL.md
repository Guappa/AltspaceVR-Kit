---
name: make-grabbables-and-seats
description: "Use when adding objects players pick up and throw, or seats they sit in."
metadata:
  sdk-checked: "4.0.44"
  sdk-checked-on: "2026-12-09"
---

# Make grabbables and seats

## Grabbables

- Anything a player can grab also takes a distance pull (distance grab, `EnableForceGrab`, is on by default, but a `BS.BSSettings` built in a page script starts with it false, so set it there; settings saved on altvr.app override both, and each player can turn it off in Controls): players expect to pull an object to their hand from afar almost
  everywhere. Switch it off only for one object with a reason (a mounted weapon that must stay on its mount). A distance grab changes a synced object's owner the way a hand grab does (`takeOwnershipOnGrab` is on by default). If a first pull from a player who never held the object fails, make that player the owner as the interaction starts.
- Physics hands collide with the Grabbable layer and get stuck between and under solid colliders. Grabbables packed close
  together (chess pieces) get trigger colliders: the app's grab scan and the desktop grab ray both include triggers. A body
  with only trigger colliders needs its centre of mass and inertia set by hand.
- The hand holds an object with a joint, so a held object must be dynamic: a kinematic one pins the hand. Switch it dynamic
  on grab and kinematic again on drop.
- Only the right player may move a piece: release the grab at once (`ReleaseGrab`) when it isn't theirs.
- Keep scene-placed synced objects few: the first player in the room owns them all and sends every one's pose, and with
  50 or more that player turned invisible to everyone else. Things everyone takes their own of come from a Spawner Object:
  each copy belongs to the player who grabbed it, so the load spreads, and `maxSpawned` caps the copies.
- The SDK's Spawner Object ([VR interaction](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/vr-interaction.md)) comes as a thin stick: set the scale back to one
  before giving it your own mesh, or the mesh is squashed to a sliver.
- The spawner menu's grab is Cylinder, which wraps the hand round the object's local Y through its origin and leaves it
  free to spin about that line: a tool modelled along Z lands crosswise, and one held that way aims wherever it was picked
  up from. A tool that aims or swings takes Point with a custom point pose (`customPointPose`, right hand; the left
  mirrors it): the hand's frame has fingers along +Z and the palm facing -X for the right hand, and the pose's rotation
  turns the object against it. The SDK's own upright-handle hold is the object tilted 40° about X.
- A custom point pose replaces the app's finger fitting with its own finger values. The SDK's authoring fit
  (`BSGripHologram.FitAuthoringPose`, the inspector's Fit Fingers) bends only the base joints and leaves the middle and
  tips straight, a hand laid flat on the handle, so set the curls yourself. The rig's thumb curls toward the palm, so a
  curled thumb wraps the same way round as the fingers, between palm and handle; a fist's thumb comes over the front
  of the handle onto the fingers only with its spread (the pose's w, 50° per unit) negative, about -0.75 with its joints
  near straight (0, 0.15, 0.15). Choose between thumbs by how far they sweep round the handle against the fingers, the
  tip touching and nothing sunk; a target point lets a thumb pointing up the shaft score as well as a wrapped one. A
  pistol grip puts the middle finger's edge (not the whole hand's contact, which the reaching index stretches far up the
  shaft's line) just below where the guard leaves the grip, and curls and spreads the index onto a trigger point the
  model names: a trigger can hang below the index's line, out of reach of curl alone. One pose serves every model a
  holder swaps between, and the page can't change it at runtime, so a family's grips and triggers sit alike or the
  index misses on the odd ones. Fixed curls don't carry from one handle to the next: the solver
  puts the shaft at the middle of the palm, the grab radius out, where 0.6, 0.8, 0.6 clench the fist shut beside a 4 cm
  shaft. Fit each handle instead: score candidate poses in the solver (`EditorGrabPosePreview` and `BSGripHologram.Fit`)
  by how far round the shaft the hand's vertices lie at its surface, minus any sunk inside, over the shaft's crossing
  point nudged toward the fingers and the curls scaled; about a centimetre toward the fingers and 0.27, 0.36, 0.27 wrap
  a 4 cm handle. Take the grab radius from the handle where the hand closes, on that stretch's own axis, never from a
  collider's girth: a crossguard, ring or wrap bulge in it holds the fist off the handle. A handle thicker than about
  4 cm can't be wrapped at all; generate the model with a hand-sized grip rather than reshaping it, since reshaping a
  generated model in code loses its look. The fingers close round a shaft only when it stands about 70° up from where they point; tip it
  further forward and they lie flat along it whatever the curls. A held staff or wand stands at that rake and casts
  along the line the hand points (a pistol grip's barrel, 20° below the fingers), not along its shaft. Check every grip
  before uploading by rendering the posed hand (`BSGripHologram`'s internal `Fit` and `Matrix`, by reflection) with the
  object, the hand level, from the fingers' side; from behind the handle a flat hand looks closed.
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
- The page knows nothing of the scene's colliders: a shot it flies goes through walls unless the graph casts along it and
  sends how far it may go. A test shot sent to the page by hand passes that distance too; 0 flies the full reach,
  through the ground.
- A loosed projectile is the size of the one the weapon shows loaded, its tip at the shot's start: a longer one reaches
  back past the grip and seems to leave from beside the hand. Measure both against each other after scaling a weapon.
- A graph that reacts to touch (On BS Trigger Enter) runs on every player's copy, and every copy touches: report only
  from the copy the local player moves. Copies anyone else holds follow kinematically, so "Rigidbody not kinematic" picks
  the holder's, and a speed floor on its `linearVelocity` keeps a dropped weapon from striking whatever walks into it.
- The SDK's inspector builds a preview object for the selected grabbable, under its name; a tool that makes spawners
  and then saves the scene clears the selection first, or the preview is saved as a second, broken copy.
- In Play mode, `EventBus.Trigger("OnGunTrigger", new CustomEventArgs(BSScene.UnityId(holder).ToString(), new object[] {
  HandSide.RIGHT }))` fires a held object's trigger graph as a controller would; `"OnGrab"` and `"OnRelease"` the same way.
- A mounted weapon a player aims (a mounted crossbow on a wall) is a body jointed to the world at its pivot (a Configurable Joint
  with motion locked and limited swing and tilt, no gravity, a hand's weight of mass, enough angular damping that it
  stays where it was left) and a grip child with its own collider on the Grabbable layer, a Point grab handle and Held
  Events: grabbing the grip swings the body. Give the body a BS World Object (a grab handle adds one only when it sits on
  the Rigidbody itself) and about 2 kg: a 20 kg body without one grabbed but would not swing, moving only when bumped,
  and the light body with one swings. SDK Play mode can't show the difference, as its hand drives at unlimited strength
  and finds the body regardless (measured on SDK 4.0.37); test grabbing in the app. Graphs on the grip see its grab and release, so an aim line
  switched on and off there shows only to the player holding it.
- A thrown shot (a bottle from a mounted cannon) arcs, so its weapon carries a launch speed in the world's shared shot
  data, the page tests hits along the curve and lands it on the ground (the kit's `looseLob`), and the aim line is a
  dotted curve with no script: each dot's hanger rides the barrel at the distance the throw covers by its moment, a
  Rotation Constraint to the still mount holds the hanger level, and the dot hangs gravity's drop below it, so the curve
  stays true at every tilt and turn. The editor evaluates constraints only in Play mode; level the hangers by hand to
  judge the line in edit-mode renders. A mount that turns all the way round has its joint's turn axis Free.

## Seats

The SDK's Seat prefab; see [place-furniture-and-props](../place-furniture-and-props/SKILL.md) for placement. Sitting does not always report a teleport, so a seat's
click counts as sitting and with Use Exit Position on, the teleport to its exit as standing up.

- A synced object at rest until someone claims it (a piece on a board, a prop on a shelf) sets `kinematicIfNotOwned`,
  so nobody's physics moves it before it has an owner. Seats and vehicles have more depth than this skill covers (seat
  offsets, riders seen by other players, vehicles): read the SDK's Seats page before building either.

## SDK docs

The SDK's own pages are the source of truth for component fields, limits and APIs; read the page before relying on an API fact here.

- [components/vr-interaction.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/vr-interaction.md)
- [components/player-setup.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/player-setup.md)
- [building-in-unity/seats.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/seats.md)
- [javascript-api/scene-settings.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/scene-settings.md)
