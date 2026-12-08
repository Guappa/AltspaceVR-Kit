---
name: share-state-and-sessions
description: "Use when a world shares more than a simple game: keys only the owner may write, server-run matches, private instances and room info, files a world saves, a clock every player agrees on, verifying who hosts, or keeping bots out."
metadata:
  sdk-checked: "4.0.38"
  sdk-checked-on: "2026-12-08"
---

# Share state and sessions

The SDK covers much of what a shared game needs; reach for these before building your own, and read each page first.

- **Protected keys:** space state the world's owner and moderators alone may write (scores, settings, bans). The kit's
  host election still guards keys any hosting player writes.
- **Matches:** a server-chosen host and roster for a round; a world that runs rounds can use them instead of electing
  its own host from space state.
- **Private instances and `GetRoomInfo`:** a separate room for a party, and which room this is, whether this player
  owns the world (`world.isOwner`) and how many it holds. The kit's `ownsWorld` reads `GetRoomInfo` first.
- **World files:** data a world saves beyond space state's lifetime (see Saving Data).
- **A shared clock:** the Sync Loop and the multiplayer overview's shared clock give every player the same time; prefer
  it to a clock each page builds from `Date.now()`.
- **Verifying a host or a role:** World Roles' signed tokens are the proof; `isOwner`, `isAdmin` and `isSpaceAdmin` come
  from each player's own app and are fit only for what a page shows.
- **Agents in the app:** an app started with `-mcp` plays as an agent; check the AI Agents page for how worlds and
  spaces treat one before testing with it.

## SDK docs

The SDK's own pages are the source of truth for component fields, limits and APIs; read the page before relying on an API fact here.

- [javascript-api/scene-api.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/scene-api.md)
- [javascript-api/matches.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/matches.md)
- [javascript-api/private-instances.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/private-instances.md)
- [javascript-api/saving-data.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/saving-data.md)
- [javascript-api/world-roles.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/world-roles.md)
- [multiplayer/overview.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/multiplayer/overview.md)
- [reference/ai-agents-mcp.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/reference/ai-agents-mcp.md)
