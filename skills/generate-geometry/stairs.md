# Stairs and generated colliders

- Every step and stair, however small (a stair flight, a raised cockpit, a dais), gets a slope collider players walk
  instead: a plane through the step edges from the lower floor to the upper one, with the steps themselves visible but not
  solid. Steps as colliders catch feet on every riser and make climbing them awkward in VR.
- Check a spiral stair by walking its collider, not by looking: step round it in small angle steps (about 4 degrees)
  at mid radius, ray down for the walking surface and up for headroom. The sampled surface should climb at the slope
  the stair's rise per turn gives, with no jump between samples; the riser sizes in
  [place-furniture-and-props](../place-furniture-and-props/SKILL.md) apply to the visible steps, and its headroom to
  every sample. Landing boxes cut as wedges overhang
  the flight below at mid radius and steal its headroom, so the up-ray finds them where a look from outside doesn't.
- Scene report check for walkable mesh colliders: [test-in-play-mode](../test-in-play-mode/SKILL.md).
- A generated structure writes its own collider boxes beside its mesh (centre plus three half-axes in the model's space),
  and the scene's hook-up attaches them under the placed model: rebuilding the model rebuilds its colliders, and a box on
  a moving piece (a gate leaf) moves with it. Boxes only where people would walk through something or stand on it.
