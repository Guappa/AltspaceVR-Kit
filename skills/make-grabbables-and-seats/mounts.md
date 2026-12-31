# Mounts and vehicles

Contents: [What a mount is](#what-a-mount-is), [The prefab](#the-prefab), [Ways off](#ways-off), [The page](#the-page), [Comfort and access](#comfort-and-access), [Testing](#testing), [Not yet confirmed in the app](#not-yet-confirmed-in-the-app).

## What a mount is

A mount is a body one player rides and steers: a horse, a cart, a boat. Unity carries the whole ride: the body is a
scene-built synced physics object, an SDK seat on it holds the rider, and a drive graph on it turns the rider's intent
into forces, reading the rider's VR controller itself. Whoever sits first drives, with no page at all
([Vehicles](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/seats.md#vehicles)). Add the kit's page side when a
mount needs a lock, a say in who may ride, or desktop keys: the page then holds who rides (`wireMounts`) and passes on what the
desktop keys (and any control the world builds, such as a wheel) want, on change only. It never drives the body:
rotation and velocity reach a page frames late, so a drive loop there pushes against where the body was, overshoots and
wobbles, and pays a bridge round trip for every force.

## The prefab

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
  ([light-a-world](../light-a-world/who-receives-what.md), Who receives what).
- The visual child carries the Animator: a `Speed` float through a blend tree from standing to walking to running.

## Ways off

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

## The page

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
  of both is in [drive-graph.md](drive-graph.md).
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
  intents beside its own controller read. A wheel holds only the turn (`mounts.holdTurn`, [steering-wheel.md](steering-wheel.md)).
- While riding, the page blocks the app's own use of the controls the rider's scheme takes over: the move stick, the
  right A (jump, unless the scheme leaves it unbound) and B (teleport), the right stick for `twin-stick`, and a stick click a rebinding uses (the left one
  runs, the right one recentres a seated player). The graph reads the controller, but the app still acts on it: an
  unblocked stick walks, and A or B jumps or teleports the rider off the seat. The controller events still arrive
  ([write-the-page-script](../write-the-page-script/taken-buttons.md)). A trigger the scheme reads (the `throttle` scheme's left) stays unblocked: blocked,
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

## Comfort and access

- There is always a way off on every device: jumping, or what replaces it (Ways off, above), beside the exit buttons
  the graph reads (B or Y) and Backspace on desktop.
- A mount is a ride, so the ride rules apply: steady speeds, eased changes, a level view, never a jump in one step
  ([design-for-comfort-and-access](../design-for-comfort-and-access/SKILL.md),
  [make-doors-and-lifts](../make-doors-and-lifts/SKILL.md)). A little of the seat's view smoothing softens sharp turns
  ([seats](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/seats.md)); offer a slow pace.
- The default scheme drives with one hand, and every button intent comes from either hand or the keyboard.

## Testing

- In Play mode, check the desktop keys reach the graph as intents; test steering and ride feel in the app on desktop
  and with the headset's controllers. For the editor's limits and a playground for tuning player movement, see
  [testing in Play mode](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/getting-started/testing-in-play-mode.md),
  [test-in-play-mode](../test-in-play-mode/SKILL.md), [test-in-the-app](../test-in-the-app/SKILL.md).
- Get off every way the vehicle offers, on desktop and in a headset, moving and standing still: the rider lands at the
  exit point, their own controls work again and the mount is free for the next.
- With two players ([test-multiplayer-locally](../test-multiplayer-locally/SKILL.md)): both click one mount at once,
  the rider leaves mid-ride, a third joins while it moves, and the mount goes home only after the idle time.

## Not yet confirmed in the app

Candidate lessons, worked out but not yet seen working in the app. Each bullet stands alone and starts with the same
mark, so one can be confirmed (mark removed, folded in where it belongs) or dropped without touching the others.

- *Not yet confirmed in the app.* Slopes: a low, barrel-shaped body collider meets the rise ahead and stops on any
  slope. Carry the body's solid collider high, clear of the slope ahead, on a short round foot (a sphere or a short
  upright capsule under it) that rides up the rise; once confirmed this replaces the capsule laid along the body
  (The prefab). On Fixed Update a short ray down finds the ground and its normal: drive along the ground plane (the body's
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
