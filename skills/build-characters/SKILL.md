---
name: build-characters
description: "Use when making a character or creature: modelling, rigging, poses, animation, colliders a hand stops at, skinning and animation cost, and checking it against its reference. Asked as: a creature that walks around, an NPC, a pet."
metadata:
  category: "models"
  sdk-checked: "4.0.44"
  sdk-checked-on: "2026-12-09"
---

# Build characters

How one finds its way to a player or a place is [make-followers](../make-followers/SKILL.md).

## Characters

- A character's life goes in layers of one controller: the body's states on the base layer, and anything that should
  turn whatever the body is doing (looking at a player, nodding while talking) on additive layers. An additive clip
  moves by its difference from its own first frame, so a single-frame pose adds nothing: build each pose as two keys,
  the neutral pose then the pose. An empty state on an additive layer holds the last pose instead of easing back, so the
  layer's resting state plays the neutral pose against itself (a zero difference). Step the Animator in the editor
  (`Rebind`, then `Update` frame by frame in a call after the one that built it) and read the bones before calling a
  layer done. Pictures of a pose come from Play mode (`Play(state, 0, time)`, speed 0, render in the next call): in
  Edit mode the skinned mesh doesn't follow a manual `Update`, so a render or `BakeMesh` shows a stale pose. When the
  page switches a character's map root off in Play mode (any map but the current one), `Play` on it is dropped between
  calls: activate the root, then pose (`Play` and `Update(0)`, twice) and render in that same call, and throw away the
  first shot after activating, which the Animator's re-initialisation spoils. Check the pose by a bone's angle before
  trusting the picture.
- Motion that matches a sound is keyed from the sound, never by ear. Measure the take's events into a manifest beside
  the clips (10 ms RMS rises for knocks and taps, the loud stretch of an effort, the softer tail of a sigh), generate
  the keys from the manifest, and check both links mechanically: the manifest still matches the WAV (a replaced take
  fails until it is remeasured) and the clip moves at each measured time within one frame. Then size the motion for the
  distance it is seen from: a 2 cm finger tap or a 10 degree lean is in sync and still reads as stillness; judge it in
  a render from where players stand (taps near 4.5 cm, leans near 20 degrees read). A single-bone part rotates about
  its own pivot, so measure its angle, not its position.
- A gesture check measures what the gesture is for, not where one finger ends up: a hat touch passing "fingertip near
  the brim" can still be an open palm across the face. Check the read too (the face stays clear from the front camera,
  fingers together, palm facing the way the gesture needs), and look at the frames.
- A family of characters shares one skeleton (the same bone names and hierarchy); each member's joints are measured off
  its own mesh and its clips are generated from those joints, so a new member is new proportions, not new animation work.
- Find a generated model's joints from slices of its face centres weighted by area, per height band and per side: where
  the legs part, where the arms leave the body, where each limb's centre line bends. Raw vertices crowd where detail is
  and pull the centres off.
- Bone-heat weights, cut to the bones a vertex the engine will play (two, or four for a character with finger or thumb
  bones: Skinning and animation cost, below) and normalised before any preview, so Blender shows what the engine plays.
  Any vertex the heat solve leaves unweighted gets its nearest bone.
- The heat solve fails on a mesh too dense for it with only a one-line console warning that names no bone: every vertex falls to its nearest bone and the body bends in
  rigid chunks. Read how many it left and fail the build past a couple of percent. A layered generated mesh solves on a
  closed voxel copy (2 cm voxels for a 1.8 m figure; 1.2 cm already gets no solution) whose weights the mesh takes by
  nearest surface.
- Set the head joint below the chin. Skull and jaw move as one, but heat weights split by distance to the bones, so a
  head joint at mouth height leaves the lips and chin partly on the neck, and they slide over the teeth whenever a clip
  turns the head against the spine. Check that everything within a few centimetres of the teeth is nearly all Head.
- Run the export checks on each level of detail alone: only one shows at a time, and the far copy's faces lying inside
  the near one's read as holes to the see-through probe.
- A leg near straight at rest bends whichever way the IK solver picks, sideways included (bow legs), and choosing the
  pole angle by bending it instead twists the leg round its length. Set the knee joint on the hip-to-ankle line and a
  few percent of the leg's length forward of it; the pole angle that keeps the rest pose then bends it forward. Check it:
  lift the foot by a quarter of the leg and the knee should travel forward, barely sideways.
- Legs on IK, each foot copying the rotation of its target: a planted foot then holds still exactly. An in-place walk keeps
  each foot planted for most of the cycle and slides it back at stride over cycle time, which is the speed the game moves
  the character; write that speed beside the clips so the game can't drift from it. A foot pitching toe-down pivots on its
  toes: raise the ankle by the foot's length times the sine of the pitch, or the toes dig in. Under the legs and body
  goes a ground shadow drawn from the creature's outline ([light-a-world](../light-a-world/who-receives-what.md), Who receives what).
- Check every frame of every clip: the foot's distance from its target (the leg can't reach) and the lowest posed vertex
  (sinking into the ground). Fit a lying death to the ground by its torso's lowest point; feet standing on the ground
  hide a body floating above it.
- Pose rotations are easiest written about the model's axes: a bone's local rotation is its rest orientation's inverse
  times the turn times its rest orientation. An arm raised to strike goes up in front of the body (a turn toward the
  front), never back past the hip, or the elbow then folds the wrong way.
- Give the skeleton collarbones and lift them with the arm (about a third of its raise past horizontal-ish): an arm
  swung overhead from one joint inside the chest stretches the shoulder's skin into a band and the upper arm looks
  too long.
- An elbow folds in the plane its upper arm's twist sets. A raised arm bent with no twist folds its forearm across the
  head (a fist resting on the skull); a turn about the upper arm's own length points the fold back, so the fist winds
  up beside and behind the head. When a pose has to meet conditions (fist beside the head, club pointing back, hand on
  the ground), search the turns numerically against those conditions instead of guessing angles render by render.
- Review a pose with what it holds and from the side doing the work: an overhead wind-up with an empty hand reads as
  scratching the head, and from the far side the arm is hidden behind the head. Give reviews a stand-in weapon on the
  socket bone until the real one exists, and judge motion from a rendered video of every clip, not single frames.
- A held weapon is merged into the character's own skinned mesh, every vertex on its hand's socket bone. To save draws,
  it shares the character's material/submesh, following [optimize-meshes-and-materials](../optimize-meshes-and-materials/SKILL.md),
  Fewer renderers; merging while keeping a separate material does not remove that material's passes. The death clip
  can still throw it clear by keying that bone out of the hand onto the ground (lying on its flat side, its lowest
  vertex just above the ground).
  Throw it mostly sideways, moving out first and turning late, and lift it each frame until its lowest vertex clears
  the ground: a long haft turned near the body sweeps through it, and one still turning as it lands dips under.
- Check a skinned character's imported bounds after import: a bone scaled to nothing at rest (dust hidden until a death)
  can give a box hundreds of metres wide, and the renderer then takes its light-probe colour from the box's far-off
  centre (a pale ghost turned magenta) and never culls or drops to its far LOD. Fit the box in the import hook to a cube
  round the root bone that holds the mesh in any pose, recalculate the LOD group, and copy it to every coat.
- A pose kept as a static mesh (a corpse in its last pose) exports every LOD, named `_LOD0` and `_LOD1` like the live
  model, or a body at a player's feet shows the far model.
- A coat over part of a character (tar on the feet) is a skinned copy of the character's own faces under a height, lifted
  a few millimetres along the normals averaged at each spot, keeping the mesh's bones and weights: it follows every clip
  with no rig work. Stock URP ignores vertex colours, so fade its edge by thinning faces through a band (each kept by a
  fixed draw against its height) with a few splashes above it; on large faces a wandering edge line only follows the
  face rows. Pick the faces by the bone that carries them, so a hand or weapon hanging low takes none.
- A whole-body state (frozen) is the same skin over every face, lifted about twice as far, on a see-through palette
  variant near 30% opacity: the character keeps its own shape and colours under the glaze, where a block or shell
  around it reads as a lump. Each type's skin comes from its own mesh, so it fits every model, weapons included.
- A see-through character (a ghost) fades by vertex alpha, never by one material alpha, so parts like chains stay
  solid, and its shader writes depth first where it is mostly opaque: without that its back and inner layers draw over
  its front in no fixed order and it reads as shards from the side.
- A body lying dead lies flat: turn the hips until the line from hips to head is level (a hunched build needs well past
  90 degrees), drop any back-bends meant to counter the hunch, and stretch the legs out from where the hips come to
  rest. Measure it: the spine joints' heights should agree within a few centimetres.
- Seat a weapon's socket from the skin, not from a guessed joint: after weighting, the centre of the vertices the hand
  bone carries most of is the inside of the fist. Point the socket forward across the hand bone so a haft passes through
  the fist; a socket placed by eye leaves handles under the hand or along the fingers. Check it with close-ups of every
  weapon hand from the front and the side.
- Each weapon gets an attack that suits it: a club, axe or blade swings overhead, a spear thrusts. Keep a thrust's spear
  level by turning the wrist against the arm, elbow and chest pitch, so the hand moves while the spear keeps pointing
  where it did at rest.
- A faceted face's eyes come out as smudged facets. For a character seen up close (a shopkeeper), cut an almond socket
  into the head before skinning and set an asset eyeball cap behind it, about 2.4 cm across, every vertex on the head
  bone, as its own `_LOD0` mesh on its own material (the far LOD goes without). Any step that swaps materials on a model
  (a night palette) swaps only the palette, or the eyes lose theirs. Eye textures at 256 px look the same at that size (measured on SDK 4.0.37).
  Make the eyes in the script that builds the final model (the rig config for a rigged character, the facet config's
  `eyes` block for a static one), never in a step run afterwards: that step is lost on the next rebuild. The eye sits at
  the lids (the face averaged round the socket outline, since a generated face leaves a hollow behind painted eyes), on
  a ball a little wider than the opening; narrower shows its rim and the empty socket from the side, much wider breaks
  through the skin where the face curves back to the temple. Judge the eyes from the side, not only head-on.
- Generate characters standing upright in a symmetric A-pose: a mid-stride or leaning generation bakes its pose into
  the rest, so every clip inherits it and a death can never lie flat. Ask for it plainly in the image prompt ("standing
  still, both feet flat side by side, not running"); words like "leaning forward" or "crouched" come back as a pose.
- A family's clips carry distances (a hip drop, a foot set forward, the length of a fall): scale them by each member's
  hip height against the one they were tuned on. Fit a fall to each body key by key: lift each key until the body clears
  the ground (lying keys exactly touching it), slide any foot target past ~95% of the leg's length along the ground
  toward the hip, lift a heel a bent leg's skin pulls under, and add a fitted key wherever the interpolation between
  two fitted keys still dips.
- Writing a Legacy clip from code: `SetCurve` on one component of a vector property (`localPosition.x`) fills the
  components you don't write with zero, so a bone whose position or rotation changes at all gets every component written,
  constant ones included.
- For variety in a creature's idle, give one model an Animator controller and let the page choose states or trigger
  transitions through `BS.Unity.Animator`. A long composed loop is also useful for a fixed sequence (hold a pose, add
  breathing, play a rare action once). Fit the animation to its surface each frame in the editor
  (tail and paws over an edge) rather than trusting the pack's floor-level poses. A fit that decides per joint (bend down
  once past the edge) jumps whenever a moving joint crosses, so apply it only while the pose holds and fade it in and out
  over a second or two; let the limbs sink into it after the creature settles. Pack actions that move spine bones (big
  stretches) read as rubber at full strength: blend them partly over the resting pose. Render a contact sheet of the
  whole action and list each joint's largest per-frame turn before calling it smooth.

- An animated creature players can touch carries a sphere collider on every bone that moves the body (body, head,
  legs, tail), each on a kinematic Rigidbody so the animation carries it, sized to the skin plus its fur or clothing.
  Hands then stop at the surface a player sees, wherever the pose has put it, and the creature never pushes players
  about. Put the spheres on a layer hands can't pass and keep each at the visible surface, as
  [place-furniture-and-props](../place-furniture-and-props/SKILL.md), Hand-solid scenery, holds for every collider.
  Fit them from the skin each bone carries after weighting, never by eye, and check from several poses that no hand
  sinks into fur or stops in the air beside it.

## Skinning and animation cost

- Skinned enemies: Skinned Mesh Renderer Quality 2 Bones, Update When Offscreen off, and the Legacy Animation component's
  Culling Type Based On Renderers so nobody animates what no one sees (a clip that moves the root then freezes off-screen,
  and a clip on an object with no renderer, a light's flicker, may never play under that setting).
- A lone character with finger or thumb bones takes 4 Bones: its hand vertices blend forearm, hand, fingers and thumb,
  and 2 Bones caves the hand in. Blender's renders use every weight, so they hide this; judge a posed hand in Unity.
- For an Animator, `CullUpdateTransforms` skips off-screen bone transforms, retargeting and IK while the controller
  continues to advance; it is not zero total Animator cost. `CullCompletely` stops off-screen evaluation too, but pauses
  its state progression. Choose by whether unseen transitions must finish, and keep Update When Offscreen off on skins.

## SDK docs

The SDK's own pages are the source of truth for component fields, limits and APIs; read the page before relying on an API fact here.

- [reference/performance.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/reference/performance.md)
