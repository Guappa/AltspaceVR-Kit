---
name: share-state-and-sessions
description: "Use when a world shares more than a simple game: keys only the owner may write, server-run matches, private instances and room info, files a world saves, leaderboards and saves players can't fake (a score server of the world's own), a clock every player agrees on, verifying who hosts, keeping bots out, or limiting how fast each player's requests are served."
metadata:
  category: "page"
  sdk-checked: "4.0.44"
  sdk-checked-on: "2026-12-10"
---

# Share state and sessions

The SDK covers much of what a shared game needs; reach for these before building your own, and read each page first.

- **Protected keys:** space state the world's owner and moderators alone may write (scores, settings, bans). The kit's
  host election still guards keys any hosting player writes.
- **Matches:** a server-chosen host and roster for a round; a world that runs rounds can use them instead of electing
  its own host from space state.
- **Private instances and `GetRoomInfo`:** a separate room for a party, and which room this is, whether this player
  owns the world (`world.isOwner`) and how many it holds. The kit's `ownsWorld` reads `GetRoomInfo` first.
- **World files:** data a world saves beyond space state's lifetime; what they hold and what they can't is under World
  files, below.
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

## World files

`BS.PersistFileBridge` keeps named text files with the published world, through uploads, until the owner replaces or
removes them ([Saving Data](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/saving-data.md),
World files). They suit what the owner sets up and everyone then sees: a furniture layout, the world's settings, a
board the owner curates. They don't hold players' own progress:

- Only the owner and SideQuest staff can write one, signed in; every other player's save is refused whatever the page
  does. Ask `info(scene)` before offering a save button, and say `reason` when it is false.
- Everyone can read every file at the world's address, so nothing secret goes in one.
- A page that writes a file for the room (a board merged from what players' pages report) writes what any modified page
  told it; a score that matters goes through the world's own server (below).
- Files exist only in the published world: SDK Play mode refuses every call, so a page falls back to its defaults there.
- Each save is an upload that replaces the whole file, so save on a change, debounced, never per frame; a failed save
  leaves the last one in place. A large file loads faster fetched from its address than through `get`.
- Names are short words of letters, digits, `_` and `-`; the SDK's page lists the names its own tools keep, which a world
  never uses.

A player's progress between visits is the world's own server (Scores and saves, below) or, for a convenience that may
be lost, device storage.

## A host on a server

A page-hosted game ([write-the-page-script](../write-the-page-script/SKILL.md)) can't hold against a cheater who is the
host. A world where that matters (competitive scores, rewards other players see) can host on a server instead: an
altspace.js bot (altvr.app/bots; Node 22 with the WebRTC add-on, so a VM or server, not Workers) signs in as a
moderator, joins each live room, runs the game headless as the permanent host and writes protected keys no player can,
with pages as viewers that fall back to hosting among themselves when it's down. Costs: a server, one bot per room
instance, a visible extra member, and a headless host runtime in the kit. Start with a spike: a bot joins a test world,
reads the state, writes a protected key and sends a one-shot.

## Scores and saves players can't fake

A board or a save the page writes itself (space state, a world file) holds whatever a modified page sends. Where a
score or progress matters to other players, the page proves who its player is and a server of the world's own works
the results out:

- The page uses the kit's `scoreServer` (`altspacevr-kit/features`): each request fetches a nonce from the server,
  asks the app for a role token carrying it and sends the token; `submitRun` with a run id made once per run
  (`newRunId`, or `startRun` for a replayed game, which also hands the page the server's seed to play),
  `readBoard` with the player's own place, `loadSave` and a debounced `save` that tells the player when a save didn't
  keep and sends it again only when the fault may pass (the server unreachable, busy or failing). In SDK Play mode it logs once that there is no token and the game plays on
  ([World Roles](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/world-roles.md) says why).
- The server is the kit's `template/score-server/`, copied from the kit's repository at the pinned tag into the world's
  repo. The world lists its games in `src/games.ts`: bounds per game (most per run, runs a minute, gain a day) and, for
  a deterministic game, a `replay(seed, inputs)` run against the seed the server issued, whose score wins over the
  page's. Its README has the endpoints and the deploy steps.
- Any of three hosts runs it, with the same endpoints and checks: Cloudflare (a Worker with one Durable Object per
  world), Bonto (the Node host as an app; a sleeping app wakes on its next request) or a VPS or machine of the
  creator's own (the README's "Run it on any host").
- A run's inputs prove the score they make, not that a person played them, so a replayed game keeps its bounds too.
- Board names are whatever players call themselves: the server strips control and bidi characters, and the page shows
  them as plain text, never as HTML or rich text.

Security on every host, the Worker included:

- HTTPS only, and CORS locked to the world's own address.
- Verify the role token on the server, as
  [World Roles](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/world-roles.md) says, and take
  the player only from it; a role or a player the page names proves nothing.
- Limit how fast each player and each address is served: the template limits runs per player, and requests per
  address on both hosts (a Workers rate-limiting binding, or a token bucket on Node).
- Secrets (the template's `NONCE_SECRET`, signing keys, API keys) live in the host's environment, never in the page or
  the repo.
- Validate and size-cap every input, and count each run id once, so a retry never counts twice.
- Log no tokens or personal data, and back up the board and save data regularly (the Durable Object's storage, or the
  Node host's `DATA_DIR`).

## SDK docs

The SDK's own pages are the source of truth for component fields, limits and APIs; read the page before relying on an API fact here.

- [javascript-api/scene-api.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/scene-api.md)
- [javascript-api/matches.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/matches.md)
- [javascript-api/private-instances.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/private-instances.md)
- [javascript-api/saving-data.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/saving-data.md)
- [javascript-api/world-roles.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/world-roles.md)
- [multiplayer/overview.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/multiplayer/overview.md)
- [reference/ai-agents-mcp.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/reference/ai-agents-mcp.md)
