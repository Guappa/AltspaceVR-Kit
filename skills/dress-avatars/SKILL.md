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

- [rig.md](rig.md): open it when clothes hang or bend wrong, or to build a rig of your own: the joints, the frames between
  them, the size objects, the sleeves and the wearer's own arms.

The method works in the app: players have worn clothes sized from their joints and with the size buttons. What an avatar
already wears still shows through in places. *Needs an app test:* the kit's own build of it, which has run in Unity only, the
wearer's own sleeves beside another player's view, and what a room full of dressed players costs on a headset.

## Tell the creator first

- **A world can't take off, hide or change what an avatar wears**, as the SDK documents no call for it. Clothes go over the
  avatar's own, so hoods, thick jackets, backpacks, skirts and long hair can show. Loose outerwear hides the most: offer
  a coat or a robe beside tight tops.
- **A world can't read how wide a body is.** Joints give height, shoulder width and limb lengths, never weight or a thick
  hoodie. That is what the size buttons are for. Measuring the avatar with a hidden camera got its width wrong by up to
  16 cm, so don't build on it.
- A perfect fit on every avatar isn't possible. Agree which bodies and clothes it should cover, and stop there.

## Build it with the kit

The app hangs an object on a player and shows it to everyone. The kit adds the rest: who wears what, the rig that fits and
bends it, and the sizes. The garments and the board players press are the creator's.

**In Unity**

1. Save the scene, as the wardrobe's graphs are kept in a folder beside it, then run
   `Tools > AltspaceVR-Kit > Build a wardrobe` with nothing selected. It makes an empty `Wardrobe` at the world's origin.
   Keep the furniture players see in an object of its own.
2. Put each garment under it, lined up with the joints in its `Rest pose`: under `Hats` what hangs from the head, any mesh
   (its physics and scripts are left out); under `Clothes` what bends with the body, [cut as below](#cut-the-garment). Name each one as the page will.
3. In the Wardrobe's variables set `Sets`, the players who may be dressed at once. One copy has one wearer, and players who join
   later need every set to be there already, so the scene holds them all. Each list ending in ` room`, such as `Chest room`,
   holds how far each size turns up the shape key of that name, in percent; `Hat sizes` holds the scales.
4. Select it and run the same menu item again, and after every change to a garment or a variable. The Console prints the
   options for the page. The sets are rebuilt whole, so change the garments, never the sets.

**On the page**

```ts
import { wireWardrobe } from "altspacevr-kit/features";

const wardrobe = await wireWardrobe(scene, store, game, {
  name: "Wardrobe", sets: 12, garments: { Bowler: "head", Coat: "top", Shirt: "top", Jeans: "legs" },
  storage, carried: [lantern],
});
const answer = wardrobe.wear("Coat");
if (!answer.done) showPlayer(answer.explanation);
```

- A garment's place is `head` for everything under `Hats` and any word for the rest. One goes on in each place, so a coat
  named `top` replaces a shirt. Give it a place of its own only when it was cut to go over one.
- `wear`, `takeOff`, `takeOffAll` and `resize("clothes", 1)` are for the board's buttons; `subscribe` gives the board what this
  player wears, their sizes and whether every set is out.
- `carried` lists what players can pick up. On a flat screen an arm hangs until its hand holds one of them; leave one out
  and the sleeve stays down in its wearer's own mirror while the avatar's arm is up.
- `mayChange` is the world's own rule, such as no changing during a round.
- The set of someone who leaves is free again after `absentSeconds`, so a lost connection doesn't undress them at once.

The attachment itself is the SDK's
[AttachedObject](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/vr-interaction.md#attachedobject). Don't make a
joint a synced object as well
([attachments](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/multiplayer/overview.md#attachments-and-seats)).

## Cut the garment

- Model it on the Play mode avatar in its rest pose, but check it on bodies, not on that avatar alone: slim, average, full
  and round-bellied, each in a T-shirt and a hoodie. Clothes cut for the robot alone have no room for a body. Keep the SDK's
  avatar out of your repo and asset library.
- Skin it to bones named `Hips`, `Spine`, `Chest`, and for each side `LeftUpperArm`, `LeftLowerArm`, `LeftUpperLeg` and `LeftLowerLeg`.
  The build stops and names any other bone that moves cloth. Bring the weights of a long sleeve over the elbow too, or the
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

**From the joints, by itself.** The kit's graph compares the avatar with the one the garment was cut on, the `Rest pose`:

- `wide`: the distance between the two upper arm joints, as a ratio of the same on the first avatar.
- `tall`: from the middle between those joints down to the hips, as a ratio.
- `deep`: the mean of the two, as nothing measures it.

The chest scales by `wide` across, `tall` up and `deep` front to back; the hips and waist by `deep`, `tall` and `deep`; each
limb by `deep` across and by its own bone's ratio along. In a rig of your own, three things go wrong here:

- A joint that hasn't reached its player yet gives a size nobody has. Ignore a ratio far outside real bodies (below 0.4 or
  above 2.5).
- Raised arms lift the shoulders. Take a new size only once it has stayed changed for a few readings, which also catches a
  player who changes avatar.
- Scale an object that holds nothing but cloth, never a frame other frames hang from, or the sizes multiply down the arm.

**From the player, for weight and thick clothes.** A looser and a tighter button step through a few sizes, each a set of
shape key weights. These four, which a new wardrobe starts with, covered test bodies in Blender from slim to full over a
hoodie for one set of garments; measure your own. In percent:

| Size | Chest | Belly | Hips | Arms | Legs |
| --- | --- | --- | --- | --- | --- |
| Slim | 10 | 0 | 0 | 0 | 30 |
| Regular (start) | 25 | 30 | 12 | 0 | 30 |
| Full | 50 | 60 | 30 | 5 | 45 |
| Over thick clothes | 100 | 80 | 75 | 50 | 50 |

- Everyone sees the size a player chose, and it is kept for their next visit.
- A top and the trousers under it take the same step. With less room in the top, the trousers come through it.
- `resize` answers when the last step is reached; suggest the loose coat there.

**Hats.** Hair and headphones need room, so give hats sizes of their own, such as 1, 1.12 and 1.25. Scale about the hat's
own band, the `Hat band` variable, not the head bone, or a larger hat rises off the head.

## The wearer's own copy

The wearer doesn't see the joints others see, so their copy needs its own rules, or the mirror shows a fit nobody else gets. The
kit's graphs hold all three:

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
