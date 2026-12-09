---
name: build-game-props-and-effects
description: "Use when a game needs aimed props, things players build during play, or shots and hit effects."
metadata:
  sdk-checked: "4.0.44"
  sdk-checked-on: "2026-12-09"
---

# Build game props and effects

## Aimed props

- A prop that aims (a turret, a mounted crossbow) is one skinned mesh on a few bones: Yaw turning it on its mount, Pitch tilting
  it about its axle, each part's vertices on its bone alone. The game sets Yaw and Pitch toward the target; it stays one
  renderer, one draw call. Write its bone names, aim limits and muzzle (relative to the Pitch pivot) beside it for the
  game.
- Its clips never key the aim bones: Legacy clips write every bone they key, so a Fire clip keying Pitch snaps the aim
  back to level. Put the shot's motion (a kick, a recoil, a string) on bones under Pitch, and it plays along wherever
  the prop is aimed.
- An `Animation` component plays only clips marked Legacy, and an Animator only non-Legacy ones. Moving a model's
  import to Generic for an Animator leaves any `Animation` on it holding clips that never play in the space, which the
  build checklist reports: the builder that adds the Animator removes the `Animation`, and a model kept on an
  `Animation` keeps its import on Legacy. A scene test fails on an `Animation` holding a non-Legacy clip.
- Use one model with an Animator controller when the page chooses an action or its speed. Reach it through
  `GetComponentAsync(BS.Unity.Animator)` and drive parameters, `Play`, `CrossFade` or `SetSpeed` (see [write-the-page-script](../write-the-page-script/SKILL.md)).
  Keep aim bones out of the animated curves so actions leave the page's aim intact. A fixed Legacy action can still
  play from an Animation on the Pitch bone, with relative paths and only the curves below it, restarted by toggling
  that object. Different playback speeds do not require separate models.
- A string or rope between a moving bone and a fixed one stays straight when its vertices blend from the moving end
  (fully on its bone) to the fixed end (fully on the other), shared by distance from the moving end. The same goes for
  a chain holding a hovering prop down: the prop on a Float bone under a fixed Anchor, each chain fading from Float at
  the prop to Anchor at its mount, and a looping clip easing Float up and back over a few seconds. The chain stretches
  with the hover and its foot stays put; two bones and one clip, still one renderer.

## Things built in play

- A build-up effect is a separate model shown only while it plays, then swapped for the plain one, which stays unskinned
  and cheap: the finished model cut into height bands, each on its own bone, popping up in turn from scale zero, with a
  glowing ring riding the build front. Slice the mesh at every band's bottom before sorting faces into bands, or tall
  inner faces (a tower's core) pop up whole with a middle band; then split the edges between bands so no vertex is
  shared. Make it from the finished model's own .blend so the two always match.
- A floating sign that stands for a thing (a hammer over a plot to build on) is that thing's silhouette in that thing's
  colours, the ones the world already gives it elsewhere (the build animation's wood and iron), never one pale colour:
  a symmetric shape in a single tint reads as a blank signboard on a post. Give it what makes it that object and not
  another (a hammer's head offset, a flat face on one side and a peen on the other), tilt it the way the icon is
  usually drawn, and render the outline flat against the ground colour before exporting.
- Drive a growth effect through an Animator state on a holder (scale from nothing, a little overshoot), keeping the
  finished model underneath. Use Always Animate if the holder must reach full size while its child is hidden. A fixed
  Legacy Grow clip may also restart by toggling its holder; that is optional, not a page API limitation.
- A sound for a change goes on one silent BS Audio Source per spot holding the clips (play on awake off), played by
  index with `PlayOneShot`: a source that plays when its object switches on also plays for every object left on at load.
- Sounds that repeat all game (shots, impacts, a crystal's hum) fade linearly to silence across part of the field, not
  all of it: about 35 m for a weapon firing, 28 m for impacts and an enemy's dying cry, 8 m for a looping hum.
  Much shorter and a player hears nothing unless standing at a tower (18 m left the terrace silent); heard across the
  whole map, every turret at once becomes a din. A looping hum may play on awake: at load it stops when the page hides
  its object, and from the arrival point it is out of earshot.

## Shots and effects

- A shot in flight is a pooled Rigidbody with no collider, launched once by the page with the velocity that lands it on
  the target after a chosen flight time; the page plays the impact when that time is up, so nothing has to collide or
  report back. A falling shot gets a steady spin that tips its nose from launch heading to landing heading.
- Pools hold enough of each shot and effect for every tower to have one in the air, parked under the ground so a burst
  playing at load is never seen; the page takes them in turn and restarts each by switching it off and on. A pooled
  body starts hidden (a start-hidden clip, so the SDK still registers it): switched on while parked it falls under gravity
  all game, a body simulated for nothing, and carries that fall into its first frame when reused, so the shot seems to
  leave from below its muzzle. One pool can serve falling and straight styles if the page sets the body's gravity on
  each launch.
- Lightning is a zigzag of unit length along +Z, which the page places at the caster, turns to the target and stretches
  by the distance; the zigzag's sway is in metres across, so it stays jagged at any reach.
- Particles are small solid palette meshes (a chip, a puff, a splinter), never soft transparent sprites: they match the
  faceted look and cost no overdraw on Quest. Size them in metres from a 1 m mesh, shrink them to nothing over their
  life instead of fading, and aim a burst's cone (it looks along +Z) up from the ground.
- Something read from every side (a health bar) is flat plates under the SDK's BS Billboard, turning about Y alone
  with smoothing 0, so the app turns it to each viewer with nothing from the page. It faces the camera with its -Z
  side (the billboard points +Z away from the viewer), and anything drawn in front of a backing stands a couple of
  centimetres toward the viewer, past where a headset's depth buffer would let the two fight.
- A file of several meshes keeps each mesh's own name only if the export copies take the originals' names; Unity finds
  a particle's mesh by that name.

## SDK docs

The SDK's own pages are the source of truth for component fields, limits and APIs; read the page before relying on an API fact here.

- [components/audio.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/audio.md)
- [components/rendering.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/rendering.md)
