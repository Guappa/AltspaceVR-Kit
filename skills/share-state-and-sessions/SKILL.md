---
name: share-state-and-sessions
description: "Use when a world shares more than a simple game: cancellable multiplayer session readiness and stale session records; keys only the owner may write; owner-only admin panels (an admin panel that shows to everyone), room-admin tools and players the owner grants; server-run matches, private instances, world state, XP rewards, saved progress kept through a balance change, a save refused before the first award, a device backup of saves, world files, leaderboards whose views show the same numbers, saves players can't cheat or fake, play credits or coins staked and won, server-dealt secrets, VIP areas, supporters-only content and paying members; a clock every player agrees on, a shared game without a host (players clean, dig or build something together), who runs the game, takes over when the host leaves, a player press the host decides on, keeping bots out and limiting each player request rate; seeing where players give up or get bored."
metadata:
  category: "page"
  sdk-checked: "4.0.50"
  sdk-checked-on: "2026-12-25"
---

# Share state and sessions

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
  an admin panel in which room is under Owner-only and room-admin tools, below.
- **World state:** values every instance of the world agrees on, the public one and its overflows (an event's title,
  whether the stage is open), where space state is one room's. A game's own state stays in space state; world state is
  app only, so a page reads `worldStateJson` or the `world-state` event while it is unavailable rather than retrying,
  and prefixes its keys with the world's own name
  ([World State](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/user-multiplayer.md)).
- **XP rewards:** event keys the page grants, with what each pays set on altvr.app; under XP rewards, below.
- **Where players give up:** optional, anonymous totals of how far visits get, to rebalance by: [stop-counts.md](stop-counts.md).
- **World files:** data a world saves beyond space state's lifetime; what they hold and what they can't is under World
  files, below.
- **A shared clock:** the Sync Loop and the multiplayer overview's shared clock give scene components and graphs the
  same time; a page has none, so it times events by send stamps
  ([write-the-page-script](../write-the-page-script/SKILL.md), Shared time).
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

## Owner-only and room-admin tools

A private instance's creator is that room's admin (`isAdmin`, `isSpaceAdmin`) but not the world's owner
([Private Instances](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/private-instances.md),
Which room am I in?). A panel shown on `isSpaceAdmin` therefore appears for any player who creates a private instance.
Decide per tool whose it is:

- **The world's owner** (`who: "owner"`, from `world.isOwner`): the world's settings, a reset of what every visitor
  shares, anything a party's creator must never reach. The owner sees it in every instance.
- **The room's admins** (`who: "roomAdmins"`, from `isAdmin`): running this room's round, a start or kick button,
  whatever a party's creator may do in their own room. The owner and moderators count everywhere, a creator only inside
  their instance.
- **Players the owner grants** (`who: "granted"`): a light desk, a DJ booth, a stage's controls the owner hands to
  helpers. The owner sees it too. `wireGrants(store, path, visibility)` passes the granted uids to
  `visibility.setGranted(uids)`, the list already there and every change, read from a protected key (above), so a
  player can't grant themselves; nobody but the owner sees it before that list arrives.
- **A server-checked role** ([World Roles](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/world-roles.md)):
  whatever must hold against a modified app (a save, a licence, credits). Showing the tool is still the page's job.

The page wires one list with `wireVisibility` (`altspacevr-kit/features`), each object with who sees it and where:

```ts
const visibility = await wireVisibility(scene, [
  { name: "ownerPanel", object: "Admin/OwnerPanel", who: "owner" },
  { name: "startRound", object: startRoundButton, who: "roomAdmins", where: "private" },
]);
```

A private instance's creator then sees the start button in their room and never the owner's panel; the owner sees
both in a private instance and the panel in the public one. Every object is hidden as soon as the page wires it and
stays hidden until the app names the room (and, for a granted rule, until the grants arrive), so nothing shows to the
wrong player in between; the list is read again on each join and reconnect.

- **Play mode:** there is no room there, so every rule stays hidden. Pass `{ playMode: "shown" }` to see them while
  testing in the editor; an app too old for room info answers like Play mode, so drop it before publishing.
- **Admin objects start active.** One saved inactive never reaches the page, by path or directly, so it can't be
  shown; expect a brief flash before it's hidden.
- **Showing is not permission.** A modified app can show itself any object. The host carries out an owner's request
  only when its one-shot's `fromAdmin` holds (it is the owner's alone), and the world's server only with a verified
  role token. A private instance's creator has no such proof, so a room-admin tool only does what the room would let
  any player there do.

## XP rewards

A world sends only an event key, and a rule on altvr.app decides what it pays
([XP](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/xp.md)). App only: SDK Play mode never
loads a status. The altvr.app admin page offers, per key, the XP, the period, the payouts and the title of the toast
players see when it pays, so the page shows no toast of its own for the payout.

**Wiring the keys in the world is only half of it.** A key pays nothing until an admin on the platform's side links XP
hooks to the world and writes a rule for that key; until then its status `state` is `"none"` and `canEarn(key)` stays
false. Send the platform team the world and its key list, and check every key reads other than `"none"` in the app
before relying on it.

- The page uses `wireXpRewards(scene, room, keys, { onWeeklyLimitReached })` (`altspacevr-kit/features`) with every key
  the world grants. It names them all to the app, keeps the newest status (a status event outranks the first reply),
  and gives `grant(key)`, `canEarn(key)`, `status()` and `onStatus`. A page that only watches sends nothing.
- XP goes to the player whose client sends the grant: a personal reward on the page of the player who did it, a shared
  moment on every page present. A reward for finishing a whole game pays only players present for a share of it:
  `roundsHeldHere()` counts the rounds this page saw finish in the current game.
- Players see each key as its own line on altvr.app, so we recommend a few clear goals (a round won, a game finished, a
  secret found) rather than many near-identical keys.
- The scene holds one Grant XP for every key: `Tools/AltspaceVR-Kit/Add the XP rewards holder`, or
  `AltspaceVRKit.XpRewardsHolder.Add()` through MCP, adds it with a BS Object Id. Its cooldown counts every key the
  component sends together, so a second key at the same moment would be dropped; the tool sets it to 0 and the page
  holds each key apart from its own last grant instead.
- Show a reward only while `canEarn` holds, and say so when the weekly limit is reached rather than paying nothing.
- Tell each player where they stand from their own status: each key's `state` and `resetsAt` say whether it pays now,
  is used up until a time (`"claimed"`), or pays only later (`"not_yet"`), and the weekly limit says when they have
  earned all they can this week:

  ```ts
  rewards.onStatus((status) => {
    if (status.xpLimitReached) return say(TEXT.xp.weekDone);
    const found = status.keys.found_secret;
    if (found?.state === "claimed") say(TEXT.xp.foundAlready(found.resetsAt));
  });
  ```

  The app's own toast suits these lines, and nudges as a player nears a reward: `scene.ShowToast(text, { timeout,
  delay, color })` shows on the calling player's page only
  ([Showing a Toast](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/scene-api.md#showing-a-toast)).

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
instance, a visible extra member, and a headless host the world writes itself, as the kit has none and this is untried. Start with a spike: a bot joins a test world,
reads the state, writes a protected key and sends a one-shot.

## Scores and saves players can't fake

A board or a save the page writes itself (space state, a world file) holds whatever a modified page sends. Where a
score or progress matters to other players, the page proves who its player is and a server of the world's own works
the results out:

- The page uses the kit's `scoreServer` (`altspacevr-kit/features`): each request fetches a nonce from the server,
  asks the app for a role token carrying it and sends the token; `submitRun` with a run id made once per run
  (`newRunId`, or `startRun` for a replayed game, which also hands the page the server's seed to play),
  `readBoard` with the player's own place, `loadSave` and a debounced `save` that tells the player when a save didn't
  keep and sends it again by itself, unless the server turned its data down. Saves close together
  go up as one within ten seconds, and leaving sends nothing, so call `flushSaves()` right after what a player must not
  lose (a purchase, a finished level), and otherwise save every few minutes: each save costs the host requests and
  writes, and a free plan's day runs out for everyone at once. In SDK Play mode it logs once that there is no token and
  the game plays on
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

Saves the server checks, when a world wants it: the page checks what it can, the server decides.

- A slot the world doesn't list keeps whatever the page sends, as before. To have the server judge a slot, list it in
  the server's `src/world/saves.ts` with a `check`, written by the world or combined from `saveRules.ts`:
  `onlyGrows` (a value that may never fall), `numberWithin`, `mostBytes`, and `boundedGain`
  (below). The server refuses an implausible save with the world's reason and keeps the one it had; the page tells the
  player and goes on from it.
- `src/world/` imports only itself and pure `altspacevr-kit/math` helpers (no BS); `npm run check:world` requires byte-identical page/server copies and matching kit release tags in their `package.json` files.
- `loadSave` answers `savedAt` (when the slot was last kept, null for a new player) and `now`, both from the server's
  clock, for any rule that needs to know how much time passed; never take that from the device, which a player can
  wind forward.
- A rule or balance change reaches players a page at a time: someone with the old page still open, or a device copy
  made under the old rules, sends saves the new check refuses, and they lose progress. For a transition period the
  slot's check accepts a save valid under either the current rules or the previous build's, and still refuses
  anything beyond both; keep the previous rules beside the new ones until the old pages are gone, with a test for each.
- Save and reopen the same test slot after a valid early route with its prerequisites met but no awards yet,
  then after a late milestone. Repeat across the version change. Check the actual route and inventory on
  reopen, not just the save response. Send an invalid update too and verify the original still opens unchanged.
- Load before saving. A load can fail while the space is still loading, and a page that plays on from a blank start
  would save it over the player's progress, so a slot whose load was asked for and hasn't answered takes no saves.
  Ask again after a few seconds, then less often, until it does, and only then let the player's progress count.
- Give `scoreServer` a `latestSave(slot)` that returns the current state, so a failed save goes again by itself with
  fresh data. Never resend an old copy: it arrives dated now, and a checked slot then refuses the saves after it.
- One account open on two devices (a headset left on, a second tab): the server keeps the newer save and refuses one
  from a page whose progress grew from an older save (`save-behind`). It works by itself for every slot the page loads
  before saving. The page then saves nothing more of that slot until `loadSave` answers, and tells the player to rejoin.
  To handle it in the world, pass `onSaveBehind(slot)`: say that newer progress exists, and load it when the player
  presses a button. Loading by itself on every refusal lets two devices in play keep undoing each other.
- A device copy backs the server up: the page keeps the save in device storage every few seconds, and on rejoin, if
  that copy is newer than the server's, sends it through the same server checks before it counts. It only helps on the
  same device. Compare the copy with the server's save after reading both with the current build's reader, never as
  stored text: a copy an earlier build wrote never matches a save that has gained fields since, and its unsent play is
  dropped without a word. Write it at every purchase too, and keep in it the save it grew from and any save still on
  its way: after a quick rejoin the server may hold either, and a copy that knows only the first is thrown away.

Choosing how a board ranks: pick what fits the world, there is no one shape.

| Option | How it works | Pick it when |
| --- | --- | --- |
| Runs the server replays | The page submits a run, the server replays it from its seed (`submitRun`, `readBoard`). | A game round is deterministic from a seed and inputs. |
| Scores from active play | A board's function reads only what the player did while present from their latest kept save. | Progress happens only while playing and the save carries it. |
| Scores from saves | A slot's `boards` in `src/world/saves.ts` score each player's latest kept save with the world's own function; no page-sent number reaches it. | There is no run to replay, and the save is the record. |
| Scores from saves, projected | As above, with `projected` adding the rate times time away, to the world's cap, when the list is rebuilt. | Progress keeps growing while a player is away and the board should show it. |

Save boards in any form: reading one (`readSaveBoard`) takes no token and costs no write. The server rebuilds the top
list from every save at most every five minutes and answers from memory between, with `refreshedAt`. A player's own
rank and score come back with each save (`onSaved`), so the page never reads the board for itself.
Each board says exactly what it counts (for example, the base rate without temporary boosts), the player's own stats
show that same number, and every view of a board (the top and the places around the player) comes from one snapshot,
with its time shown, so the views never disagree.

If progress grows while a player is away (optional):

- Nothing runs while the player is gone: no background worker ticks their progress. When they return, the page works
  out what they earned from `now - savedAt`, capped by the world, and saves straight away, so the same absence isn't
  paid twice.
- The slot's `boundedGain` check refuses a save that gains faster than the world's rate times the server time since the
  last save (capped). The server dates a save when it arrives, so a slow one leaves the next with more play than time;
  the rule carries unused time over, up to a minute, so honest saves fit and repeated ones gain nothing.
- A rule of the world's own that compares play with time needs the same care: keep unused time in the `spare` its check
  is handed, and give a boost that ends between two page ticks a few seconds' grace. Where the page checks a save itself
  and finds it early, it sends a later save with fresher play. Holding the same save back makes the next one look
  earlier still, and the wait grows for the whole visit.

```ts
const MOST_AWAY_MS = 8 * 60 * 60 * 1000;
const LOAD_AGAIN_MS = 5_000;
const MOST_LOAD_AGAIN_MS = 60_000;
async function join(waitMs = LOAD_AGAIN_MS): Promise<void> {
  const loaded = await scores.loadSave("progress");
  if (!loaded.ok) {
    if (loaded.reason !== "play-mode") setTimeout(() => void join(Math.min(2 * waitMs, MOST_LOAD_AGAIN_MS)), waitMs);
    return;
  }
  const { data, savedAt, now } = loaded.value;
  const awayMs = savedAt === null ? 0 : Math.min(now - savedAt, MOST_AWAY_MS);
  progress.restore(data);
  progress.grow(awayMs);
  scores.save("progress", progress.state());
}
await join();
```

Security on every host, the Worker included:

- HTTPS only, and CORS locked to the world's own address.
- Verify the role token on the server, as
  [World Roles](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/world-roles.md) says, and take
  the player only from it; a role or a player the page names proves nothing.
- The server decides how much a board shows: a page showing a top 10 doesn't stop a caller asking for more, so set
  `shown` per game (`src/games.ts`) or per save board (the slot's `shown` in `src/world/saves.ts`). Rows carry a
  name and a score, never an account id.
- Per-player data (a rank, a save, a balance, a place on a list, a seat's items) comes only from the token's player;
  no route takes an account id to read someone else's.
- Admin routes (`/access/admin`, `/backup/*`) need the host's secret in an `Authorization` header, sent from a server, never a page.
- Errors say what to fix and nothing more: no token, secret, account id or internal detail in an answer or a log.
- Limit how fast each player and each address is served: the template limits every token request per player, runs per
  player per game, and requests per address on both hosts (a Workers rate-limiting binding, or a token bucket on Node).
- Secrets (the template's `NONCE_SECRET`, signing keys, API keys) live in the host's environment, never in the page or
  the repo.
- Validate and size-cap every input, and count each run id once, so a retry never counts twice.
- Log no tokens or personal data. Before every server update, follow the README's Update a server that has saves: the
  order of server and page, and what must never change.
- Set up backups before players have much to lose (README, Backups and restores): a copy before every deploy, one
  player's saves or everyone's put back, and a check of the copy against new rules. The secret and the copies stay on the
  creator's computer, never in the repo or in a chat. Ask the creator before any restore with `--apply`.
- One server per world: on Cloudflare a second world deployed under the same Worker `name` takes over the first one's
  server and saves.

## Play credits

Credits a page keeps (its own storage, space state, a self-reported board) are whatever a modified page writes, and a
device reset hands out a fresh balance. A world with stakes and payouts (a wheel, a toss, a table's pot) keeps every
balance on its score server instead:

- The page uses `creditLedger(scene, { url })` (`altspacevr-kit/features`): `balance()` (the balance, top-ups left or
  `"off"`, and every game's odds), `topUp()`, `round(game)`, `stake({ game, roundId, pick, amount })` and
  `settle(game, roundId)`. Rounds are the server's: the table's host calls `round` and puts the `roundId` and
  `closesAt` in its record; the round takes stakes until `closesAt` (the game's `stakeSeconds`) and settles only after
  it, so no staker closes a round early and nobody stakes on a round the server never issued. Each player settles
  their own stake once the window ends. The server takes a stake and pays a settle once per player and round, so a page
  resends either after a fault and nothing moves twice, a restart included. A round's outcome is drawn once, on the
  first settle after the window, the same for every player in it.
- A stake nobody settles within 30 days of its round closing is dropped with its credits, so a page settles every
  stake it made, on its next visit if it left mid-round. A stake on a pick or outcome the world later takes out of the
  game is refunded whole.
- The world lists its games in the template's `src/ledger.ts`, each a stake window and an outcome table (a weight, and
  what a stake on it pays), which the server draws from with the platform's own random source, so the odds a page shows
  are the odds played. The server stops on rules that break its checks and names the one.
- An outcome a page decides can't be settled honestly: a payout the page reports is whatever a modified page says. Put
  the outcome on the server, as an outcome table or a replayed game, or keep credits out of that game.

Responsible design, which the template keeps in code where it can:

- **Play credits only.** The ledger has no route that buys, sells, sends or cashes out credits (`LEDGER_ROUTES`, which
  a kit test pins), and none takes a balance from the page. A world built on it adds no purchase, real money,
  cryptocurrency or wallet, and gives nothing of value for credits.
- **Odds shown.** Every game's chance and average return come with the balance and with each stake; show them beside
  the stake, in the player's language ([write-the-page-script](../write-the-page-script/SKILL.md), Words in the
  player's language).
- **Top-ups capped.** One is there only below the world's floor, counting credits on unsettled stakes, and only so many
  in any 24 hours; every balance has a ceiling, so nobody hoards a fortune to show off.
- **No pressure by default.** No near-miss teasing, no big-win announcements to the whole world, no board ranked by
  balance (rank wins or skill if anything), and an age and content note on a plaque where the theme is chance, never a
  pop-up that forces itself on a player.
- The SDK docs link no platform policy on games of chance; read SideQuest's own terms before publishing one.

## Secrets the server deals

Hidden hands or roles nobody but their holder may see, the table's host included, come from the score server: the
page uses `serverDeals(scene, { url })`. Each seated page publishes its `account()` (in its seat request or its user
state); the table's host calls `start(game, roster)`, one roster entry a seat (that seat's account, or null), and puts
the `dealId` it gets in the table's record. `items(game, dealId, seat, count?)` deals this player's seat from the pile
the server shuffled for that deal, only to the account the roster names, and answers the same on every ask, more as
`count` grows; `show(game, dealId)` shows the player's seat at the end, and `shown(game, dealId)` reads every shown
seat from the server, so no page can fake another's. The world lists its piles in the template's `src/deals.ts`,
each with `mostDraw`, the most one ask adds past the hand. The limits:

- The server caps how many items an ask draws and a seat holds; which turn may draw is the game's, so the table's
  rules decide when a seat asks.
- The roster is only as honest as what the pages publish and the host sends. A page publishing another account's id
  only leaves its own seat undealt; a host naming its own second account in a player's seat has that player refused
  with `not-your-seat`, so a page refused its own seat says the deal isn't fair rather than playing it.
- The rules that read the hands (who won) still run where the world puts them; on a page, a modified page can lie
  about them, so show every hand at the end and let each page judge from what the server shows.
- Whoever runs the server can read every deal. A game where the dealing player may know every hand can seal them
  without a server ([build-a-board-game](../build-a-board-game/SKILL.md), Seats, turns and tables).

## Access for some players

A VIP area, supporters-only content or a perk paying members get: the score server decides who is on which list, and
the page only acts on its answer. End to end:

1. The page asks the server for a nonce, the app signs a role token carrying it (`GetRoleToken(nonce)`), and the page
   sends the token; `scoreServer`'s `hasAccess(list)` and `accessLists()` do all three.
2. The server verifies the token (signature, issuer, the world's id as audience, expiry, its own single-use nonce) and
   takes the player from the token's `sub` alone, then looks them up on the world's lists in the template's
   `src/world/access.ts`.
3. The lists are filled from outside the page: account ids in the file itself (they sit in the repo), roles the file
   admits, and accounts an admin or a membership platform's webhook adds and removes through `/access/admin` with the
   host's `ACCESS_ADMIN_SECRET`. A player learns their own account id from `/account` (a panel showing it, to paste
   into the platform's form); one who pastes someone else's only gifts that account the perk.
4. The page acts on the answer: shows the door, the menu or the grab, or leaves them hidden.

What a list entry can say, and when to use each:

| Clause | How | Use it when |
| --- | --- | --- |
| Named in the source | `accounts` on the list in `src/world/access.ts` | A handful of people for good (the team, testers); removing one is an edit and a deploy. |
| Admitted by role | `roles: ["owner", "moderator"]` on the list | The world's owner and moderators should get in without anyone listing them. |
| Added by an admin or a webhook | `/access/admin` with `action: "add"` or `"remove"` | Membership changes without a deploy. |
| Lapses on a date | `until` (ms since the epoch) on an add, checked against the server's clock | A paid month, a trial, a pass for one event; a renewal sends a new `until`. |
| Sent twice, applied once | `eventId` on the change | A platform's webhook, which retries deliveries; a retried old add never undoes a later remove. |
| Every list in one ask | `accessLists()` (`/access` with no list) | The page gates several things; one request answers them all. |

Membership of a SideQuest group alone needs no server: the SDK's Verify Group component, or its node in a graph,
checks it ([VerifyGroup](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/special.md#verifygroup)). The lists here are for grants the world's server
holds.

Gating in the page, with the kit's own pieces: `wireVisibility` takes `who: { access: "<list>" }`, and
`wireAccess(scene, scores, visibility)` passes the server's answer to it once now, when the local player joins and
every five minutes (`refresh()` asks again at once, say after the player has just joined the platform). A timed place
closes at its `until` by the server's clock even while the server is out of reach; one without an `until` stays until
an answer drops it. The same rule
shows an object or a menu, opens a door, or makes a grab work only for members: grabbing works on colliders on the
Grabbable layer ([VR interaction](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/vr-interaction.md)),
so the rule moves the grip's collider onto it, and `ReleaseGrab` on `grab` lets go of anything a non-member still
reached ([GameObject API](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/gameobject-api.md)).

```ts
import { scoreServer, wireAccess, wireVisibility } from "altspacevr-kit/features";

const scores = scoreServer(scene, { url: SCORES_URL, tell });
const barrier = await scene.FindByPath("Lounge/VipBarrier");
const grip = await scene.FindByPath("Lounge/Trophy/Grip");
const visibility = await wireVisibility(scene, [
  { name: "vipMenu", object: "Lounge/VipMenu", who: { access: "vip" } },
  { name: "vipBarrier", apply: (allowed) => barrier?.SetActive(!allowed), who: { access: "vip" } },
  { name: "vipTrophy", apply: (allowed) => grip?.SetLayer(allowed ? BS.L.Grabbable : BS.L.Default), who: { access: "vip" } },
]);
const access = wireAccess(scene, scores, visibility);
```

What holds and what doesn't:

- The gate in the page is a convenience on each player's own client: a modified page can show itself anything, open
  any door and grab anything. Only what the server holds is enforced: saves, rewards, unlocks, credits, anything another
  player sees. Anything valuable behind the gate goes through the server, which checks the list itself before it
  answers (a save slot, a reward, a download), so a hidden door is never the protection.
- An account id or a name the page sends proves nothing; the server reads the player only from the verified token, and
  answers only for that player.
- A role token proves which account the request comes for, not that a person pressed anything: a script holding the
  player's app can ask too. Bounds and rate limits still apply to whatever the list unlocks.
- `ACCESS_ADMIN_SECRET` lives in the host's secrets and is sent only server to server (`Authorization: Bearer`); never
  put it in the page. A platform that signs its webhooks its own way gets a small adapter in front that verifies the
  platform's signature before calling `/access/admin`; the template's README shows the shape.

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
