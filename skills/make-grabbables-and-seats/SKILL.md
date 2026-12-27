---
name: make-grabbables-and-seats
description: "Use when adding objects players pick up and throw, a wall that stops thrown objects but not avatars, grabbables locked or assigned to one player with grab, release and respawn, seats they sit in (a seat pose forced on everyone over the player's own sitting pose), or mounts and vehicles one player rides and drives (a horse, a cart, a boat): the prefab, its drive graph, a steering wheel the rider grabs and turns, and the page rider lock and controls. Also a mount that rises every step, hidden Animators spamming warnings, and vehicles sliding on low-grip surfaces. Asked as: a horse to ride, custom buttons to steer a cart, steer with a wheel."
metadata:
  category: "interaction"
  sdk-checked: "4.0.50"
  sdk-checked-on: "2026-12-25"
---

# Make grabbables and seats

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
- Nobody takes an object out of another player's hand: while one player holds it, release a second grab at once
  (`ReleaseGrab`), and let ownership pass only when the holder lets go
  ([networked physics in VR](https://gafferongames.com/post/networked_physics_in_virtual_reality/)). A tug of war over
  ownership sends the object back and forth between two copies.
- The SDK already shows what a grab will do: a hand hologram of the next grab's pose (Show Runtime Visual, on by
  default, [easy prefabs](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/easy-prefabs.md)).
  Leave it on rather than adding a highlight of your own, and add a short sound on grab or press where the action needs
  confirming.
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
- A round body held from the side (a snow globe's base) puts the palm on its side with the thumb up and the fingers
  wrapping round toward the back, so what's on its front faces the holder. The SDK's fit sank the fingers into a
  base about 10 cm across; about 0.13 to 0.15 at each joint follows its surface, with the last two fingers tucked
  under. Check it from behind, on the hand's side, where a finger inside the base shows.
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
- A mounted weapon a player aims by hand (a launcher on a wall mount) is a body jointed to the world at its pivot (a
  Configurable Joint with motion locked and limited swing and tilt, no gravity, a hand's weight of mass, enough angular
  damping that it stays where it was left) and a grip child with its own collider on the Grabbable layer, a Point grab
  handle and Held Events: grabbing the grip swings the body. Give the body a BS World Object (a grab handle adds one
  only when it sits on the Rigidbody itself) and about 2 kg: a 20 kg body without one grabbed but would not swing,
  moving only when bumped, and the light body with one swings. SDK Play mode can't show the difference, as its hand
  drives at unlimited strength and finds the body regardless (measured on SDK 4.0.37); test grabbing in the app. Graphs
  on the grip see its grab and release, so an aim line switched on and off there shows only to the player holding it. A
  weapon the page aims at its targets is a skinned turret instead
  ([build-game-props-and-effects](../build-game-props-and-effects/SKILL.md), Aimed props).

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

## Mounts

A mount is a body one player rides and steers: a horse, a cart, a boat. Unity carries the whole ride: the body is a
scene-built synced physics object, an SDK seat on it holds the rider, and a drive graph on it turns the rider's intent
into forces, reading the rider's VR controller itself. Whoever sits first drives, with no page at all
([Vehicles](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/seats.md#vehicles)). Add the kit's page side when a
mount needs a lock, a say in who may ride, or desktop keys: the page then holds who rides (`wireMounts`) and passes on what the
desktop keys (and any control the world builds, such as a wheel) want, on change only. It never drives the body:
rotation and velocity reach a page frames late, so a drive loop there pushes against where the body was, overshoots and
wobbles, and pays a bridge round trip for every force.

### The prefab

- The root is the body: a Rigidbody (interpolated, X and Z rotation frozen or the centre of mass set low, so it
  can't tip; any lean on a slope is a visual child's), its solid collider, a BS Object Id, and a BS Synced Object
  with take-ownership on collision and on proximity both off, or a player walking up takes the ridden mount from its
  rider, or sets a parked one falling
  ([multiplayer overview](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/multiplayer/overview.md)).
- The solid collider is a capsule laid along the body (its direction the body's forward axis), not a box: the rounded
  ends ride up over a kerb, a step or a lip in the ground, where a box's front edge catches and stops the mount dead.
- The seat is the SDK's, a child of the body, so the rider becomes the body's owner and their own physics drives it.
  Give the seat no click collider of its own: clicking it would seat a player the lock never granted, so the drive
  graph sits and stands the rider instead. The SDK's build checklist then warns that the seat has nothing to click;
  for a mount seat that is expected, so leave it. Turn Unseat On Move off (the stick steers now), leave Unseat On Jump
  as Ways off (below) says, put the exit point beside the mount clear of its colliders, and keep the view upright unless
  the mount banks ([seats](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/seats.md)).
- A click target is a child collider on the clickable layer; the page hears its `click` and calls `mounts.ride(i)`.
- A home marker is an empty object where the mount lives. The graph reads it, so moving the stable moves the home with
  no page change.
- Snap to the ground once at placement: start the downward ray inside the feet and ignore the mount's own colliders.
  Repeating a snap whose ray hits the mount itself lifts it every step. Its ground shadow keeps the wheels and gaps of its outline
  ([light-a-world](../light-a-world/SKILL.md), Who receives what).
- The visual child carries the Animator: a `Speed` float through a blend tree from standing to walking to running.

### Ways off

- Jumping is the seat's own way off, on every device, and players expect it: leave Unseat On Jump on, and don't rebuild
  it in a graph. Turn it off only when the jump button does something on the vehicle itself (a horse that leaps, a
  boost) ([seats](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/seats.md), Sitting down and getting off).
- The kit's schemes bind `jump`, and `wireMounts` then blocks the app's own jump on the right A, so the seat never
  hears it in a headset, while Space on desktop still gets the rider off. A vehicle that doesn't use jump clears the
  binding, as The page below does.
- With Unseat On Jump off, give riders another way off, in this order:
  1. An exit button they can see and reach from the seat, with a pointer or either hand. Its click calls
     `mounts.dismount()`; a seat `wireMounts` doesn't run, such as a passenger's, calls its own `Stand()`.
  2. Teleporting, as a second way: the player's own teleport takes them off the seat, on desktop and in a headset. It
     can't be the only one, as it needs teleporting allowed in the world and somewhere in reach to land. The schemes
     hold B on both hands for `exit`, which blocks the app's teleport on the right one, so bind `exit` to the left hand
     alone (`{ button: "SECONDARY", hand: "LEFT" }`) and have the graph read the same. That is Y, which also opens
     the app's menu ([taken-buttons.md](../write-the-page-script/taken-buttons.md);
     [scene settings](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/scene-settings.md), Input Blocking).

### The drive graph

One Script Machine on the body. Every node must be on the app's allow list, which Play mode doesn't enforce, so build
with the Builder's checklist on
([Visual Scripting](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/visual-scripting/overview.md)).

- Messages: one On BullSchript Callback Received for each name in `MountGraphMessage` (`altspacevr-kit/features`, the
  one list of what `wireMounts` sends), filtered by its Return ID, `<graph>:<message>`, `<graph>` being the mount's
  entry in `wireMounts`' `graphs`: `ride`, `home`, `claim` and the page's intents in `DRIVE_INTENTS` (from the desktop
  keys, or a control the world sends through `mounts.steer`).
  `scene.SendToVisualScripting` reaches only the graph on the sender's own machine, so only the rider's graph hears
  intents ([space browser](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/browser/space-browser.md)). The
  value comes as JSON text: read it with String To Float Invariant Culture (`ParseStringInvariant` on the allow list)
  into a float variable, never a parse that follows the player's locale and reads a decimal comma.
- Variables: declare every variable the messages set and the controller's reads fill as Object variables on the graph, and
  put them back to zero whenever nobody rides. In the app a graph that touches an undeclared variable throws "Variable
  not found" every step and the drive stalls.
- `ride` 1: every input variable (the page's intents and the controller's sticks, triggers and grips) to zero, Take
  Ownership on the Synced Object, then the seat's Sit member; `ride` 0: clear `riding` first, then its Stand member,
  and every input variable back to zero
  ([player setup](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/player-setup.md)). A value left
  from the last ride spins the mount the moment it is ridden again; the page sends every intent as zero beside both.
  Keep a `riding` variable beside them.
- `claim`, which the rider's page sends once a second while riding: Take Ownership again. A claim made while the seat
  settles can be lost, and the first ride after load then stalls with the body owned by someone else.
- The controller, which only the graph reads (required: the page sends no VR input): On Controller Axis Update and On
  Controller Button Pressed and Released (On Trigger Axis Update for `throttle`), acting only while `riding`, since
  every device's copy hears its own player's controller and only the rider's graph hears `ride` 1. Pick the scheme's stick by `Hand Side` and its
  buttons by `Button Type`
  ([triggers](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/visual-scripting/triggers.md), Controller
  buttons; [enums](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/reference/enums.md)) into input variables
  of their own, beside the ones the page's messages set, and drive by whichever of the two is further from zero on each
  axis (a button by either). So the page's intents still steer when present: the desktop keys, and a world's own
  control (a wheel the rider holds) that sends its intents through `mounts.steer` while held. Read in the graph, the
  ride has no page lag and no gap while the page waits to send a change. The exit buttons stand the rider as below.
- The rider leaving on their own (a jump off, or the exit button the graph reads standing them): the trigger volume `home` uses sees the
  local player leave (On Trigger Exit, Is Local User) while `riding`; clear `riding` and the inputs, Stand, and send
  Send Page Message `<graph>:left` with the body as its Target. The seat reports no event of its own and the page hears
  nothing of a jump off, so without this the rider walks away with their controls still blocked. The page hears it on
  the body (`wireMounts`' `bodies`), gets off and lifts every block
  ([write-the-page-script](../write-the-page-script/SKILL.md) owns graph-to-page messages).
- On Fixed Update, only while `riding`: the seated rider drives on the seat alone, as Do I Own can read false for a
  while after getting on and would hold the first ride still (`claim` brings the ownership). Read the live `linearVelocity`, push along the body's forward
  toward the target speed (`moveY` times the forward speed, a slower one backwards) with AddForce, cancel sideways
  slip with a second force so it follows its nose, and set the yaw rate from `turn`. Ease the force so a full stick
  reaches top speed over about a second rather than at once.
- A body on a frictionless physics material (so it doesn't drag or snag on the ground) has nothing but that sideways
  force holding it to its heading: leave it out and a turn swings the nose round while the body drifts on the way it
  was going, and no turn holds
  ([physics](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/physics.md)).
- Steer by curvature, not a fixed rate, so it turns in place slowly, tighter with speed, and never past its grip: yaw
  rate = `turn` × min(max(standTurn, speed / k), grip / speed) while moving, and `turn` × standTurn standing still,
  speed being the horizontal speed. standTurn (radians a second) is the slow turn in place, k (metres) the tightest
  circle it turns at walking speed, and grip (metres a second squared) the most sideways pull it takes: the grip cap
  comes last, so at speed the rate falls as grip / speed, speed × yaw rate never passes grip and a galloping mount
  can't spin out.
- On low-grip surfaces, reuse the player's underfoot test, grip value and glide-sound unit
  ([configure-world-settings](../configure-world-settings/SKILL.md), Surfaces players cross), with the vehicle's own
  braking scale; keep the response in the drive graph.
- Jump, on a mount that jumps (its seat's Unseat On Jump off): on `jump` turning 1, a short ray down checks the ground and a cooldown stops a second jump in the air; then one
  upward velocity change (AddForce, VelocityChange). Never write the whole velocity, which throws away the speed the
  body had ([physics](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/physics.md)).
- Riderless and owned: brake the horizontal velocity to nothing, so a mount whose rider's app closed doesn't coast on
  across the world for whoever inherits it.
- Never set linear or angular velocity on a kinematic body; guard velocity writes, including braking and going home,
  with a dynamic-body check ([physics](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/physics.md)).
- `home`: first check the seat is empty (a trigger volume around it counting players in with On Trigger Enter and out
  with On Trigger Exit) and do nothing while anyone sits or when already there; then Take Ownership, zero both
  velocities, MovePosition and MoveRotation to the home marker. The page sends it only with nobody aboard, since a
  vehicle jumped in one step throws its riders
  ([seats](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/seats.md)).
- Animation, on every copy: On Update, the distance the body moved since the last frame over the frame's time sets
  the Animator's `Speed`. Copies a player doesn't own are kinematic and follow the owner, so their Rigidbody has no
  speed to read, and motion read this way keeps a mount pushing against a wall from galloping in place. Ease it on
  every copy, the owner's too, over a few frames, and cap it no lower than the sprint speed: a kinematic copy moves in
  the steps its updates bring, so the raw number jumps frame to frame, and a cap under the sprint clips the top gait,
  and either flickers the blend tree between gaits. Write Animator values only while the visual is shown and the
  Animator enabled; writing to hidden or disabled Animators fills the app's log with warnings every frame.
  Match each clip's stride to the speed it plays at ([build-characters](../build-characters/SKILL.md)).
- Sound: hoof, wheel or engine loops play on awake and loop from load, and the graph eases only their volume and pitch
  from the same eased speed, silent at a standstill. That is what has been shown to work in the app; we recommend it
  over playing, stopping or swapping clips from the page. A faster gait's loop starts its band at a speed the mount
  actually reaches (check it against the top speed it rides at), or it never sounds. Loops themselves:
  [make-sounds](../make-sounds/SKILL.md).

### The page

```ts
import { CONTROL_SCHEMES, rebindControls, wireMounts } from "altspacevr-kit/features";
import { findObjects } from "altspacevr-kit/sdk";

const graphs = ["Mount1", "Mount2"];
const bodies = await findObjects(scene, graphs, "a mount's body, where its graph says the rider left");
// jump stays the seat's own way off; a mount that jumps passes "steer" itself
const scheme = rebindControls(CONTROL_SCHEMES.steer, { buttons: { jump: [] }, keyButtons: { jump: [] } });
const mounts = await wireMounts(scene, store, room, {
  path: "game.mounts", tag: "game-mounts", graphs, bodies, scheme,
});
mountTargets.forEach((target, mount) => target.On("click", () => mounts.ride(mount)));
offButton.On("click", () => mounts.dismount());
const { rider, riderName, mine, asking } = mounts.view(mountShown);
```

- The rider lock is a key the host owns, one per mount. A ride goes to the first who asks and to nobody else until it
  is free again: when the rider gets off (`dismount()`, the exit intent, or their mount's graph saying they left the
  seat), leaves the world, goes quiet (their page beats while riding), or is teleported off. A page that finds its player riding from before it loaded (a reload
  mid-ride) stands them up, zeroes the graph's intents and lets go. A rider's page waits a moment before acting on a
  record that drops them, since any player can write space state and the host puts its own back.
- The lock is enforced by honest pages and the host, not by Unity: the seat would sit anyone the graph is told to, so
  only the rider's own page ever sends `ride` 1.
- `mayRide: (mount, uid) => boolean` limits who may ride each mount, such as only whoever spawned it (the world keeps
  who that was): a page doesn't ask for a mount it may not ride, and the host turns down anyone who asks anyway. Left
  out, anyone may.
- While riding, the page sends `claim` once a second and every intent as zero on getting on and off; the graph's side
  of both is above.
- Getting on takes 2 to 3 s (measured on SDK 4.0.46): the ask goes to the host, its record comes back, and then the
  graph takes ownership. Show the wait from `view(mount).asking` (a sound, a hint by the mount) rather than starting
  early: the kit sends `ride` 1 only on the grant, since sitting the rider first would hand the body's ownership to a
  player the lock may still refuse, and two pressing at once would pull it back and forth.
- `wireMounts` reads the scheme's desktop keys itself (`watchControls` with `devices: "keyboard"`) and sends what they
  want; the scheme's sticks, triggers and buttons are what the drive graph reads and what the page blocks. Intents go
  to the rider's graph only when they change, each at a capped rate with the latest value landing last.
- One `wireMounts` takes one control scheme, and passing two throws: the controls it blocks and the keys it reads are
  that scheme's. Mounts steered another way (a cart on `steer`, a boat on `twin-stick`) get their own wiring, with
  their own path, tag, graphs and bodies.
- `mounts.steer(intents)` is the channel for a control the world builds (a lever the rider holds): the graph takes its
  intents beside its own controller read, as above. A wheel holds only the turn (`mounts.holdTurn`, below).
- While riding, the page blocks the app's own use of the controls the rider's scheme takes over: the move stick, the
  right A (jump, unless the scheme leaves it unbound) and B (teleport), the right stick for `twin-stick`, and a stick click a rebinding uses (the left one
  runs, the right one recentres a seated player). The graph reads the controller, but the app still acts on it: an
  unblocked stick walks, and A or B jumps or teleports the rider off the seat. A block stops only the app's use, and the
  controller events still arrive. A trigger the scheme reads (the `throttle` scheme's left) stays unblocked: blocked,
  it stopped reaching the ride in the app. Getting off lifts them, and so does the page's next load. An app lacking a
  block gets the rest and one warning; `blockWhileRiding: false` turns them off
  ([scene settings](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/scene-settings.md), Input
  Blocking & Controller Events).
- Schemes: `steer` (the default: one stick drives and turns, W and S drive and A and D turn on desktop), `twin-stick`
  (one stick moves, the other turns; W, A, S and D move, U and O turn) and `throttle` (the left trigger drives, the right one acts). Change a binding with
  `rebindControls`, by the names on the SDK's enums page
  ([enums](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/reference/enums.md)), and build the graph's reads to
  match. Bind what every rider needs to buttons every device sends (the hands' grab and trigger actions): a gamepad, a
  touchscreen and the keyboard each send only some of a controller's own buttons
  ([scene settings](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/scene-settings.md), Which
  device sends what).
- Keep every key binding off the app's own keys: one the app also acts on walks, jumps, crouches or grabs as it steers.
  [taken-buttons.md](../write-the-page-script/taken-buttons.md) says where the known ones are listed and how to check a
  key or button in the app. `wireMounts` refuses a scheme that binds a known one, naming the key, the app's use and the intent.
  W, A, S and D are the exception and the standard for driving on desktop, never the arrow keys: blocking the left
  stick while riding also stops walking on desktop, so the walk keys are free to steer with
  ([scene settings](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/scene-settings.md), Input
  Blocking). A graph reading `TRIGGER_ACTION` for `action` also hears the app's trigger keys on desktop (1
  and 3), so those keys act as well as doing the app's trigger. A 2D player holding something also sends `TRIGGER` and
  `GRIP`, and the click that pulls the trigger arrives as a `key-press` (`Mouse0`) too: act on one of them
  ([scene settings](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/scene-settings.md), Which device sends what).

### Steering wheel

A cart or a boat can steer from a wheel the rider grabs and turns instead of a stick; throttle stays on the scheme's
trigger or stick.

- The wheel is its own Rigidbody, a child of its column (below), on a Hinge Joint whose connected body is the body, with
  Auto Configure Connected Anchor on so it stays where it was built
  ([joints](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/joints.md)). Set the hinge's axis to the
  wheel's column, Use Limits on at -135 to 135 (any range under 180), and for a wheel that springs back to centre Use
  Spring on with the spring's strength, damper and a target of 0 set on the Hinge Joint in the Inspector: a page can
  only switch the spring on and off. A light wheel (about 1 kg) with some angular damping keeps it from pushing the
  body around.
- The column is an empty object fixed to the body at the wheel's centred rotation, and the wheel is its child, so the
  wheel's local rotation is its turn alone and the body turning never reads as steering. The one rule for the axis: the
  hinge's axis points along the column away from the rider, and the rim's top turning to their right steers right.
  Model the wheel facing the rider with its local +Z on that axis (or name another as `axis`). Give the wheel a BS
  Object Id so the page finds it.
- The grip is a BS Grab Handle on the wheel object itself, with a rim collider on the Grabbable layer: Soft holds
  wherever the hand touches, so one handle takes either hand or both
  ([VR interaction](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/vr-interaction.md)). The page
  hears `grab` and `drop` on that object, with the hand
  ([GameObject API](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/gameobject-api.md#gameobject-events)).
- The wheel has no Synced Object of its own, and the body's has `takeOwnershipOnGrab` off as well, so grabbing the
  wheel never hands the body to whoever grabbed it
  ([multiplayer overview](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/multiplayer/overview.md)). Other
  players' copies of the wheel aren't synced, so to show them the wheel turning, turn a visual-only wheel on every copy
  from the body's own turning, as the Animator's `Speed` is read from its motion.

```ts
import { wireSteeringWheels } from "altspacevr-kit/features";

const wheels = wireSteeringWheels({ mounts, wheels: [{ mount: 0, wheel: cartWheel }] });
```

- Only the rider's page reads the wheel: while its player rides that mount and a hand holds the wheel, it watches the
  wheel's local rotation, maps its turn to the `turn` intent (5° dead zone, full at 135°, in tenths;
  `shape` changes them, `axis` names a hinge axis other than +Z) and holds it with `mounts.holdTurn`. `wireMounts`
  sends one merged intent: while the wheel is held its turn replaces the desktop keys' turn, and throttle and buttons
  come from the keys, at the mounts' rate. In VR the drive graph reads the controller itself; the wheel's turn arrives
  as the page's `turn` intent, which the graph prefers whenever it is further from zero than the stick. Letting go
  hands steering back to the stick and keys, so a spring-centred wheel and a released stick both steer straight.
- A player who grabs the wheel without riding that mount is let go at once (`ReleaseGrab`, which acts on the local
  player only), and their grab steers nothing: the drive graph hears intents from its rider's own page alone
  ([space browser](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/browser/space-browser.md)). A rider who gets
  off still holding the wheel lets go of it too, however they got off.
- Comfort: the wheel steers what the drive graph already eases, so the ride rules above still hold. Nothing moves the
  rider's head or hands for them; the hinge's limits and spring are all the wheel pushes back with. A desktop or
  one-handed rider keeps the scheme's own steering, since the wheel only takes over while it is held.
- Testing: grab the wheel in Play mode (E, or G and H, on desktop), turn it, and check the turn intent reaches the graph
  in both directions and back to straight on release. In the app, check with both hands, a second player grabbing the
  wheel of a ridden mount (let go, no steering on the rider's mount) and the rider getting off mid-turn.

### Comfort and access

- There is always a way off on every device: jumping, or what replaces it (Ways off, above), beside the exit buttons
  the graph reads (B or Y) and Backspace on desktop.
- A mount is a ride, so the ride rules apply: steady speeds, eased changes, a level view, never a jump in one step
  ([design-for-comfort-and-access](../design-for-comfort-and-access/SKILL.md),
  [make-doors-and-lifts](../make-doors-and-lifts/SKILL.md)). A little of the seat's view smoothing softens sharp turns
  ([seats](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/seats.md)); offer a slow pace.
- The default scheme drives with one hand, and every button intent comes from either hand or the keyboard.

### Testing

- In Play mode, check the desktop keys reach the graph as intents; test steering and ride feel in the app on desktop
  and with the headset's controllers. For the editor's limits and a playground for tuning player movement, see
  [testing in Play mode](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/getting-started/testing-in-play-mode.md),
  [test-in-play-mode](../test-in-play-mode/SKILL.md), [test-in-the-app](../test-in-the-app/SKILL.md).
- Get off every way the vehicle offers, on desktop and in a headset, moving and standing still: the rider lands at the
  exit point, their own controls work again and the mount is free for the next.
- With two players ([test-multiplayer-locally](../test-multiplayer-locally/SKILL.md)): both click one mount at once,
  the rider leaves mid-ride, a third joins while it moves, and the mount goes home only after the idle time.

### Not yet confirmed in the app

Candidate lessons, worked out but not yet seen working in the app. Each bullet stands alone and starts with the same
mark, so one can be confirmed (mark removed, folded in above) or dropped without touching the others.

- *Not yet confirmed in the app.* Slopes: a low, barrel-shaped body collider meets the rise ahead and stops on any
  slope. Carry the body's solid collider high, clear of the slope ahead, on a short round foot (a sphere or a short
  upright capsule under it) that rides up the rise; once confirmed this replaces the capsule laid along the body
  above. On Fixed Update a short ray down finds the ground and its normal: drive along the ground plane (the body's
  forward projected onto it), not the level forward, cancel gravity's pull along the slope (gravity minus its part
  along the normal, times the mass, pushed the other way) so a standing mount neither rolls back nor runs away
  downhill, and apply the sideways grip on the horizontal axis only, so it never fights the climb
  ([physics](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/physics.md)). Never help it with
  hidden ramps: players walk into them, and the ground they see stops matching the ground the mount drives on.
- *Not yet confirmed in the app.* Water: a mount stops at water rather than walking into it. A trigger volume over the
  water on a layer of its own, which the drive graph reads (On Trigger Enter and Exit on the body, or a short ray ahead
  against that layer), sets a `water` flag that cuts the forward push to nothing (or to a slow wade) while the nose
  points into it, leaving turning and backing out free
  ([triggers](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/visual-scripting/triggers.md),
  [layers](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/layers.md)). A world that
  would rather keep the rule on the page puts the same volume on a page zone and sends the graph its own message.
- *Not yet confirmed in the app.* Self-righting: a mount whose X and Z rotation are left free (a boat on waves, a cart
  that may tip) rights itself. On Fixed Update, while owned, the angle between the body's up and world up past a few
  degrees adds a torque about their cross product toward upright, damped by the angular velocity, and past a tip
  (about 60°) with the body slow, MoveRotation back to its yaw alone; a ridden mount does it too, as a rider can't
  right it by hand ([physics](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/physics.md)).
- *Not yet confirmed in the app.* Records the host keeps: a free record (the mount let go, its copy emptied) ends
  its own ride as well as any older one, so a new host takes on its predecessor's free record even at the ride it saw
  last, and the host writes every record again every `timing.resendSeconds` (10 s by default), so a write the app gave up on
  doesn't leave the room showing a rider who left. `wireMounts` does both.
- *Not yet confirmed in the app.* A new visit: mounts stay where the last visit left them, and a world whose
  `resetGame` clears its state leaves them away from home with nothing to send them back. `await mounts.newVisit()`
  in `resetGame`: it gets this page's player off, drops a ride still being asked for, has the host free every ridden
  record, and sends each mount's graph `home` at once. A graph whose seat is still taken may ignore that home, so the
  host sends it again once the mount has been free for `homeAfterSeconds`. Await it, as a leaving page stays alive only until resetGame
  settles, and the freed records go with it otherwise. It resolves `false` (and warns once) when a free record failed
  twice, so the mount may stay held until the next host's resend.

## Grabbables assigned to one player

Native Synced Object already arbitrates a held object and resets idle scene props; use it for an ordinary shared
pickup rather than adding a second lock ([multiplayer](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/multiplayer/overview.md#synced-objects)).
`wireAssignedGrabbable(scene, { graph, assignedTo, me })` (features) adds only the world's assignment decision.
The authoritative game record supplies one uid or null; use its session/revision to reject a departed player's record.
Call `refresh()` whenever assignment or local identity changes, and `respawn()` on the assigned player's page.
It rechecks assignment before dispatch. Dispose revokes the local grant. Assignment is not transferred by grabbing.

*Needs an app test:* one shared graph on the scene-built body, with per-instance grip colliders and home marker:

1. The body has native Synced Object, World Object, Rigidbody and grab handles. Disable collision/proximity ownership;
   use kinematicIfNotOwned. Graph Allowed starts false. Keep grip colliders off Grabbable until allowed; preserve any
   separate solid collider needed for world physics. Native ownership handles simultaneous legitimate grabs.
2. On BS Callback `<graph>:allowed`, read the boolean JSON text and set Allowed. Put grip colliders on their authored
   grab layer only while true. False runs native Release Grab before changing the colliders; it never freezes a hand.
3. On Grab, if Allowed is false, Release Grab immediately. Otherwise Take Ownership and make the held body dynamic;
   hand joints and motion stay native. On Release, use the world's resting-body policy. Check Do I Own before any
   home or velocity writes, and never write velocities on a kinematic body.
4. On BS Callback `<graph>:home` with true, recheck Allowed, Release Grab, Take Ownership, then wait for Do I Own
   on subsequent frames with a world-supplied timeout. On success, clear dynamic-body velocities, move to the home
   marker and apply the resting-body policy. On timeout, report the failure to the page; do not move a remote copy.
   Revocation clears pending home work. Return IDs use the same graph name the page supplied.
5. Test another player grabbing, assignment changing while held or while ownership is pending, both hands,
   distance grab, release, respawn and a late join. A page grant is an honest-client rule; valuable game actions
   still go through their host/server permission checks.

The native nodes and events are in [Visual Scripting](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/visual-scripting/overview.md),
and [graph messages](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/visual-scripting/javascript.md) owns the callback format.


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
