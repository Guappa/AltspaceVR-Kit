---
name: share-state-and-sessions
description: "Use when a world shares more than a simple game: cancellable multiplayer session readiness and stale session records; keys only the owner may write; owner-only admin panels (an admin panel that shows to everyone), room-admin tools and players the owner grants; server-run matches, private instances, world state, XP rewards, saved progress kept through a balance change, a save refused before the first award, a device backup of saves, world files, leaderboards whose views show the same numbers, saves players can't cheat or fake, play credits or coins staked and won, server-dealt secrets, VIP areas, supporters-only content and paying members; a clock every player agrees on, a shared game without a host (players clean, dig or build something together), who runs the game, takes over when the host leaves, a player press the host decides on, keeping bots out and limiting each player request rate; seeing where players give up or get bored."
metadata:
  category: "page"
  sdk-checked: "4.0.50"
  sdk-checked-on: "2026-12-25"
---

# Share state and sessions

## Files beside this one

Before you plan or build, open each file whose line matches the task.

- [owner-tools.md](owner-tools.md): open it when a panel, button or area is for the owner, the room's admins or players the owner picks.
- [xp-rewards.md](xp-rewards.md): open it when the world pays XP.
- [scores-and-saves.md](scores-and-saves.md): open it when the world has a leaderboard, saves progress between visits, checks a save, backs saves up, or grows progress while a player is away.
- [play-credits.md](play-credits.md): open it when players stake or win credits or coins.
- [dealt-secrets.md](dealt-secrets.md): open it when a hidden hand or role must stay hidden from everyone but its holder.
- [access-lists.md](access-lists.md): open it when an area or perk is for some players only: VIPs, supporters, paying members, a group.
- [shared-progress.md](shared-progress.md): a job players do together with nobody hosting (cleaning, digging, building).
- [stop-counts.md](stop-counts.md): where players give up or get bored.

The SDK covers much of what a shared game needs; reach for these before building your own, and read each page first.
Graphs and components carry what moves, times or shows in the scene; the page carries the game's rules, who may do
what and the server's data, and writes the state a graph then plays (the kit's rules, Graphs for the scene, the page
for content).

- **Protected keys:** space state the world's owner and moderators alone may write (scores, settings, bans). The kit's
  `guardOwned` keeps the keys a hosting player writes.
- **Matches:** a server-chosen host and roster for a round. A world set up to be played in matches runs its rounds on
  that host and needs no vote of its own.
- **One value the host decides:** a lift's floor, a vote's tally, a stage's booking. `wireHostedRecord`
  (`altspacevr-kit/net`) keeps it: players `ask`, the host's `serve` answers with the next value or the same one to turn
  the press down, `step` changes it with time, and a new host carries it on. Times in it are on the room's clock, its
  `now()`. Rounds ([run-game-rounds](../run-game-rounds/SKILL.md)) and what players
  carry ([make-an-inventory](../make-an-inventory/SKILL.md), which can also keep items on a server) build on it. *Needs an app test.*
- What only one player's page notices (a hold that filled, something that reached its target) goes to the host through
  `wireHostNotices` (`altspacevr-kit/net`), which sends it again until the host answers and counts it once.
- **Private instances and `GetRoomInfo`:** a separate room for a party, and which room this is, whether this player
  owns the world (`world.isOwner`) and how many it holds. The kit's `ownsWorld` reads `GetRoomInfo` first; who sees
  an admin panel in which room is in [owner-tools.md](owner-tools.md).
- **World state:** values every instance of the world agrees on, the public one and its overflows (an event's title,
  whether the stage is open), where space state is one room's. A game's own state stays in space state; world state is
  app only, so a page reads `worldStateJson` or the `world-state` event while it is unavailable rather than retrying,
  and prefixes its keys with the world's own name
  ([World State](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/user-multiplayer.md)).
- **XP rewards:** event keys the page grants, with what each pays set on altvr.app; [xp-rewards.md](xp-rewards.md).
- **Where players give up:** optional, anonymous totals of how far visits get, to rebalance by: [stop-counts.md](stop-counts.md).
- **World files:** data a world saves beyond space state's lifetime; what they hold and what they can't is under World
  files, below.
- **A shared clock:** the Sync Loop and the multiplayer overview's shared clock give scene components and graphs the
  same time; a page has none, so it times events by send stamps
  ([write-the-page-script](../write-the-page-script/shared-time.md), Shared time).
- **Verifying a host or a role:** World Roles' signed tokens are the proof; `isOwner`, `isAdmin` and `isSpaceAdmin` come
  from each player's own app and are fit only for what a page shows.
- **Rate limits:** the host serves each player only so many requests a second (a small budget per player that refills
  over time) and drops the rest, since anyone can send one-shots at any rate from the console
  ([Roblox's security tactics](https://create.roblox.com/docs/scripting/security/security-tactics) make the same point
  for remote calls). The page also debounces its own buttons, which spares honest players a double press but protects
  nothing; the host's limit is what holds.
- **Agents in the app:** an app started with `-mcp` plays as an agent; check the AI Agents page for how worlds and
  spaces treat one before testing with it.

## Who runs a game

Take the first that fits. Each step down adds a page that can stall, leave or start too early, and work to survive it.

1. **Nobody.** Shape the shared values so it doesn't matter who writes them or in what order, and every page works the
   game out from them: a door is one value anyone sets, a vote is a key per player, and work done together only ever adds
   up. The kit's `wireSharedProgress` does the last, late joiners and new rounds included ([shared-progress.md](shared-progress.md)).
2. **The player using the thing.** One player's game at a machine, a prop in a hand or a board someone draws on runs on
   that player's own page, which alone writes its state while the others show it. A synced object already works so
   ([who owns it](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/multiplayer/overview.md#who-owns-it)); for
   anything else a key names the player as `{ uid, session }`, and the thing is free again once `sessionPresent` (below)
   says they left. When two take it at once the last write stands, and the other page sees the key and stops.
3. **A host**, only where one page must decide for all: roles or cards dealt once, enemies that move by themselves, one
   winner out of two presses, a shop where players spend from one purse. Pick it in this order:
   - the match's own host in a world set up for Matches (`wireMatchHost`);
   - the owner of a hidden synced object (`wireObjectHost`), which the app passes on when they leave;
   - the kit's vote (`wireRoom`), where a newer build must take the game over from an older one, or a game left behind must
     be reset for you. A world that already runs on it can stay on it.

The kit's features that take a `HostedRoom` (stations, mounts, switched looks, area travel, sound groups) need a host
whatever the world's own game does. `wireTables` picks a host for each table by itself.

## World files

`BS.PersistFileBridge` keeps named text files with the published world, through uploads, until the owner replaces or
removes them ([Saving Data](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/saving-data.md),
World files). They suit what the owner sets up and everyone then sees: a furniture layout, the world's settings, a
board the owner curates. They don't hold players' own progress:

- Only the owner and SideQuest staff can write one, signed in; every other player's save is refused whatever the page
  does. Ask `info(scene)` before offering a save button, and say `reason` when it is false.
- Everyone can read every file at the world's address, so nothing secret goes in one.
- A page that writes a file for the room (a board merged from what players' pages report) writes what any modified page
  told it; a score that matters goes through the world's own server ([scores-and-saves.md](scores-and-saves.md)).
- Files exist only in the published world: SDK Play mode refuses every call, so a page falls back to its defaults there.
- Each save is an upload that replaces the whole file, so save on a change, debounced, never per frame; a failed save
  leaves the last one in place. A large file loads faster fetched from its address than through `get`.
- Names are short words of letters, digits, `_` and `-`; the SDK's page lists the names its own tools keep, which a world
  never uses.

A player's progress between visits is the world's own server ([scores-and-saves.md](scores-and-saves.md)) or, for a convenience that may
be lost, device storage.

## A host on a server

A page-hosted game ([write-the-page-script](../write-the-page-script/SKILL.md)) can't hold against a cheater who is the
host. A world where that matters (competitive scores, rewards other players see) can host on a server instead: an
altspace.js bot (altvr.app/bots; Node 22 with the WebRTC add-on, so a VM or server, not Workers) signs in as a
moderator, joins each live room, runs the game headless as the permanent host and writes protected keys no player can,
with pages as viewers that fall back to hosting among themselves when it's down. Costs: a server, one bot per room
instance, a visible extra member, and a headless host the world writes itself, as the kit has none and this is untried. Start with a spike: a bot joins a test world,
reads the state, writes a protected key and sends a one-shot.

## Multiplayer session readiness

Use `waitForLocalSession(scene, { purpose, signal, timeoutMs, recheckMs })` (sdk) before wiring anything that must
belong to this visit. It waits for both uid and a real session id, listening for joins and rechecking because identity
may fill in without another event. AbortSignal or user-leaving cancels it; all listeners and timers are removed on
success, timeout or cancellation. The error names the purpose and how to recover, without dumping the room's identities.
The SDK offers identity fields, not this cancellable readiness promise
([UserData](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/user-multiplayer.md#userdata)).

Keep `{ uid, session: user.id }` in a visit-bound record. `sessionPresent(scene, record)` requires both fields to
match a currently joined user, so a reconnect with the same uid and a new session does not revive an old assignment.
A placeholder is never present. This checks presence only, not permission or message authenticity; keep the host's
sender verification and ownership checks. Existing `localPlayer` callers that need only a uid keep their current behavior.

## SDK docs

The SDK's own pages are the source of truth for component fields, limits and APIs; read the page before relying on an API fact here.

- [javascript-api/scene-api.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/scene-api.md)
- [javascript-api/matches.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/matches.md)
- [javascript-api/private-instances.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/private-instances.md)
- [javascript-api/saving-data.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/saving-data.md)
- [javascript-api/world-roles.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/world-roles.md)
- [multiplayer/overview.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/multiplayer/overview.md)
- [javascript-api/user-multiplayer.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/user-multiplayer.md)
- [javascript-api/xp.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/xp.md)
- [reference/ai-agents-mcp.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/reference/ai-agents-mcp.md)
