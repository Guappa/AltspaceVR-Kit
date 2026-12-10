# Score server

A world's own server for leaderboards, saves, play credits and dealt secrets players can't fake. The page proves who its player is with a role token
for a nonce this server issued; the server checks the token, works out each run's score and totals itself, and keys
everything by the token's subject. The kit's page helpers in `altspacevr-kit/features` talk to it: `scoreServer` for runs, boards and saves,
`creditLedger` for play credits, `serverDeals` for dealt secrets.

Copy this folder into the world's repo (beside `page/`), list the world's games in `src/games.ts`, and run it on one
of the hosts below. Both serve the same endpoints and allow calls only from the world's own page origin (`WORLD_ORIGIN`).

| Path | What |
| --- | --- |
| `src/games.ts` | The world's games: each one's bounds, ranking and optional `replay(seed, inputs)`. |
| `src/ledger.ts` | The world's play credits: the start balance, the ceiling, the top-up and its daily cap, and each game's outcome table. |
| `src/deals.ts` | The world's piles the server shuffles and deals a seat at a time: the items, the hand, the most a seat holds, the seats. |
| `src/kit/` | The kit's pure code a replay or a deal runs (the drop-and-merge example, its circle physics, `replayRun`, the shuffle), copied byte for byte from the kit's `src/` at the tag the page pins. Copy it again with every pin move, or the server scores runs the page played differently. |
| `src/core/` | Everything both hosts share: token checks, nonces, bounds, replay, run ids, the board, saves, the endpoints. |
| `src/cloudflare/worker.ts` | The Cloudflare host: a Worker and one Durable Object per world. |
| `src/node/` | The Node host: `node:http`, a per-address limit, runs, boards and saves in a SQLite file under `DATA_DIR`. |

## Endpoints

Every endpoint is a `POST` with a JSON body. All but `/nonce` carry `token`, a role token made for a nonce from
`/nonce`, each nonce good once and for six minutes. A nonce is signed with `NONCE_SECRET`, so issuing one keeps
nothing on the server; spent nonces go to the same SQLite as the boards, so a restart keeps the unspent ones good and
the spent ones spent. A refusal answers `{ refused, field?, detail }`
with its HTTP status (`src/core/refusals.ts` lists them).

| Path | Body | Answer |
| --- | --- | --- |
| `/nonce` | none | `{ nonce, seed }` |
| `/run` | `game`, `runId`, `score?`, `inputs?`, `name?` | `{ score, best, total, rank, duplicate }` |
| `/board` | `game`, `limit?` | `{ rows: [{ rank, name, score, mine }], mine: { rank, score } }` |
| `/load` | `slot` | `{ data }`, null for a slot never saved |
| `/save` | `slot`, `data` (a string) | `{ savedAt }` |
| `/ledger/balance` | none | `{ balance, topUp: { amount, below, left, nextAt }, games: { <game>: [{ pick, chance, pays, returns }] } }` |
| `/ledger/top-up` | none | as `/ledger/balance` |
| `/ledger/stake` | `game`, `roundId`, `pick`, `amount` | `{ balance, duplicate, odds }` |
| `/ledger/settle` | `game`, `roundId` | `{ outcome, paid, balance, duplicate }` |
| `/deal/items` | `game`, `dealId`, `seat`, `count?` | `{ seat, items, left }` |
| `/deal/show` | `game`, `dealId` | `{ shown: [{ seat, items }] }` |
| `/deal/shown` | `game`, `dealId` | `{ shown: [{ seat, items }], held: [seat] }` |

A game with a `replay` plays from a seed the server issues: the page's `startRun` takes a nonce from `/nonce` as the
run's `runId` and plays its `seed`, and the server replays the run's inputs against that seed alone. Such a run id is
good for 30 minutes and counts for one player only. A player keeps up to 16 save slots (`MOST_SAVE_SLOTS` in
`src/core/keeper.ts`), and a day's gain is counted over the last 24 hours, hour by hour. Board names arrive stripped of
control and bidi characters; show them as plain text, never as HTML or rich text.

Play credits are worth nothing and can't be bought, sent or cashed out: the ledger has no route for it, and none takes a
balance from the page. A player's account opens at `startBalance` on first use. A stake is taken once per player and
round id, and a round's outcome is drawn once, from the game's outcome table with the platform's random source, on the
first settle anyone sends; the round takes no stake after. Each player's settle pays once, even after a restart, and a
settled round is remembered for 30 days (`ROUND_MEMORY_MS` in `src/core/ledgerStore.ts`). A top-up is there only for a
balance below `topUp.below`, `topUp.mostPerDay` times in any 24 hours, and no balance grows past `mostBalance`.

A deal is shuffled on the first ask for it and kept for 12 hours (`DEAL_LIFE_MS` in `src/core/dealStore.ts`). A seat
goes to the first account that asks for it, one seat an account; `/deal/items` answers its holder alone and the same on
every ask, dealing more only as `count` grows. `/deal/shown` answers anyone with the seats their holders showed.

The server checks `src/ledger.ts` and `src/deals.ts` as it starts: the Node host stops with the problem, and a Worker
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
| `NONCE_SECRET` | A secret of 32 or more random characters that signs the nonces, such as the output of `openssl rand -hex 32`. Keep it out of the repo; changing it voids the nonces and run ids already issued. |
| `DATA_DIR` | Node only: a folder that survives restarts. Defaults to `data`. |
| `PORT` | Node only. Defaults to 3000. |
| `TRUST_PROXY` | Node only: `1` behind a reverse proxy, so the per-address limit reads each caller's address from the `X-Forwarded-For` the proxy adds rather than counting every request as the proxy's. Leave it unset when nothing sits in front, or a caller could name any address. |

Each host limits how fast one address is served before a request reaches the keeper: on Cloudflare the
`ADDRESS_LIMIT` rate-limiting binding in `wrangler.jsonc` (120 requests a minute), on Node a token bucket per address
(`NODE_LIMITS` in `src/node/server.ts`: a burst of 60, then 2 a second). Node also closes a request that hasn't arrived
whole within 15 seconds.

## Deploy on Cloudflare

1. `npm install`
2. Set `WORLD_ID` and `WORLD_ORIGIN` under `vars` in `wrangler.jsonc`.
3. `npx wrangler login`, then `npx wrangler secret put NONCE_SECRET` and paste the secret. For `npm run dev`, put
   `NONCE_SECRET=<the secret>` in `.dev.vars` (git ignores it).
4. `npm run deploy`.
5. Put the Worker's address in the page: `scoreServer(scene, { url: "https://score-server.<account>.workers.dev", tell })`.

## Deploy on Bonto

1. `npm install -g @sidequestvr/bonto`, then `bonto auth login`.
2. `bonto apps create "Score server" <subdomain>`.
3. Push this folder to a git repository, then `bonto git set-remote <subdomain> <repository URL>` and
   `bonto git pull <subdomain>` (or write the files with `bonto files write` / `bonto files upload`).
4. `bonto packages set-node-version <subdomain> 22` (or newer), and `bonto packages install <subdomain> jose` if
   `bonto packages list <subdomain>` doesn't show it installed from `package.json`.
5. `bonto apps update <subdomain> --start-script start --env WORLD_ID=<id> --env WORLD_ORIGIN=<origin> --env NONCE_SECRET=<the secret> --env DATA_DIR=<a folder that persists> --env TRUST_PROXY=1`.
6. Put `https://<subdomain>.bonto.run` in the page. A sleeping app wakes on the first request, so that request is slow.

## Run it on any host

A VPS or a machine of your own runs the Node host as it is, no container needed:

1. Install Node 22.18 or newer, copy this folder there and run `npm install --omit=dev`.
2. Set `WORLD_ID`, `WORLD_ORIGIN`, `NONCE_SECRET` and `DATA_DIR` (a folder on a disk that survives restarts) in the
   environment, and `PORT` if 3000 is taken.
3. `npm start`, under whatever keeps it running (a systemd unit, pm2).
4. Put it behind HTTPS with a reverse proxy (Caddy, nginx) and set `TRUST_PROXY=1`; the page only calls `https://`.
5. Back up `DATA_DIR` regularly: it holds every board, run and save.

## Check it

`npm run typecheck` checks both hosts. The kit's own tests run the shared logic and the Node host end to end over HTTP
with a locally signed token, the ledger and the deals included.
