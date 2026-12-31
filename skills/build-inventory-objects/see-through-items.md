# See-through items, snow globes and glass

## Light and snow inside

- Light inside a see-through body (a strike in a cloud) is brightest where the line of sight passes nearest its source,
  not a spot painted on the skin, and the room lights it throws stay put: a moving pool reads as a disco light. Spawned lights are capped at 15 m range and intensity 5, cast no shadows, and number 4 at most; directional and area lights are removed. A part
  that must hang straight down at any angle (a bolt) is a vertical-billboard particle started inside the body.
- A see-through body draws depth first, then its colour, so its far side never shows through its near side; fading the
  colour toward the silhouette makes soft-edged things (clouds, ghosts) read soft instead of cut out.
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

## Glass that warps what is behind it

- On PC the shader bends the screen behind the item (`SampleSceneColor`). Quest gives shaders no such picture
  ([screen textures](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/rendering.md#custom-shaders-in-vr)), and a Platform Filter isn't
  allowed on an item, so one shader holds both looks and branches on `SHADER_API_MOBILE`.
- On Quest a Camera in the middle of the item draws to a Render Texture and the shader bends that instead (seen working
  in the app on a Quest at Full Trust). A BS Billboard on the model turns the mesh and the camera under it together, so
  the mesh's object space is the camera's space; the near clip plane sits at the item's radius, so the item stays out of
  its own picture.
- Other players' copies keep the camera only at Full Trust
  ([what content may use](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/what-content-may-use.md)). Where it was taken off,
  the texture stays black: test a few texels in the vertex shader and draw the matcap look ([looks-at-safe.md](looks-at-safe.md)) instead, so Balanced
  copies on Quest match the Safe ones.
- What it costs: the camera draws the world a second time, on the owner's PC too, so start with a small texture and
  measure on a Quest; both eyes get the same flat picture; and two copies of one prefab share one texture, so they show
  the same view.
- Keep the view clear from inside an item a player rides in: a world that bends as they roll is uncomfortable
  ([design-for-comfort-and-access](../design-for-comfort-and-access/SKILL.md)).
