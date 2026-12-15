---
name: configure-world-settings
description: "Use when a world needs settings that live on altvr.app rather than in Unity or the page: zones, player physics (how high players jump, how fast they walk, gravity), ice players slide on, whether scripts may move players, and anti-cheat for signed changes (stop players cheating by changing values)."
metadata:
  category: "world"
  sdk-checked: "4.0.46"
  sdk-checked-on: "2026-12-14"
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
  Physics Methods). A page that wants it sets it at every load, as nothing keeps it between visits. Gravity for one
  area is a Settings Zone, or Player Physics below, never `scene.Gravity`.
- **Surfaces players cross (ice, mud):** the SDK has no friction setting, so a surface changes how hard players push off
  and how fast they walk (walking acceleration and speed, the SDK raising acceleration to its floor:
  [Every Setting](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/settings/all-settings.md)). A surface that
  stays put is a Settings Zone; a zone stays as it was published, so one that comes and goes in play (a pond that
  freezes at night) is the kit's `surfaceArea(zone, changes)` (`altspacevr-kit/sdk`): BS Player Physics switched on
  while the local player stands in the zone and off as they leave, which puts the world's own values back
  ([Player Physics in Play](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/settings/player-physics.md)). It
  needs Scripts may change physics set to Any script, and logs why when the app refuses it.
- *Not yet confirmed in the app.* Ice that glides: lower acceleration alone makes ice slow to start, not slippery to
  stop. While the local player stands in an ice zone and lets go of the stick, the kit's `iceGlide(scene)`
  (`altspacevr-kit/features`) pushes them on along the way they last moved, `glide.start(direction, speed)`, with a
  velocity change each tenth of a second that eases out to nothing over about 1.5 s; `glide.stop()` on leaving the
  zone or steering again. The page works out the direction and speed (from the player's position a moment apart);
  only the local player is pushed. The world must set Scripts may change physics to Any script
  ([World Settings](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/settings/overview.md#scripts-may-change-physics)):
  otherwise the app ignores every push, and as `AddPlayerForce` settles once sent and the page can't read that setting,
  the glide can't tell (`AddPlayerForce`,
  [scene settings](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/scene-settings.md)). Tune
  `pushPerSecond` against the app's own braking in the app, and keep the glide short: being moved without steering is
  a comfort cost ([design-for-comfort-and-access](../design-for-comfort-and-access/SKILL.md)).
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
- **Signed changes:** with Scripts may change physics set to signed, only your own server can change a player's
  physics, by a change it signs and the page carries.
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
