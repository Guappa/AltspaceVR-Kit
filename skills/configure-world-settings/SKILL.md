---
name: configure-world-settings
description: "Use when a world needs settings that live on altvr.app rather than in Unity or the page: zones, player physics (how high players jump, how fast they walk, gravity), player size (make players tiny or giant), ice players slide on, whether scripts may move players, and anti-cheat for signed changes (stop players cheating by changing values)."
metadata:
  category: "world"
  sdk-checked: "4.0.50"
  sdk-checked-on: "2026-12-25"
---

# Configure world settings

Many world settings live on altvr.app (Edit world), not in the scene or the page, and injected code can't change
them. Read Settings before building something a setting already does.

- **Zones:** a BS Settings Zone in the scene gives part of the world its own physics (no gravity, fast pads, where
  the grapple works) with no script; the app reads zones from the published world.
- **Player physics** sets gravity, speed and jumping for the whole world.
- **Gravity from the page** (`scene.Gravity`) is space-wide: every body on that player's machine falls that way, not
  only the player, and the app puts it back to normal when the player leaves
  ([scene settings](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/scene-settings.md), Scene
  Physics Methods). It works only while Scripts may change physics is Any
  script; otherwise the app puts gravity back
  ([Migrating](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/settings/migrating.md)). A page that wants it sets it at every load, as nothing keeps it between visits. Gravity for one
  area is a Settings Zone, or Player Physics below, never `scene.Gravity`.
- **Player size:** a world makes players small or large with the SDK's own setting, never by scaling the scene around
  them. For everyone, set `playerScale` on the scene's Scene Settings object; for one player (a shrinking potion, a
  giant's turn), run the **Set Player Scale** or **Set Player Height** node in a graph, or `SetPlayerScale` or
  `SetPlayerHeight` on that player's own page, since each changes only the player it runs for. The app shows the new
  size to everyone, so share only what decides it (who drank the potion). The size resets when a page loads, so a
  player who should stay small is sized again then. Reach, steps, jumps and speed change with it, so walk every doorway,
  stair and button at each size the world uses; what a player holds or wears keeps its own size
  ([player size](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/scene-settings.md#player-size)).
- **Surfaces players cross (ice, mud):** the SDK has no friction setting, so a surface changes how hard players push off
  and how fast they walk (walking acceleration and speed, the SDK raising acceleration to its floor:
  [Every Setting](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/settings/all-settings.md)). A surface that
  needs only fixed regional physics uses a Settings Zone. Surface contact, including a pond that freezes at night,
  uses a graph's underfoot test to run **Set Player Physics** on contact and
  **Clear Player Physics** on leaving, which puts the world's own values back. A trigger can narrow the search,
  but never decides contact: its volume reaches onto banks where the player stands on ordinary ground
  ([Player Physics, Visual Scripting](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/settings/player-physics.md#visual-scripting)). The page decides when the
  surface is on (the season, a game rule) and tells the graph. Keep the underfoot test, grip value and glide-sound
  unit shared by players and vehicles. In Play mode, apply the state or season that enables the surface before
  testing the graph. It needs Scripts may change physics set to Any script.
- Ice that glides: lower acceleration alone makes ice slow to start, not slippery to stop. The glide runs in a graph
  on each player's own machine, proven in the app: every physics step it measures the local player and, once they let
  go of the stick on the ice, pushes a velocity change with **Add Force To Player**
  ([Visual Scripting](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/visual-scripting/overview.md)) along the way they moved, easing out to nothing over about
  1.5 s, and ends at once when they steer, jump, sit or leave the ice. A page measuring the pose stream and pushing over
  the bridge acts frames late, so its push reads as the player pushing off again. The page only tells the graph when a
  glide is allowed (the ice is on, the player isn't seated). It needs Scripts may change physics set to Any script
  ([World Settings](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/settings/overview.md#scripts-may-change-physics)). Keep the glide short: being moved without
  steering is a comfort cost ([design-for-comfort-and-access](../design-for-comfort-and-access/SKILL.md)).
- When glide speed comes from head motion, ignore a frame whose displacement exceeds a teleport-distance threshold:
  a teleport otherwise reads as huge speed. Reset the sampled position and restart the glide from rest.
- **Scripts may move players** must be on for any page that calls `TeleportTo` (a lift's carry included); the
  anti-cheat page recommends turning it off when nothing needs it.
- **Settings from the page:** change one with `SetSomeSettings`, which leaves the rest alone, rather than a second
  `SetSettings`, which sends every setting again at its default
  ([scene settings](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/scene-settings.md), One
  Setting, the Spawn Point, the Sky). Developer tools for everyone is an altvr.app setting only; the page's field of
  that name does nothing. Once a world's settings are saved on altvr.app, its custom avatar switches decide over the
  page's, locks included, with one exception
  ([scene settings](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/scene-settings.md), How
  settings are applied), so set them in one place.
- **Developer tools for everyone** stay off in a published world: anyone could run their own code in its page. The
  owner and moderators can open them anyway, so test with those accounts
  ([Every Setting](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/settings/all-settings.md)).
- **Signed changes:** with Scripts may change physics set to signed, only zones and your own server can change a
  player's physics, the server by a change it signs and the page carries
  ([settings](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/settings/overview.md)).
- Migrating: the Migrating page maps the old page-side settings calls to where each now lives.

## SDK docs

The SDK's own pages are the source of truth for component fields, limits and APIs; read the page before relying on an API fact here.

- [settings/overview.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/settings/overview.md)
- [settings/all-settings.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/settings/all-settings.md)
- [settings/zones.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/settings/zones.md)
- [settings/player-physics.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/settings/player-physics.md)
- [settings/anti-cheat.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/settings/anti-cheat.md)
- [settings/signed-changes.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/settings/signed-changes.md)
- [settings/migrating.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/settings/migrating.md)
- [javascript-api/scene-settings.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/scene-settings.md)
