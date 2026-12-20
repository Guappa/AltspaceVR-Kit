---
name: build-inventory-objects
description: "Use when making an item players keep in their inventory, a player inventory object (a prefab built in the SDK's Builder), shared by every player by default: its versions for each safety level, physics, animation, a sound when it's pressed and particles when it hits something, a toy that reacts when shaken (a snow globe), see-through bodies, light and snow inside a small glass body, and objects that find and read each other (link tags)."
metadata:
  category: "models"
  sdk-checked: "4.0.47"
  sdk-checked-on: "2026-12-20"
---

# Build inventory objects

## Everyone sees the same item

Players expect an item to look and sound the same for everyone, so build it shared by default, and keep a change on one
player's copy only when the creator asks for that.

- The item itself is shared: once spawned it is there for everyone while the player who spawned it stays, and an item
  attached to its owner shows on them for everyone
  ([inventory objects](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/inventory-objects.md)).
  Its movement is shared too, like any object in a world: held, thrown or knocked about by physics, every player sees
  it in the same place (confirmed in the app).
- Anything a script adds or changes is not: each player's copy runs its own scripts, so text, a colour, a sound,
  particles, a light, an animation state or a web page a graph sets shows only on the copy that ran it. Every such
  change goes through a synced value: the owner's copy decides and sets it, and every copy, the owner's included,
  applies it in **On Synced Value Changed**
  ([scripts at each safety level](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/safety-levels/scripts.md#showing-everyone-the-same-thing)).
  When another player triggers it (holds, shakes or knocks the item), the owner's copy watches for it and decides for
  them (below).
- A copy that arrives later applies the current values when the item starts, rather than waiting for the next change.
- Opening a web page in a player's menu reaches only that player; a browser panel on the item shows on other players'
  copies only at Full Trust.
- Other players' Safe copies run no scripts, so the item's starting state is what they see and has to look right on
  its own.
- *Needs an app test:* the docs don't say whether clicks and scrolling inside a browser panel on an item are shared;
  check with a second player in the app before relying on it.

## Inventory objects

Players' own objects ([inventory objects](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/inventory-objects.md) has the builder and how to open it): one
prefab each, built and uploaded into the user's inventory. They carry no page, so they all share one project, an
`inventory-items` project of its own.
- Other players see the version built for their safety level ([three versions](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/safety-levels/three-versions.md)). Build the
  Safe version with the shaders Safe players see ([shaders for Safe](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/safety-levels/shaders.md)), so the editor shows what
  they get, and keep scripts and heavier parts for the Balanced and Full Trust versions. The custom-shader methods
  below are for the versions that keep their own shaders.
- Read [what each level may use](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/what-content-may-use.md) before adding a component; the Builder
  refuses what a version may not hold and names it. Motion is an animation clip, not code.
- Bake an object's light into it rather than carrying lights: the lightmaps the Builder takes with it cost no level's
  memory ([safety levels](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/safety-levels/overview.md)). A version
  over its level's limits shows the next safer one, or a placeholder whose card lists the limits it is over: spawn the
  object at each level in the app and read that card rather than guessing.
- Every uploaded object can be picked up with nothing added: without the SDK's BS Grababble or BS Grab Handle (both
  allowed on objects, for set grip points and grab behaviour:
  [VR interaction](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/vr-interaction.md)) it is held anywhere it
  has a collider, and one with no collider gets a box that is only for grabbing (nothing collides with it). Particles
  have no collider, so they are never what the hand takes hold of
  ([inventory objects](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/inventory-objects.md)).
- An object without its own collider and a non-kinematic Rigidbody stays where it is let go and hangs in the air. Give
  anything that should fall both, with a no-bounce, high-friction physics material.
- A custom centre of mass does not survive spawning: a deuce that righted itself from every drop in Unity landed on its
  side in the app. Nothing self-rights; shape alone decides how an item lands.
- Colliders hug the visible body, so a petting hand meets the model, not air around it. An item that changes pose
  carries sphere colliders on its bones, which move with the animation, plus a thin floor pad under the body's
  footprint. A mesh collider is made convex on spawn, so a concave body keeps its hollows only with primitive colliders (64 at most, one Rigidbody).
- Pack clips chain into one baked legacy loop when each ends in the pose the next starts from; sample every source
  clip onto the model and record the moving bones' curves.
- Animations may change only GameObject (on/off), Transform and renderer properties (a material's `material._Name`),
  never a Light or AudioSource: the Builder refuses the clip. Physics properties and animation events are refused too; blend shapes are allowed. Flash a light by switching fixed-brightness light parts on
  and off. A sound timed to the animation sits on a part the clip switches on, with play on awake: it starts from the top
  on that frame every loop, where a separately looping sound drifts off the animation.
- A floating item (a cloud) keeps its own collider and a non-kinematic Rigidbody with gravity off and heavy damping, so
  a nudge drifts it and it eases to a stop.
- A held item can end up at any angle, so it reads right from every side: no flat face, shading measured along world
  up (the shader gets the mesh bounds' centre and extents), and anything falling from it starts on a shrunken copy of
  the mesh inside the body and draws after it (URP `_QueueOffset` 1), so the body's depth hides it until it leaves
  through whatever side hangs lowest.
- Light inside a see-through body (a strike in a cloud) is brightest where the line of sight passes nearest its source,
  not a spot painted on the skin, and the room lights it throws stay put: a moving pool reads as a disco light. Spawned lights are capped at 15 m range and intensity 5, cast no shadows, and number 4 at most; directional and area lights are removed. A part
  that must hang straight down at any angle (a bolt) is a vertical-billboard particle started inside the body.
- A see-through body draws depth first, then its colour, so its far side never shows through its near side; fading the
  colour toward the silhouette makes soft-edged things (clouds, ghosts) read soft instead of cut out.
- A mesh used straight from an FBX (as a collider or a MeshFilter) is exported with the axes
  [use-the-blender-pipeline](../use-the-blender-pipeline/SKILL.md) sets, static and rigged alike.
- Objects that work together (a pet that walks to its bed, a lamp that lights near its switch) share a link tag set in
  the Builder: one finds the other and reads its pose and synced values, but can never move or change it
  ([Linked Objects](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/inventory-objects.md#linked-objects)).
  So each says what the other needs to know in a synced value its own copy owns, and the reader acts on it. Look again
  on a timer rather than once, since a device may not have loaded the other yet, and check a value or position before
  trusting it: anyone can give their object the same tag. Linking takes scripts, so it lives in the Balanced and Full
  Trust versions, and Play mode links nothing: test it in the app.
- Sound and particles that run on their own (rain, a purr, a thunder clap with each flash) need no script: a looping
  AudioSource or ParticleSystem with Play On Awake on a part that is always on, and a one-off on a part the Animator
  switches on at its frame (above). Other players' Safe copies keep no sound or particles at all, and Balanced copies
  have their own limits on audio sources and particles
  ([inventory objects](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/inventory-objects.md),
  [safety levels](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/safety-levels/overview.md)).
- Give an object's AudioSource a custom rolloff curve that reaches zero at its max distance, so the sound stops where
  the object's reach ends; a small hand-held item carries well at full volume within about 0.3 m, silent by about
  4 m (measured in the app).
- A reaction to the player (a sound when it is picked up, a sound and particles when it is knocked) is the object's one
  graph, the Script Machine on the prefab's root, and each copy runs its graph on its own:
  - A pickup: **On Grab** needs the SDK's BS Held Events on the object and fires only on the grabbing player's copy. For
    the whole room to hear it, the owner's copy watches the holder each frame (the holder is the same on every device)
    and, on a new pickup, sets a synced value every copy plays from
    ([inventory objects](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/inventory-objects.md),
    [VR interaction](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/vr-interaction.md)).
  - A press: a click reaches only colliders on the UI or Menu layer, and an object's layers are cleared when it spawns,
    so **On Click** never fires on an item ([layers](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/layers.md)).
    A desktop player sets it off by grabbing it with the grab key; a VR player can point and pull the trigger from a
    distance, which is a grab too. A BS Grab Handle needs its collider on its own object.
  - A knock: **On Collision Enter** never reaches an object's graph in the app, and the app replaces the Rigidbody on
    spawn, so a saved reference to it is empty. The owner's copy finds a knock from its own motion each physics step,
    with speed worked out from its position: moving at about 0.5 m/s or more and losing about 40 % of that speed in one
    step is a knock (measured in the app), with a short cooldown, sent to every copy as above.
  - A shake: each frame, take the object's own Transform position minus the holder's head position (**Holder Pose**),
    so a jump, a walk or a teleport cancels out and only the hand's motion is left; from the world position alone a
    jump set the shake off and a real hand shake didn't. Work out the speed from the distance moved that frame, capped
    so a teleport isn't a shake, then how fast that speed changes, capped so the jolt of a pickup stays under the line,
    and smooth it (a lerp of about 0.15 a frame). A smoothed change above about 18 is a deliberate shake, where a hand
    shaking about 10 cm three times a second averages about 23 (measured on SDK 4.0.47). Run the detection on the
    owner's copy (**Is Owner**) whenever anyone holds the item: it follows the holder's hand on every screen, so the
    owner's copy sees another player's shake and shares what it shows with everyone, while the holder's own copy only
    gives its own player feedback (a haptic buzz), so nobody gets two different results. Give it a cooldown as long as
    what it shows stays up, so each message is read before the next, and offer a button as well (**On Primary Down**)
    for players who can't shake.
  - The owner's copy sees a remote holder's hand through the network, slightly smoothed, so a gentle shake can fall
    under the line there; a shake seen from a remote holder takes a lower threshold. *Needs an app test:* the right
    value for it.
  - The owner's copy never sees another player's button presses, so a button (On Primary Down, a trigger) reaches the
    room only when the owner holds the item; anything everyone should see from another holder needs a trigger the
    owner's copy can see, such as the item's motion.
  - In the editor's Play mode nothing tells **Is Held By Me** or **Holder Pose** about a grab, so they read false and
    zero there whatever happens; to test a held reaction in Play mode, also keep a graph variable that **On Grab** and
    **On Release** set, and test the head-relative motion in the app.
  - Graph reactions run on other players' copies only at Balanced and Full Trust, and scripts in objects are not
    switched on for everyone yet; the Safe version stays silent.
- Synced values ([your copy and everyone else's](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/inventory-objects.md#your-copy-and-everyone-else39s)) carry
  what one copy decided to every copy, with three traps:
  - **On Synced Value Changed** fires only when the value changes, so setting the value it already holds shows nothing.
    An object that picks a random message never picks the one showing (or adds a counter), or the second shake in a
    row does nothing.
  - Let one value drive everything one event does (the message, its particles, its sound): with a second key for the
    sound, set in the same flow, the sound never played in Play mode (measured on SDK 4.0.47).
  - Only the owner's copy sets values, so the owner's copy makes every choice the room sees, also for something
    another player did to the item (above); another holder's copy never picks a result of its own.
- One particle system can serve both everyday motion and a burst, which matters where other players' copies keep only
  one ([safety levels](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/safety-levels/overview.md)): in the same flow, set the burst's start speed multiplier and shape (position,
  radius), **Emit** the burst, then set them back, so the steady emission carries on unchanged. A Limit Velocity
  dampen of about 0.02 lets the burst's swirl last a second or two before it settles.
- Snow in a globe of water falls slowly and evenly from gravity against drag, not from a velocity: with Limit
  Velocity's drag multiplied by the particle's velocity
  ([`multiplyDragByParticleVelocity`](https://docs.unity3d.com/ScriptReference/ParticleSystem.LimitVelocityOverLifetimeModule-multiplyDragByParticleVelocity.html)),
  a flake settles at the square root of 9.81 times the gravity modifier over the drag. Without that flag drag is a
  fixed slowing that froze every flake, and drag slows Velocity over Lifetime motion too, so leave that module off.
  Keep flakes inside the glass with collision planes in rings round the dome plus one just above the ground, and a
  collision dampen of about 0.25: at 0 flakes slid along the floor plane and out past the glass, at 1 they stuck to
  it. Start them slowly (a few cm/s), draw them as billboards (URP's unlit particle shader in Mesh render mode drew
  huge sheets over the whole view), and simulate the fall in the editor to read heights and speeds before looking.
- A point light inside a hand-sized object sits centimetres from what it lights, and light falls off with the square
  of distance, so its intensity is tiny: about 0.001 with a range of about 0.14 m lit a globe's inside, where 0.004
  washed it out and 0.0003 did nothing. Keep the palette's whites under about 0.9 and emission near 1, or bloom
  blows them out.
- What uploads is the prefab. Edits made to its copy in a scene are overrides that never upload, and a builder that
  rebuilds the prefab wipes them or leaves them pointing at parts that no longer exist. Before rebuilding an object
  the creator has edited, read the scene's overrides (`m_Modifications`, `m_RemovedGameObjects`), move them into the
  prefab or its builder, back up the scene, and revert only what the builder owns.
- An object carries Particle Systems, never a VFX Graph effect or a Gaussian splat: those are for worlds only
  ([what content may use](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/what-content-may-use.md)).
- An upload never changes: rebuilding asks Replace mine (frees the old one's storage) or Keep both. Keep `ProjectSettings/BSInventoryObjects.json` (which prefab is which object) in git.

## SDK docs

The SDK's own pages are the source of truth for component fields, limits and APIs; read the page before relying on an API fact here.

- [building-in-unity/inventory-objects.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/inventory-objects.md)
- [safety-levels/overview.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/safety-levels/overview.md)
- [safety-levels/three-versions.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/safety-levels/three-versions.md)
- [safety-levels/shaders.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/safety-levels/shaders.md)
- [building-in-unity/what-content-may-use.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/what-content-may-use.md)
