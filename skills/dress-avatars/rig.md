# The rig a garment hangs on

Contents: [The idea](#the-idea), [The joints](#the-joints), [The frames](#the-frames), [The size objects](#the-size-objects), [The sleeves](#the-sleeves), [The wearer's own arms](#the-wearers-own-arms), [Faults and their causes](#faults-and-their-causes).

## The idea

Avatars turn their bones in different ways, so a garment bone that copies an avatar bone's rotation comes out twisted on
some of them. Use only **where** each joint is. Between the joints hang frames of your own that aim from one joint to the next,
and the garment is skinned to bones under those frames:

`attached joint` (only its place counts) → `frame` (aims at the next joint) → `size object` (scales) → `garment bone`

`Tools > AltspaceVR-Kit > Build a wardrobe` builds all of this ([SKILL.md](SKILL.md), Build it with the kit). A rig of your own
is built in the editor from a script too, with every joint standing where it is on the avatar the garment was cut on, in its
rest pose. What the garment is skinned to is then the pose it was made in, and its bones keep the right offsets.

## The joints

Fifteen for a full outfit: head, hips, chest, and on each side upper arm, lower arm, hand, upper leg, lower leg and foot. Hands and
feet carry no cloth; they are what the forearm and shin aim at. A player in only a hat needs only the head.

Each is an empty object attached with no offset. Put them all out of sight until someone wears them.

## The frames

| Frame | Stands at | Aims at | Side taken from |
| --- | --- | --- | --- |
| Hips | The hips joint | The middle between the upper arms | The right upper leg |
| Chest | The middle between the upper arms | The hips | The right upper arm |
| Waist | The top of the scaled hips | The lower end of the scaled chest | The right upper leg |
| Each upper leg and lower leg | Its own joint | The next joint down | The body's own right |
| Each upper arm and lower arm | Its own joint | The next joint down | [The sleeves](#the-sleeves) |

- **Hang the chest from the shoulders, not from the chest bone.** The chest bone sits at a different height on each avatar,
  while the middle between the shoulders is in the same place of every body.
- Unity's Position Constraint and Aim Constraint do all but the arms without a graph; both are on the
  [list of what content may use](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/what-content-may-use.md).
  A Position Constraint with both upper arms as equal sources stands in the middle between them.
- The waist follows marks under the hips' and the chest's size objects, so the cloth between never parts from either as they scale.

## The size objects

One under each frame, with its Y axis along the bone, holding only garment bones. The graph sets its scale from the
ratios in [SKILL.md](SKILL.md), Size it. Frames hang from other frames, size objects never do.

Give each Skinned Mesh Renderer the hips frame as its root bone and bounds wide enough for raised arms and a seated
player's knees (a box reaching about 1.3 m each way), or the garment vanishes at the edge of the view.

## The sleeves

An arm can point any way, and an Aim Constraint turns over when the arm passes its side direction. A graph on Late Update
turns each arm part the shortest way from how it rests:

1. Put the frame at its joint, in its parent frame's space (chest for the upper arm, upper arm for the forearm).
2. Take the direction from there to the next joint, in that same space.
3. Set its local rotation to `Quaternion.FromToRotation(restDirection, direction)`.

Rest the graph while its set has no sleeves on: switch off the object that holds it.

## The wearer's own arms

On the wearer's own page the lower arm and hand points come from the physics hands, so the elbow and the wrist are worked
out. Lengths are those of the avatar the garment was cut on, times `deep`.

| The wearer | Elbow | Wrist |
| --- | --- | --- |
| On PC, that hand empty | Down from the shoulder in the chest frame, about 9 degrees outward | On from the elbow, about 15 degrees forward |
| On PC holding something, or in a headset | Along the upper arm point, by the upper arm's length | The hand point while it is a believable distance from the elbow, else straight on along the upper arm |

- A believable distance was 0.16 to 0.36 m for a 0.25 m forearm. Further off, the physics hand isn't where the avatar shows it.
- The page knows which hand holds something from the `grab` and `drop` events of the things players can carry, and tells the
  graph with the rest of what is worn.
- The resting angles are an estimate of how the app's avatar stands. Set them beside the avatar in the app's mirror.
- Scale the wearer's own arms along the bone by `deep`, as there is no real forearm to measure.

## Faults and their causes

| What shows | Cause |
| --- | --- |
| Clothes twist on some avatars | A garment bone takes an avatar bone's rotation |
| The top sits too high or too low on some avatars | The chest hangs from the chest bone |
| The same size on everybody | An attached object keeps its own size; nothing scales the size objects |
| The forearm is far too thick or long | A frame is scaled instead of a size object |
| The sleeve flips as the arm rises | An Aim Constraint turns the arm |
| Sleeves float in the wearer's mirror, right for others | The wearer's copy uses the physics hands |
| A garment vanishes near the edge of the view | The renderer's bounds are too small |
| The clothes swell or shrink as the arms rise | The size follows every reading |
