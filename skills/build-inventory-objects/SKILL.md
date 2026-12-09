---
name: build-inventory-objects
description: "Use when making a player inventory object (a prefab built in the SDK's Builder): its versions for each safety level, physics, animation and see-through bodies."
metadata:
  sdk-checked: "4.0.44"
  sdk-checked-on: "2026-12-09"
---

# Build inventory objects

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
- A mesh used straight from an FBX (as a collider or a MeshFilter) is exported with Blender's `bake_space_transform`, so
  the mesh itself stands Y-up rather than relying on the file's object rotation. Only for static meshes: Blender marks Apply Transform as unreliable with armatures and animation, so a rigged item keeps its rotation and uses the Unity importer's Bake Axis Conversion instead.
- An upload never changes: rebuilding asks Replace mine (frees the old one's storage) or Keep both. Keep `ProjectSettings/BSInventoryObjects.json` (which prefab is which object) in git.

## SDK docs

The SDK's own pages are the source of truth for component fields, limits and APIs; read the page before relying on an API fact here.

- [building-in-unity/inventory-objects.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/inventory-objects.md)
- [safety-levels/three-versions.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/safety-levels/three-versions.md)
- [safety-levels/shaders.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/safety-levels/shaders.md)
- [building-in-unity/what-content-may-use.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/what-content-may-use.md)
