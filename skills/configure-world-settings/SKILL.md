---
name: configure-world-settings
description: "Use when a world needs settings that live on altvr.app rather than in Unity or the page: zones, player physics, whether scripts may move players, and anti-cheat for signed changes."
metadata:
  category: "world"
  sdk-checked: "4.0.44"
  sdk-checked-on: "2026-12-09"
---

# Configure world settings

Many world settings live on altvr.app (Edit world), not in the scene or the page, and injected code can't change
them. Read Settings before building something a setting already does.

- **Zones:** a BS Settings Zone in the scene gives part of the world its own physics (no gravity, fast pads, where
  the grapple works) with no script; the app reads zones from the published world.
- **Player physics** sets gravity, speed and jumping for the whole world.
- **Scripts may move players** must be on for any page that calls `TeleportTo` (a lift's carry included); the
  anti-cheat page recommends turning it off when nothing needs it.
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
