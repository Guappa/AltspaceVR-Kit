---
name: design-for-comfort-and-access
description: "Use when designing how a world feels and who can use it: comfort and motion sickness (players feel sick, slopes, stair layout, walls, ceilings, rides; stair colliders are in generate-geometry), accessibility (make it work for seated and one-handed players, colour-blind players, text contrast, captions and subtitles, hit targets), spawn and arrival, wayfinding from the arrival point, and safety and moderation by design. Holds the comfort settings each player chooses (snap turning, steady flashing) and the comfort pass a test run checks against."
metadata:
  category: "world"
  sdk-checked: "4.0.46"
  sdk-checked-on: "2026-12-14"
---

# Design for comfort and access

A world is comfortable when moving through it never fights the inner ear, and open to everyone when every action works
for a player who sits, uses one hand, sees colours differently or can't hear a cue. Most of it is decided by layout,
before any script. Where a mechanism lives in another skill, this one links it.

## Comfort

- A stair's collider is one slope players walk ([generate-geometry](../generate-geometry/SKILL.md)). We recommend ramps over
  long flights of stairs, no steeper than 1:12 where players walk them often (the US
  accessibility standard's ramp slope, [ADA standards](https://www.access-board.gov/ada/)), because Meta advises gentle
  slopes and few steps wherever players move
  ([virtual environments](https://developers.meta.com/horizon/design/locomotion-virtual-environments/)); alternative:
  short flights where the architecture needs them, walked on a slope collider
  ([generate-geometry](../generate-geometry/SKILL.md)).
- Ground that players move along (paths, corridors, ramps, lift shafts) wears low-contrast, low-detail textures: fine
  high-contrast patterns streaming past add the optic flow that unsettles, and Meta advises less texture detail exactly
  there ([virtual environments](https://developers.meta.com/horizon/design/locomotion-virtual-environments/)). Keep
  detail for where players stop and look.
- Keep walls back from where players move: rooms and halls over narrow corridors, and corridors wide enough that a wall
  never fills one side of the view while walking
  ([virtual environments](https://developers.meta.com/horizon/design/locomotion-virtual-environments/)).
- Ceilings leave room for tall players: a ceiling or beam a tall player's head reaches pushes through their view.
  Heights to assert: [place-furniture-and-props](../place-furniture-and-props/SKILL.md).
- Light that flashes: [light-a-world](../light-a-world/SKILL.md), Lights. Rides:
  [make-doors-and-lifts](../make-doors-and-lifts/SKILL.md). Jumps and loading:
  [make-scene-transitions](../make-scene-transitions/SKILL.md).
- Each player's own comfort choices (snap or smooth turning where the world turns them, flashing held steady, camera
  shake and sway left out) are kept on their device with the kit's `comfortSettings` and offered on a panel near the
  spawn; everything the world itself turns, flashes or shakes reads them. They change only what the world does, never
  the app's own turning. A calmer default the world sets later reaches every player who never chose that field
  ([write-the-page-script](../write-the-page-script/SKILL.md), saved settings).
- Leave the world's teleport speed to each player: a speed set on altvr.app glides everyone, those who chose an
  instant teleport for comfort included
  ([Every Setting](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/settings/all-settings.md)). A game that
  must stop teleport hops (a chase, a race) uses the time between teleports instead, which moves nobody.
- Keep a comfort test scene beside the world: one of each way of moving it uses (a slope, a stair, a ramp, a doorway, a
  tunnel, a low ceiling, a ledge, a ride), as Meta suggests for testing locomotion
  ([virtual environments](https://developers.meta.com/horizon/design/locomotion-virtual-environments/)). Walk it in a
  headset when the world adds a new kind.

## Access

- Everything works seated: controls between about 0.38 and 1.22 m above the floor (the standard's forward reach,
  [ADA standards](https://www.access-board.gov/ada/)), nothing needing a crouch or a reach to the floor, and every view
  that matters checked from a seated eye height as well as standing
  ([accessibility](https://developers.meta.com/horizon/design/accessibility/)).
- Everything works one hand at a time, either hand: no action needs both hands at once, and nothing is reachable from
  one side only ([accessibility](https://developers.meta.com/horizon/design/accessibility/)).
- Hit targets are generous: Meta asks for about 3 degrees of view as the least
  ([accessibility](https://developers.meta.com/horizon/design/accessibility/)), so a button read from further away grows
  with the distance ([write-the-page-script](../write-the-page-script/SKILL.md)).
- Colour never carries meaning alone: a team, a state or a warning also has a shape, an icon, a pattern or a word, so a
  colour-blind player reads it the same ([accessibility](https://developers.meta.com/horizon/design/accessibility/)).
- Text keeps a contrast of 4.5:1 against what is behind it, 3:1 for large text and controls
  ([accessibility](https://developers.meta.com/horizon/design/accessibility/)); a painted sign is checked in its lit
  scene, not in the image editor.
- Audio that matters (a spoken clue, an announcement, a character's line) has a caption: words on a panel near the
  speaker or on the page, shown while it plays. Every sound cue has a visual one beside it (a light with the alarm, a
  marker toward a sound behind the player) ([accessibility](https://developers.meta.com/horizon/design/accessibility/)).

## Arrival

- Keep the whole arrival area over solid ground, including any Spawn radius. Run the
  [spawn-floor check](../publish-a-world/SKILL.md) and test randomized arrivals in the app before upload.
- Arrivals spread out: give the Spawn a radius, or place several, so players joining together don't land in one another
  ([player setup](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/player-setup.md); VRChat's spawn
  radius does the same, [first world](https://creators.vrchat.com/worlds/creating-your-first-world/)).
- The spawn faces the world's highlight: its rotation points the first view at the best sight or the first landmark
  ([player setup](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/player-setup.md)), and the way on
  is in view from there ([build-a-low-poly-landscape](../build-a-low-poly-landscape/SKILL.md), Wayfinding; indoors, the
  room signs in [generate-geometry](../generate-geometry/SKILL.md)).
- Nothing interactive at the spawn: grabbables, spawners, game zones, scares and anything thrown or fired stay a few
  metres off and never aim at it, so a newcomer arrives into calm and nobody can bury the arrival point in props.
- Teach by placement: the first thing to try stands in view of the spawn, works with one obvious action and shows its
  result at once; rules and hints are painted signs beside what they explain, shown the moment the world loads
  ([write-the-page-script](../write-the-page-script/SKILL.md)).

## Safe by design

A world can't moderate a room by itself, so it leaves players little to abuse:

- No free text that one player writes for others to read: names come from the app's own display names, and anything
  players label or post is picked from a fixed list.
- Props can't trap or push players: nothing a player can move blocks the spawn, a doorway or a way out when piled there,
  and nothing moving shoves a player along (a sweeping arm, a gate that closes on whoever stands in it). Check it once
  by piling every movable prop at the spawn and in each doorway.
- The world moves a player only at their own action: a seat they choose, a lift they step into, a portal they walk
  through. No page code teleports or launches a player because of what someone else did, even where the world lets
  scripts move players
  ([scene settings](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/scene-settings.md)).
- Every shared prop and game has an owner's reset that puts it back as it started
  ([write-the-page-script](../write-the-page-script/SKILL.md), the owner's control).

## The comfort pass

A test run ([test-in-the-app](../test-in-the-app/SKILL.md)) passes comfort and access when each of these holds in a
headset, on a Quest 2; each failure names the spot and a fix to try:

1. No stale frames in the busiest moments ([measure-performance](../measure-performance/SKILL.md)).
2. Every flicker and strobe keeps to the flash limit in [light-a-world](../light-a-world/SKILL.md), Lights.
3. Every ride keeps a constant speed inside a frame, and every jump fades to black with sound and tracking kept.
4. Every path is walked: no long stairs where a ramp fits, no wall crowding a long walk, no ceiling a tall player hits.
5. From a seat and with one hand, every interaction is reachable and works.
6. Three players joining together land apart, facing the highlight, with nothing interactive at the spawn.
7. Every text reads from the farthest spot it is used, and no meaning rests on colour or sound alone.

## SDK docs

The SDK's own pages are the source of truth for component fields, limits and APIs; read the page before relying on an API fact here.

- [components/player-setup.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/player-setup.md)
- [building-in-unity/easy-prefabs.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/easy-prefabs.md)
- [javascript-api/scene-settings.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/scene-settings.md)
- [settings/all-settings.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/settings/all-settings.md)
