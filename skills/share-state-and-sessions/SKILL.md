---
name: share-state-and-sessions
description: "Use when a world shares more than a simple game: keys only the owner may write, server-run matches, private instances and room info, files a world saves, a clock every player agrees on, verifying who hosts, keeping bots out, or limiting how fast each player's requests are served."
metadata:
  category: "page"
  sdk-checked: "4.0.44"
  sdk-checked-on: "2026-12-09"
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
- **A shared clock:** the Sync Loop and the multiplayer overview's shared clock give every player the same time; what
  runs on it is in [write-the-page-script](../write-the-page-script/SKILL.md), Shared time.
- **Verifying a host or a role:** World Roles' signed tokens are the proof; `isOwner`, `isAdmin` and `isSpaceAdmin` come
  from each player's own app and are fit only for what a page shows.
- **Rate limits:** the host serves each player only so many requests a second (a small budget per player that refills
  over time) and drops the rest, since anyone can send one-shots at any rate from the console
  ([Roblox's security tactics](https://create.roblox.com/docs/scripting/security/security-tactics) make the same point
  for remote calls). The page also debounces its own buttons, which spares honest players a double press but protects
  nothing; the host's limit is what holds.
- **Agents in the app:** an app started with `-mcp` plays as an agent; check the AI Agents page for how worlds and
  spaces treat one before testing with it.

## A host on a server

A page-hosted game ([write-the-page-script](../write-the-page-script/SKILL.md)) can't hold against a cheater who is the
host. A world where that matters (competitive scores, rewards other players see) can host on a server instead: an
altspace.js bot (altvr.app/bots; Node 22 with the WebRTC add-on, so a VM or server, not Workers) signs in as a
moderator, joins each live room, runs the game headless as the permanent host and writes protected keys no player can,
with pages as viewers that fall back to hosting among themselves when it's down. Costs: a server, one bot per room
instance, a visible extra member, and a headless host runtime in the kit. Start with a spike: a bot joins a test world,
reads the state, writes a protected key and sends a one-shot.

## SDK docs

The SDK's own pages are the source of truth for component fields, limits and APIs; read the page before relying on an API fact here.

- [javascript-api/scene-api.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/scene-api.md)
- [javascript-api/matches.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/matches.md)
- [javascript-api/private-instances.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/private-instances.md)
- [javascript-api/saving-data.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/saving-data.md)
- [javascript-api/world-roles.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/world-roles.md)
- [multiplayer/overview.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/multiplayer/overview.md)
- [reference/ai-agents-mcp.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/reference/ai-agents-mcp.md)
