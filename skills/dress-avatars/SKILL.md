---
name: dress-avatars
description: "Use when a world lets players put on clothes over whatever avatar they wear: a wardrobe, changing room, costume or uniform with jackets, shirts, trousers, coats and hats that bend with the body and fit tall, short, slim and large avatars. Covers hanging a skinned garment on a player's joints, sizing it to each avatar, looser and tighter buttons for weight and thick clothes, hats with room for hair, and the wearer's own copy in the mirror. Also when a shirt pokes through a jacket, sleeves come away from the arms in your own mirror but look right to others, clothes twist or stay one size on every avatar, or a world should hide what an avatar already wears."
metadata:
  category: "interaction"
  sdk-checked: "4.0.50"
  sdk-checked-on: "2027-01-01"
---

# Dress avatars

A garment here is a skinned mesh that hangs on the player's joints and goes over what their avatar already wears. The
method gets it onto any avatar, moving with the body and about the right size. How close it sits is the cut, which is
the creator's own work and can keep improving without touching the rest.

A stiff item on one bone (a badge, a tool) needs none of this: [make-an-inventory](../make-an-inventory/SKILL.md), An
item on the player. An avatar that comes with its own clothes is
[check-custom-avatars](../check-custom-avatars/SKILL.md).

- [rig.md](rig.md): open it when building or mending the rig in the scene: the joints, the frames between them, the size
  objects, the sleeves and the wearer's own arms.

*Needs an app test:* clothes on this rig have been worn in the app by several players, and others saw the sleeves follow
the arms. Sizing from the joints, the size buttons and the wearer's own arm pose have been checked in Play mode only,
and the cost of a room full of dressed players hasn't been measured on a headset.

## Tell the creator first

- **A world can't take off, hide or change what an avatar wears**, as the SDK documents no call for it. Clothes go over the
  avatar's own, so hoods, thick jackets, backpacks, skirts and long hair can show. Loose outerwear hides the most: offer
  a coat or a robe beside tight tops.
- **A world can't read how wide a body is.** Joints give height, shoulder width and limb lengths, never weight or a thick
  hoodie. That is what the size buttons are for. Measuring the avatar with a hidden camera got its width wrong by up to
  16 cm, so don't build on it.
- A perfect fit on every avatar isn't possible. Agree which bodies and clothes it should cover, and stop there.

## How the parts fit together

| Part | Does |
| --- | --- |
| The page's shared record | Who wears what, in which size |
| The wearer's page | Attaches the joints of that player's set, for everyone to see |
| A graph in the scene | Shows the garments, sets their size and turns the sleeves, on every player's copy |

1. Put as many sets in the scene as players may be dressed at once. One copy has one wearer, and players who join later
   need every set to be there already. A set is one group of joints that carries whatever its wearer picks, so a top, trousers
   and a coat share it.
2. Keep the record with the host ([share-state-and-sessions](../share-state-and-sessions/SKILL.md)): one entry per set with
   the wearer's `uid`, their garments and their size, emptied when they leave. One garment per place (head, top, legs);
   a coat takes the top's place unless it was cut to go over one.
3. Each page attaches the joints of its own player's set, and detaches those no longer needed:

```ts
const attached = await joint.AddComponent(
  new BS.AttachedObject({ avatarAttachmentPoint: BS.AvatarBoneName.HIPS, attachmentPosition: new BS.Vector3(0, 0, 0), autoSync: true }),
);
await attached.Attach("me");
```

4. The page can't change an object once it is on a player, so it tells a graph what every set shows and the graph does
   it. Send the whole state again every second or two, as a graph may load late or miss one
   ([write-the-page-script](../write-the-page-script/player-controls.md)).

The attachment points and `autoSync` are on the SDK's
[AttachedObject page](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/vr-interaction.md#attachedobject).
Each joint needs a stable object id and must not be a synced object as well
([attachments](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/multiplayer/overview.md#attachments-and-seats)).

## Cut the garment

- Model it on the Play mode avatar in its rest pose, but check it on bodies, not on that avatar alone: slim, average, full
  and round-bellied, each in a T-shirt and a hoodie. Clothes cut for the robot alone have no room for a body. Keep the SDK's
  avatar out of your repo and asset library.
- Skin it to bones named after the joints in [rig.md](rig.md). Bring the weights of a long sleeve over the elbow too, or the
  forearm comes through.
- Give it shape keys for room, each only ever making it wider: `Chest`, `Belly`, `Hips` and `Arms` on tops, `Belly`, `Hips` and `Legs` on
  trousers. They add no triangles. Import blend shapes ([use-the-blender-pipeline](../use-the-blender-pipeline/SKILL.md)).
- Hang a top over the trousers, and turn its edges in. Draw both sides of the cloth, as the inside shows for a few pixels
  in a deep fold at the armpit or the knee.
- Check standing, walking, sitting and with raised arms, from the front, side and back. Colour the test body brightly, so what
  comes through is easy to see.
- Cloth that hugs a body can win ties with it: a shader that writes a depth about 2 cm nearer to the eye hides small
  breaks without moving anything on screen. Give trousers a smaller step than the top that hangs over them.

## Size it

**From the joints, by itself.** Compare the avatar with the one the garment was cut on:

- `wide`: the distance between the two upper arm joints, as a ratio of the same on the first avatar.
- `tall`: from the middle between those joints down to the hips, as a ratio.
- `deep`: the mean of the two, as nothing measures it.

Scale the chest by `wide` across, `tall` up and `deep` front to back; the hips and waist by `deep`, `tall` and `deep`; each
limb by `deep` across and by its own bone's ratio along. Three things go wrong here:

- A joint that hasn't reached its player yet gives a size nobody has. Ignore a ratio far outside real bodies (below 0.4 or
  above 2.5).
- Raised arms lift the shoulders. Take a new size only once it has stayed changed for a few readings, which also catches a
  player who changes avatar.
- Scale an object that holds nothing but cloth, never a frame other frames hang from, or the sizes multiply down the arm.

**From the player, for weight and thick clothes.** A looser and a tighter button step through a few sizes, each a set of
shape key weights. For one wardrobe these four covered
test bodies in Blender from slim to full over a hoodie; measure your own garments. In percent:

| Size | Chest | Belly | Hips | Arms | Legs |
| --- | --- | --- | --- | --- | --- |
| Slim | 10 | 0 | 0 | 0 | 30 |
| Regular (start) | 25 | 30 | 12 | 0 | 30 |
| Full | 50 | 60 | 30 | 5 | 45 |
| Over thick clothes | 100 | 80 | 75 | 50 | 50 |

- The size goes into the shared record, so everyone sees the same one, and is kept for the next visit with `savedChoices`
  ([write-the-page-script](../write-the-page-script/shared-state.md)).
- A top and the trousers under it take the same step. With less room in the top, the trousers come through it.
- Say so when the last step is reached, and suggest the loose coat.

**Hats.** Hair and headphones need room, so give hats sizes of their own, such as 1, 1.12 and 1.25. Scale about the hat's
own band, not the head bone, or a larger hat rises off the head.

## The wearer's own copy

The wearer doesn't see the joints others see, so their copy needs its own rules, or the mirror shows a fit nobody else gets.

- **Hat.** For the wearer the head point is their eyes; for everyone else it is the avatar's head bone. Offset the hat for
  each, and scale the wearer's offset with the hat's size.
- **Hide the hat from its wearer's eyes** by putting it on the layer only mirrors show
  ([layers](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/layers.md), Invisible), on the wearer's page alone.
- **Sleeves.** The wearer's hand and forearm points follow their physics hands, not the arms their avatar shows. On PC the
  two differ, so sleeves float in the wearer's mirror while others see them right. Work the arms out instead:
  [rig.md](rig.md), The wearer's own arms.

## Check it

1. In Play mode, on the robot: every garment at every size, standing, sitting, walking and with raised arms. The second
   player in the SDK's local multiplayer is a dummy whose shoulders are swapped, so never judge sleeves on it
   (measured on SDK 4.0.50).
2. In the app, with two players: a picture of the wearer's own mirror beside one the other player takes at the same moment,
   on PC and in a headset. Sleeves, hat height and size must match.
3. A slim and a full avatar, then one in a hoodie and one in a thick jacket, at each size.
4. Change avatar while dressed. Leave and come back. Let a third player join late: they must see the same clothes and sizes.
5. As many dressed players as the world allows, in one view on the lowest headset, with and without the clothes
   ([measure-performance](../measure-performance/SKILL.md)). Each dressed player adds their garments' triangles and draws.

## SDK docs

The SDK's own pages are the source of truth for component fields, limits and APIs; read the page before relying on an API fact here.

- [components/vr-interaction.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/vr-interaction.md)
- [multiplayer/overview.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/multiplayer/overview.md)
- [building-in-unity/layers.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/layers.md)
- [building-in-unity/what-content-may-use.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/what-content-may-use.md)
