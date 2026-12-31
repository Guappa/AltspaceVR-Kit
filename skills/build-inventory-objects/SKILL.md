---
name: build-inventory-objects
description: "Use when making an item players keep in their inventory, a player inventory object (a prefab built in the SDK's Builder), shared by every player by default: its versions for each safety level, physics, animation, a sound when it's pressed and particles when it hits something, a toy that reacts when shaken (a snow globe), see-through bodies, light and snow inside a small glass body, looks that hold at Safe (an item that turns white, faint or seamed there), glass that warps what is behind it, hollow shells a player stands inside (a hamster ball, a cage), a slow floaty bounce, and objects that find and read each other (link tags)."
metadata:
  category: "models"
  sdk-checked: "4.0.47"
  sdk-checked-on: "2026-12-22"
---

# Build inventory objects

## Files beside this one

Before you plan or build, open each file whose line matches the task.

- [reactions.md](reactions.md): open it when an item does something when picked up, pressed, shaken or knocked, or keeps a value every player sees: its graph, sounds and particles.
- [looks-at-safe.md](looks-at-safe.md): open it when an item turns white, faint, dark or seamed for other players, or uses a shader of your own.
- [see-through-items.md](see-through-items.md): open it when an item is glass, a bubble, a cloud or a globe: light and snow inside it, and glass that warps what is behind it.
- [shells-and-bounce.md](shells-and-bounce.md): open it when a player stands inside an item (a hamster ball, a cage), or a ball should drift and bounce slowly.

These are objects players own in the app and bring to any world. What players carry within one world's game (a backpack,
chests, ammo) is [make-an-inventory](../make-an-inventory/SKILL.md).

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
  them ([reactions.md](reactions.md)).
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
  they get, and keep scripts and heavier parts for the Balanced and Full Trust versions. The methods
  for shaders of your own are for the versions that keep their own shaders.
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
  footprint. A mesh collider is made convex on spawn, so a concave body keeps its hollows only
  when built from several primitive or convex colliders (64 at most, one Rigidbody; [shells-and-bounce.md](shells-and-bounce.md)).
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
- What uploads is the prefab. Edits made to its copy in a scene are overrides that never upload, and a builder that
  rebuilds the prefab wipes them or leaves them pointing at parts that no longer exist. Before rebuilding an object
  the creator has edited, read the scene's overrides (`m_Modifications`, `m_RemovedGameObjects`), move them into the
  prefab or its builder, back up the scene, and revert only what the builder owns.
- An object carries Particle Systems, never a VFX Graph effect or a Gaussian splat: those are for worlds only
  ([what content may use](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/what-content-may-use.md)).
- An upload never changes: rebuilding asks Replace mine (frees the old one's storage) or Keep both. Keep `ProjectSettings/BSInventoryObjects.json` (which prefab is which object) in git.
- Which upload a prefab updates follows the first filled slot's prefab: renaming that prefab in Unity keeps the link,
  while a new Safe prefab put in front of it starts a new object. The name and description players see are typed in the
  Builder's Inventory tab, which fills in the last upload's, so a rename in Unity alone doesn't change them.

## SDK docs

The SDK's own pages are the source of truth for component fields, limits and APIs; read the page before relying on an API fact here.

- [building-in-unity/inventory-objects.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/inventory-objects.md)
- [safety-levels/overview.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/safety-levels/overview.md)
- [safety-levels/three-versions.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/safety-levels/three-versions.md)
- [safety-levels/shaders.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/safety-levels/shaders.md)
- [building-in-unity/what-content-may-use.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/what-content-may-use.md)
- [shaders/overview.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/shaders/overview.md)
- [shaders/matcap-lit.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/shaders/matcap-lit.md)
- [components/rendering.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/rendering.md)
- [components/vr-interaction.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/vr-interaction.md)
