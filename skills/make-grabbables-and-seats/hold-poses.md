# How a held thing sits in the hand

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
