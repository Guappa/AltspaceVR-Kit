---
name: build-a-large-world
description: "Use when a world is bigger than a few hundred metres (a map several kilometres across), loads and unloads rooms on demand, or replaces an area without reloading the world. Also when an asset snippet (bs-snippet) says loaded but the landing isn't solid, or a host must support HTTP range requests (206) for a .bee file. Covers ready-made features (a video player, a leaderboard, a jukebox) added without writing script."
metadata:
  category: "world"
  sdk-checked: "4.0.50"
  sdk-checked-on: "2026-12-29"
---

# Build a large world

- **Large worlds:** read the Large Worlds page before laying out a map over a few hundred metres: it covers how far
  the camera draws, hearing far away, the return point, the safety net and what may not be statically batched when the
  origin moves.
- **Areas far apart** needn't all run at once: switch off the ones the player isn't in
  ([switched-areas.md](../make-scene-transitions/switched-areas.md)).
- **Areas brought in on demand**: a page can add a separate room as an asset snippet, check its floor before anyone
  crosses, and take it out again with the kit's `onDemandAreas`; where to host the file and how heavy an area may be are
  there too ([rooms-on-demand.md](rooms-on-demand.md)).
- **Snippets** are ready-made features hosted on altvr.app (a video player, a leaderboard, a jukebox) added in Unity
  with no JavaScript; check for one before building the same feature. For the community Fire-V-Player (shared YouTube
  playlists and karaoke), see [add-fire-v-player](../add-fire-v-player/SKILL.md). To build a snippet of your own for
  other creators to place, see [build-a-snippet](../build-a-snippet/SKILL.md).
- A large outdoor map still follows [build-a-landscape](../build-a-landscape/SKILL.md) and
  [keep-players-in-bounds](../keep-players-in-bounds/SKILL.md).

## SDK docs

The SDK's own pages are the source of truth for component fields, limits and APIs; read the page before relying on an API fact here.

- [building-in-unity/large-worlds.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/large-worlds.md)
- [building-in-unity/snippets.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/snippets.md)
- [building-in-unity/encrypted-bundles.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/encrypted-bundles.md)
- [building-in-unity/layers.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/layers.md)
- [reference/performance.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/reference/performance.md)
- [javascript-api/scene-settings.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/scene-settings.md)
- [javascript-api/scene-events.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/scene-events.md)
