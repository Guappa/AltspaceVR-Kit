# Score server

A world's own server for leaderboards, saves, items, play credits and dealt secrets players can't fake. The page proves who its player is with a role token
for a nonce this server issued; the server checks the token, works out each run's score and totals itself, and keys
everything by the token's subject. The kit's page helpers in `altspacevr-kit/features` talk to it: `scoreServer` for runs, boards and saves,
`wireServerItems` for items players keep, `creditLedger` for play credits, `serverDeals` for dealt secrets. The same proof answers which access lists a player is on, for a VIP area or a members' perk.

Copy this folder into the world's repo (beside `page/`), list the world's games in `src/games.ts`, and run it on one
of the hosts below. Both serve the same endpoints and allow calls only from the world's own page origin (`WORLD_ORIGIN`).
Replace the `altspacevr-kit` dependency's account and `vX.Y.Z` placeholder with the page's repository and release tag
before installing; `npm run check:world` checks it against `../page/package.json`, even with a custom `WORLD_COPY`.

| Path | What |
| --- | --- |
| `src/games.ts` | The world's games: each one's bounds, ranking and optional `replay(seed, inputs)`. |
| `src/ledger.ts` | The world's play credits: the start balance, the ceiling, the top-up and its daily cap, and each game's stake window and outcome table. |
| `src/world/` | The world's own pure save code, shared with its page: `saves.ts` lists the slots the server checks, each with a `check` and the `boards` its saves feed, built from the rules in `saveRules.ts`; `access.ts` lists the world's access lists; `items.ts` lists the items it keeps for players; `stops.ts` lists the steps it counts. Imports only local shared files and `altspacevr-kit/math`; `npm run check:world` requires byte-identical copies and matching kit tags. |
| `src/deals.ts` | The world's piles the server shuffles and deals a seat at a time: the items, the hand, the most one ask draws, the most a seat holds, the seats. |
| `src/kit/` | The kit's pure code a replay, a deal or the item rules run (the drop-and-merge example, its circle physics, `replayRun`, the fair draw and shuffle, `math/items`), copied byte for byte from the kit's `src/` at the tag the page pins. Copy it again with every pin move, or the server scores runs the page played differently. |
| `src/core/` | Everything both hosts share: token checks, nonces, bounds, replay, run ids, the board, saves, the endpoints. |
| `src/cloudflare/worker.ts` | The Cloudflare host: a Worker and one Durable Object per world. |
| `src/node/` | The Node host: `node:http`, a per-address limit, runs, boards and saves in a SQLite file under `DATA_DIR`. |

## Endpoints

Every endpoint is a `POST` with a JSON body. All but `/nonce` and `/save-board` carry `token`, a role token made for a nonce from
`/nonce`, each nonce good once and for six minutes. A nonce is signed with `NONCE_SECRET`, so issuing one keeps
nothing on the server; spent nonces go to the same SQLite as the boards, so a restart keeps the unspent ones good and
the spent ones spent. A refusal answers `{ refused, field?, detail }`
with its HTTP status (`src/core/refusals.ts` lists them).

| Path | Body | Answer |
| --- | --- | --- |
| `/nonce` | none | `{ nonce, seed }` |
| `/run` | `game`, `runId`, `score?`, `inputs?`, `name?` | `{ score, best, total, rank, duplicate }` |
| `/board` | `game`, `limit?` | `{ rows: [{ rank, name, score, mine }], mine: { rank, score } }` |
| `/load` | `slot` | `{ data, savedAt, saveId, now }`: all but `now` null for a slot never saved |
| `/save` | `slot`, `data` (a string), `name?`, `saveId?`, `basedOn?` | `{ savedAt, boards: { <board>: { rank, score } } }`, the player's place on each board the slot feeds |
| `/save-board` | `board`, `limit?`, no token | `{ rows: [{ rank, name, score }], refreshedAt }` |
| `/account` | none | `{ account }`, the token's account id |
| `/access` | `list?` | `{ list, allowed, until }`; with no `list`, `{ lists: { <list>: { until } } }`, every list the player is on |
| `/access/admin` | `list`, `account`, `action` (`"add"` or `"remove"`), `until?`, `eventId?`; no token, `Authorization: Bearer <ACCESS_ADMIN_SECRET>` | `{ list, account, listed, until, duplicate }` |
| `/items` | `items`, `visit`, `settled`, `asks: [{ number, action, details }]` | `{ held, turnedDown: [[number, explanation]], account, owner, now }` |
| `/stops` | `stops`, `edition`, `counts: [[step, minutes]]` | `{ counted }`, false for the owner, moderators, staff and an older edition |
| `/stops/read` | none; no token, `Authorization: Bearer <BACKUP_SECRET>` | `{ editions: [{ stops, edition, steps, counts: [{ step, minutes, visits }] }] }` |
| `/items/forget` | `account`, `items?`; no token, `Authorization: Bearer <ACCESS_ADMIN_SECRET>` | `{ forgotten }`, how many kinds of items it dropped |
| `/backup/tables`, `/backup/export`, `/backup/restore` | `Authorization: Bearer <BACKUP_SECRET>`; for `npm run backup` and `npm run restore` only, never a page | every table a page at a time; `{ restored, restoredAt }` |
| `/ledger/balance` | none | `{ balance, topUp: { amount, below, left, nextAt } or "off", games: { <game>: [{ pick, chance, pays, returns }] } }` |
| `/ledger/top-up` | none | as `/ledger/balance` |
| `/ledger/round` | `game` | `{ roundId, closesAt }` |
| `/ledger/stake` | `game`, `roundId`, `pick`, `amount` | `{ balance, duplicate, odds }` |
| `/ledger/settle` | `game`, `roundId` | `{ outcome, paid, balance, duplicate }` |
| `/deal/start` | `game`, `roster` (one account id or null a seat) | `{ dealId }` |
| `/deal/items` | `game`, `dealId`, `seat`, `count?` | `{ seat, items, left }` |
| `/deal/show` | `game`, `dealId` | `{ shown: [{ seat, items }] }` |
| `/deal/shown` | `game`, `dealId` | `{ shown: [{ seat, items }], held: [seat] }` |

A game with a `replay` plays from a seed the server issues: the page's `startRun` takes a nonce from `/nonce` as the
run's `runId` and plays its `seed`, and the server replays the run's inputs against that seed alone. Such a run id is
good for 30 minutes and counts for one player only. `savedAt` (from `/save` and `/load`) and `/load`'s `now` are the
server's clock in milliseconds since the epoch, so `now - savedAt` is how long the slot has gone unsaved, measured
without the device's clock, which a player can set to anything. A player keeps up to 16 save slots (`MOST_SAVE_SLOTS` in
`src/core/keeper.ts`), and a day's gain is counted over the last 24 hours, hour by hour. Board names arrive stripped of
control and bidi characters; show them as plain text, never as HTML or rich text. A board answers at most its `shown`
rows (a game's `shown` in `src/games.ts`, a save board's in its slot's `shown` in `src/world/saves.ts`, 1 to 100, all
100 when left out), whatever `limit` asks: a page showing a top 10 doesn't stop a caller asking for more, so the server
decides. Rows carry a rank, a name and a score, never an account id; a player's own place comes from the token.

### Access lists

`src/world/access.ts` names the world's lists, each admitting the accounts it names, the roles it names (`"owner"`,
`"moderator"`) from the role token, and whatever `/access/admin` has added. `/access` answers only for the token's
player: an account id or a name in the body changes nothing. `until` is when a place lapses, in milliseconds since the
epoch by the server's clock; `null` never lapses. `/access/admin` takes a change only with the host's
`ACCESS_ADMIN_SECRET` as a bearer token, compared in constant time; without that setting it refuses every change
(`admin-unset`) and `/access` still answers from the file. An `eventId` makes a change apply once: the same id again
answers `duplicate: true` and changes nothing, for 30 days. An account the file names can't be removed by a call
(`listed-in-source`); take it out of the file.

A membership or payment platform fills a list through `/access/admin`. Call it only from a server, never from a page.
A platform whose webhook can send a custom header and a JSON body calls it as is. One that signs its deliveries its
own way (an HMAC of the body in a header, say) gets a small adapter in front: a function on any host that verifies the
platform's signature over the raw body with the platform's signing secret, refuses a delivery that fails, and only
then maps the event to `{ list, account, action, until, eventId }` (the platform's event id as `eventId`, the end of
the paid period as `until`) and posts it here with `ACCESS_ADMIN_SECRET`. Never trust a delivery's body without that
check where the platform signs. The account id comes from the player: a panel in the world shows their `/account`
answer, and the platform's checkout asks for it.

### Items players keep

`src/world/items.ts` lists the items, each a `ServerKept` with the rules, the actions, what a player starts with, the
holders everyone shares and the actions between two players. The kit's `make-an-inventory` skill (`server-kept.md`) has
an example and how to write actions that hold. The template lists none, and a world without lasting items leaves it so.

A page names actions, never items or counts. The server runs each action on what it holds itself and answers the
player's own things and the shared holders', never another player's. All the asks in a request land in one write, both
sides of a gift included. `visit` is one page load and `number` counts its asks, so an ask that arrives twice is done
once and its answer given again; `settled` is the last ask the page has an answer for or gave up, and a late copy of
one up to there is turned away. Two devices on one account share the same things, and each sees the other's changes
with its next answer. An action can reach the player's own things, the shared holders and the partner it names in
`partners`; one that touches anybody else is turned down.

Limits: 20 asks a request (`MOST_ASKS_AT_ONCE`), 200 bytes of details an ask, 64 KB of items a holder
(`MOST_HELD_BYTES` in `src/core/items.ts`). `/items/forget` drops what is kept for one account, all of it or the
one `items` named, for a player who asks for it or to start them afresh: their next visit begins from `starts`.

### Where players stop

`src/world/stops.ts` lists steps to count, empty in the template: a world that lists none counts nothing. Each count adds
1 to a total for a step, or for a step after so many minutes on it, in the table `stop_counts`; `stop_editions` keeps each edition's steps. The token shows that a
player of this world sent it; the account, the room and the time aren't kept with it or anywhere else for it. `npm run stops`
prints the totals with the backups' secret. The kit's `share-state-and-sessions` skill (`stop-counts.md`) says how to
choose the steps and read the numbers. A new `edition` starts from zero and keeps the old totals.

### Two devices on one account

Each kept save has an id: the page's visit and a number that rises with each save it sends (`visit.7`). A page sends the
new save's `saveId` and, as `basedOn`, the id `/load` gave it or its own last kept save. The server refuses a save with `save-behind`
(409) when the one it holds is neither `basedOn` nor an earlier save of the same visit. So a page whose answer was
lost carries on, while a second device, a late request or a page open since before a restored backup can't write
over newer progress. A save without `basedOn`, from a page that never loaded the slot or is from before save ids,
replaces whatever another visit left there.

An existing server gains the ids when it is next deployed, with every save kept. Deploy the server before the page:
until both are updated, the later save wins.

### Save checks and save boards

The page checks what it can, and the server decides. A slot listed in `src/world/saves.ts` has its `check` run on
every save: given the stored save, its `savedAt`, the server's `now` and the new save, it answers null to keep it or a
sentence to refuse it, which the server sends back as `save-implausible` with that sentence as `reason`, keeping the
stored save. `saveRules.ts` has the common rules: `boundedGain` (a number rises no faster than `perSecond` times the
server time since the stored save, capped at `mostAwayMs`; `allowance` is all it may start at), `onlyGrows`,
`numberWithin`, `mostBytes`, and `allOf` to combine them.

The server dates a save when it arrives, so after a save that took seconds to travel the next one holds more play than
the time between the two. `boundedGain` therefore carries over the time a field didn't use, up to a minute
(`MOST_SPARE_MS`), and starts each field with that minute, once. Honest play at the full rate always fits, and a page
that saves again and again still gains only the time that passed. A check of the world's own that calls `boundedGain`
passes its fifth argument, `spare`, on. The page has no `spare`, so it leaves `boundedGain` to the server and runs only
its other checks before saving.

 The template lists no slots, so every slot keeps whatever the page sends, as
before. Every value a board ranks must be bounded by a rule like these or worked out from values that are, or a
player picks their score. An example, for a slot `progress` whose coins grow while the player is away, starting at 20
at most, and a level board worked out from those coins, so the level rises as fast as the coins allow and no page
sends a level at all:

```ts
import { boundedGain, projected, type SaveDefinition } from "./saveRules.ts";

const COINS_PER_SECOND = 1;
const COINS_PER_LEVEL = 10;
const MOST_AWAY_MS = 8 * 60 * 60 * 1000;

const coinsNow = projected("coins", { perSecond: COINS_PER_SECOND, mostAwayMs: MOST_AWAY_MS });
const levelFor = (coins: number): number => Math.floor(coins / COINS_PER_LEVEL);

export const SAVES: Readonly<Record<string, SaveDefinition>> = {
  progress: {
    check: boundedGain("coins", { perSecond: COINS_PER_SECOND, allowance: 20, mostAwayMs: MOST_AWAY_MS }),
    boards: {
      "progress-level": (save, savedAt, now) => {
        const coins = coinsNow(save, savedAt, now);
        return coins === null ? null : levelFor(coins);
      },
      "progress-coins": coinsNow,
    },
  },
};
```

A world whose progress comes only from play leaves out `projected` and scores what the save holds. A slot's `boards`
rank players by the world's own function of their latest kept save, so a game with no run to replay
still gets a board no page can post a number to: no route takes a score for one, and `/run` and `/board`
answer `unknown-game` for its name. A board's function also gets the save's `savedAt` and the time it is scored at, so
`projected` keeps an absent player's total climbing at the world's rate up to its cap, on the board only; the stored
save changes when the player returns. `/save-board` takes no token or nonce and answers from a list the server keeps in
memory and rebuilds from every save in the slot at most every five minutes (`SAVE_BOARD_REFRESH_MS` in
`src/core/saveBoards.ts`), so a read writes nothing and reads storage only when the list is stale; `refreshedAt` says
when, and absent players' totals stand as of then. A rebuild reads the slot's saves one at a time and keeps only the
top 100, so a slot of thousands of saves fits a Worker's memory. Equal scores rank by player id, so a rebuild or a
restart lists ties in the same order. A player's own place comes back with each save instead, from the
same list with their new save on it; past the top 100 the rank is null.

Copy `src/world/` into the page (`page/src/world/` by default) so it runs the same rules and the same
growth while away that the board projects. `npm run check:world` fails when the two copies differ or a file there imports
from outside the folder; set `WORLD_COPY` to the page's folder when it lives elsewhere.

What the server can vouch for has limits. A replay proves the inputs are ones the game accepts from that seed, not that
a person pressed them: a script that plays well posts a real score. A board name is whatever the page sends with the
run, so a player can show any name within the length cap; the token's subject, not the name, decides whose score it is.

Play credits are worth nothing and can't be bought, sent or cashed out: the ledger has no route for it, and none takes a
balance from the page. A player's account opens at `startBalance` on first use. A round is the server's: the table's
host starts it with `/ledger/round` (up to 8 open at once, `MOST_OPEN_ROUNDS` in `src/core/ledgerStore.ts`), it takes
stakes until `closesAt`, the game's `stakeSeconds` later, and it settles only from then on, so a stake on a made-up
round is refused and no staker can close a round early. A stake is taken once per player and round, and a round's
outcome is drawn once, from the game's outcome table with the platform's random source, on the first settle after the
window. Each player's settle pays once, even after a restart; a stake whose pick or drawn outcome the world has since
taken out of the game is refunded whole. A round and its stakes are kept for 30 days after it closes
(`ROUND_MEMORY_MS`); a stake nobody settled in that time is dropped with its credits, so a page settles each stake it
made. A top-up is there only for a balance below `topUp.below`, counting what the player has on unsettled stakes,
`topUp.mostPerDay` times in any 24 hours, and no balance grows past `mostBalance`; with `amount` or `mostPerDay` at 0
the balance answers `topUp: "off"`.

A deal is the server's too: the table's host starts it with `/deal/start` and a roster, one entry a seat, each the
account id a seated page got from `/account` or null for an empty seat, no account twice. The server shuffles the pile
then, answers a fresh `dealId`, and keeps the deal for 12 hours (`DEAL_LIFE_MS` in `src/core/dealStore.ts`). Of one
dealer's deals it keeps the newest 16 (`MOST_OPEN_DEALS`), so an account that deals for more tables than that at once
loses the oldest. `/deal/items` refuses a deal it didn't issue and deals a seat only to the account its roster names,
the same on every ask, more only as `count` grows: one ask adds at most the deal's `mostDraw` past the first hand, and a
seat holds at most `mostItems`. Which turn may draw is the game's to decide; the server only caps how many.
`/deal/shown` answers anyone with the seats their holders showed.

The roster is only as honest as the host and the accounts the pages publish. A page that publishes another account's
id gets a seat nobody it controls can read, and the real holder of that account isn't at the table; the host sees the
seat stay undealt and can stand that player up. A host can name an account of its own in another player's seat: that
player's `/deal/items` is then refused with `not-your-seat`, so the player's page knows the deal isn't fair and
says so rather than playing it.

The server checks `src/ledger.ts`, `src/deals.ts`, `src/world/saves.ts`, `src/world/access.ts`, `src/world/items.ts` and `src/world/stops.ts` as it starts: the Node host stops with the problem, and a Worker
logs it and answers every request with `rules-invalid`.

A replay runs on the server's CPU, so a replayed game caps its ticks (`mostTicks` in `src/games.ts`): the example's
full container measured about 0.1 ms a tick in Node on a desktop, so a twenty-minute run replays in about seven seconds. Cloudflare's
CPU limit per request depends on the plan ([Workers limits](https://developers.cloudflare.com/workers/platform/limits/));
check it before listing a long replayed game there.

## Settings

| Setting | What |
| --- | --- |
| `WORLD_ID` | The world's id, from `GetRoleToken`'s `worldId` or `BS.PersistFileBridge.info(scene)`. |
| `WORLD_ORIGIN` | The world's page origin as its address shows it, `https://<address>.<world host>` with no trailing slash or path (the Builder shows the address). |
| `NONCE_SECRET` | A secret of 32 or more random characters that signs the nonces, such as the output of `openssl rand -hex 32`. Keep it out of the repo, and enter it yourself in the host's secret prompt or settings rather than on a command line an agent runs, where it would land in a shell history and a transcript. Changing it voids the nonces and run ids already issued. |
| `ACCESS_ADMIN_SECRET` | Optional: a secret of 32 or more random characters that `/access/admin` and `/items/forget` take as a bearer token, for a world whose access lists an admin or a webhook fills or that keeps items. Keep it out of the repo and the page, and enter it as `NONCE_SECRET` is entered. Left unset, both refuse every call. |
| `BACKUP_SECRET` | Optional: a secret `npm run set-backup-secret` makes for backups, restores and reading the stop counts. Left unset, `/backup/*` and `/stops/read` answer nothing. |
| `DATA_DIR` | Node only: a folder that survives restarts. Defaults to `data` (git ignores it). |
| `PORT` | Node only. Defaults to 3000. |
| `TRUST_PROXY` | Node only: `1` behind a reverse proxy, so the per-address limit reads each caller's address from the `X-Forwarded-For` the proxy adds rather than counting every request as the proxy's. The header is read only from a request that arrives from a loopback or private address, where a proxy sits. Leave it unset when nothing sits in front. |
| `TRUSTED_HOPS` | Node only, with `TRUST_PROXY`: how many proxies stand in front, each adding one entry to `X-Forwarded-For`. The default 1 assumes one reverse proxy on the same machine. Above 1 the caller's address comes from an entry a farther proxy wrote, and a caller that reaches the proxy next to the server directly can write that entry itself, so set 2 or more only when that proxy accepts traffic solely from the one in front of it (for example a CDN, with the origin locked to the CDN). The server warns at startup when it is above 1. |
| `HOST` | Node only: the interface the server listens on. Defaults to `127.0.0.1` with `TRUST_PROXY`, so only a proxy on the same machine reaches it, and to every interface without. Set `0.0.0.0` only where the proxy runs on another machine and nothing else can reach the port. |

Each host limits how fast one address is served before a request reaches the keeper: on Cloudflare the
`ADDRESS_LIMIT` rate-limiting binding in `wrangler.jsonc` (120 requests a minute), on Node a token bucket per address
(`NODE_LIMITS` in `src/node/server.ts`: a burst of 60, then 2 a second). An IPv6 caller counts by its /64, which one
subscriber holds whole. Both hosts refuse any method but `POST` and `OPTIONS` before reading a body, and limit both.
Every route that takes a token, `/access` included, also limits the token's player, whatever addresses they send from
(`PLAYER_LIMITS` in `src/core/keeper.ts`: a burst of 30, then 1 a second); `/access/admin`, `/items/forget`, `/stops/read` and `/backup/*` have no player, so
the address limit and their secrets stand in.
Node also closes a request that hasn't arrived whole within 15 seconds.

## Deploy on Cloudflare

1. `npm install`
2. In `wrangler.jsonc`, set `WORLD_ID` and `WORLD_ORIGIN` under `vars`, and give this world a `name` and a rate-limit
   `namespace_id` no other world in your account uses. Two worlds deployed under one `name` replace each other's server
   and share one storage, so players would load and overwrite the other world's saves.
3. `npx wrangler login`, then `npx wrangler secret put NONCE_SECRET` and paste the secret. For `npm run dev`, put
   `NONCE_SECRET=<the secret>` in `.dev.vars` (git ignores it). Add `ACCESS_ADMIN_SECRET` the same way if an admin or
   a webhook fills the world's access lists.
4. `npm run deploy`.
5. Put the Worker's address in the page: `scoreServer(scene, { url: "https://<name>.<account>.workers.dev", tell })`.

Once players have saves, never change `name`, `class_name`, the `migrations` entry or the `"world"` in `worker.ts`: the
storage belongs to them, and a changed one starts empty while the page keeps asking the old address or finds no saves.
Never delete the Worker either; its storage goes with it.

Every save is two requests (a nonce, then the save) and writes several rows, and a board or save read that carries a
token writes rows too. The free plan's daily limits
([requests](https://developers.cloudflare.com/workers/platform/limits/),
[rows](https://developers.cloudflare.com/durable-objects/platform/pricing/)) cover the whole account, and past them
every save fails until midnight UTC. A page that saves without a pause goes up every ten seconds, so a few players
online all day can use a day up. Call `save` every few minutes and after what a player would hate to lose, not on every
change, and move to the paid plan before the world gets busy.

## Backups and restores

Off until you set them up. `npm run set-backup-secret -- --url <the server's address>` makes a secret, gives it to the
Worker as `BACKUP_SECRET` and keeps it on this computer, never showing it; on a Node host add `--by-hand` and copy it
from the file it names into the server's environment yourself. The secret and the backups live in
`~/.score-servers/<name>/`, outside the repo: the secret opens every save, and a backup holds players' account ids and
names. Never commit, print or share either. Any other computer needs the same file, or `--replace` for a new secret.

| Command | What |
| --- | --- |
| `npm run backup` | Copies every table to a new dated file and reads it back. Fails when the server holds fewer saves than the last backup. |
| `npm run deploy` | Takes a backup first and stops if it fails; without a secret it says so and deploys. `npx wrangler deploy` skips the backup. |
| `npm run check-backup` | Runs every save in the newest backup (`-- --from <file>` for another) through this build's `src/world/saves.ts`: it saves again and scores on its boards. Counts only. Run it before deploying changed rules. It doesn't run the page, so test there that the page's reader still reads an old save. |
| `npm run restore -- --player "<name or account id>"` | Shows that player's saves now and in the newest backup. `--everyone` covers all, `--from <file>` picks another backup, `--apply` puts them back. |

A restore puts back saves only; boards of runs, credits, items, stop counts and access lists are in the file, but no command puts them
back. Items have changed hands since, so one player's old ones would double what others now hold. It first keeps a `before-restore-` copy to undo it with, and leaves alone every player who isn't in the backup.
Have the player leave the world first, or close the world for `--everyone`: a page still open can save over what was
restored. The save is dated at the restore, so a player earns nothing for the time since the backup, and save boards
catch up within five minutes. A save that holds its own clock time needs a page that accepts a later `savedAt`. If a
restore stops halfway, run it again.

Two worlds whose servers share a `name` need `SCORE_SERVER_NAME` set to a name of their own for these commands.
`SCORE_SERVERS_DIR` moves the folder.

## Update a server that has saves

1. `npm run backup` (`npm run deploy` runs it too). The first update to a tag that has these commands comes before the
   server has the routes, so set them up after it ([Backups and restores](#backups-and-restores)).
2. Copy the new tag's `scripts/`, `src/core/`, `src/kit/`, `src/node/`, `src/cloudflare/` and `src/roleKeys.ts` over
   yours, and `src/world/saveRules.ts` into both the server and the page. Keep your own `wrangler.jsonc`, `src/games.ts`,
   `src/ledger.ts`, `src/deals.ts`, `src/world/saves.ts`, `src/world/access.ts`, `src/world/items.ts` and `src/world/stops.ts`; copy the template's where you have no such file.
3. Move the `altspacevr-kit` pin in both `package.json` files, then run `npm install`, `npm run typecheck` and
   `npm run check:world`. Copy the template's `overrides` into the server's `package.json` before that install: they keep
   `npm run dev` off a `ws` release with known security faults, and can go once `wrangler` brings 8.23.4 or newer itself.
4. Deploy the server first and publish the page after it. Pages still open on the old build keep saving, as long as a
   changed check still takes the old build's saves.

## Deploy on Bonto

1. `npm install -g @sidequestvr/bonto`, then `bonto auth login`.
2. `bonto apps create "Score server" <subdomain>`.
3. Push this folder to a git repository, then `bonto git set-remote <subdomain> <repository URL>` and
   `bonto git pull <subdomain>` (or write the files with `bonto files write` / `bonto files upload`).
4. `bonto packages set-node-version <subdomain> 22` (or newer), and `bonto packages install <subdomain> jose` if
   `bonto packages list <subdomain>` doesn't show it installed from `package.json`.
5. `bonto apps update <subdomain> --start-script start --env WORLD_ID=<id> --env WORLD_ORIGIN=<origin> --env DATA_DIR=<a folder that persists> --env TRUST_PROXY=1 --env HOST=0.0.0.0`.
   `HOST=0.0.0.0` lets Bonto's proxy reach the app however it connects; the address limit still reads
   `X-Forwarded-For` only from a loopback or private address, so a caller reaching the port directly can't name one.
6. Add `NONCE_SECRET` yourself in the app's environment settings on Bonto, pasting the secret there rather than into a
   command, then restart the app.
7. Put `https://<subdomain>.bonto.run` in the page. A sleeping app wakes on the first request, so that request is slow.

## Run it on any host

A VPS or a machine of your own runs the Node host as it is, no container needed:

1. Install Node 22.18 or newer, copy this folder there and run `npm install --omit=dev`.
2. Set `WORLD_ID`, `WORLD_ORIGIN` and `DATA_DIR` (a folder on a disk that survives restarts) in the environment, and
   `PORT` if 3000 is taken. Put `NONCE_SECRET` in the service's environment file yourself (a systemd
   `EnvironmentFile` readable only by the service's user, say), not on a command line.
3. `npm start`, under whatever keeps it running (a systemd unit, pm2).
4. Put it behind HTTPS with a reverse proxy (Caddy, nginx) on the same machine and set `TRUST_PROXY=1`; the server then
   listens on `127.0.0.1` alone, so every caller comes through the proxy. The page only calls `https://`.
5. Back up `DATA_DIR` regularly as well: it holds every board, run, save, item, stop count and access list. A file copied while the server writes
   can be broken, so stop the server for the copy, or make it with SQLite's own backup:
   `sqlite3 <DATA_DIR>/scores.sqlite ".backup <copy>"`.
6. Run one process only (no cluster mode): each keeps its own boards and limits in memory.

## Check it

`npm run typecheck` checks both hosts, and `npm run check:world` checks the page's copy of `src/world/`. The kit's own tests run the shared logic and the Node host end to end over HTTP
with a locally signed token, the ledger, the deals and the items included.
