# Score server

A world's own server for leaderboards and saves players can't fake. The page proves who its player is with a role token
for a nonce this server issued; the server checks the token, works out each run's score and totals itself, and keys
everything by the token's subject. The kit's page helper (`scoreServer` in `altspacevr-kit/features`) talks to it.

Copy this folder into the world's repo (beside `page/`), list the world's games in `src/games.ts`, and run it on one
of the hosts below. Both serve the same endpoints and allow calls only from `https://<WORLD_ADDRESS>.worldspace.host`.

| Path | What |
| --- | --- |
| `src/games.ts` | The world's games: each one's bounds, ranking and optional `replay(seed, inputs)`. |
| `src/core/` | Everything both hosts share: token checks, nonces, bounds, replay, run ids, the board, saves, the endpoints. |
| `src/cloudflare/worker.ts` | The Cloudflare host: a Worker and one Durable Object per world. |
| `src/node/` | The Node host: `node:http`, nonces in memory, runs, boards and saves in a SQLite file under `DATA_DIR`. |

## Endpoints

Every endpoint is a `POST` with a JSON body. All but `/nonce` carry `token`, a role token made for a nonce from
`/nonce`, each nonce good once. A refusal answers `{ refused, field?, detail }` with its HTTP status
(`src/core/refusals.ts` lists them).

| Path | Body | Answer |
| --- | --- | --- |
| `/nonce` | none | `{ nonce }` |
| `/run` | `game`, `runId`, `score?`, `seed?`, `inputs?`, `name?` | `{ score, best, total, rank, duplicate }` |
| `/board` | `game`, `limit?` | `{ rows: [{ rank, name, score, mine }], mine: { rank, score } }` |
| `/load` | `slot` | `{ data }`, null for a slot never saved |
| `/save` | `slot`, `data` (a string) | `{ savedAt }` |

## Settings

| Setting | What |
| --- | --- |
| `WORLD_ID` | The world's id, from `GetRoleToken`'s `worldId` or `BS.PersistFileBridge.info(scene)`. |
| `WORLD_ADDRESS` | The world's address name: `my-world` in `my-world.worldspace.host`. |
| `DATA_DIR` | Node only: a folder that survives restarts. Defaults to `data`. |
| `PORT` | Node only. Defaults to 3000. |

## Deploy on Cloudflare

1. `npm install`
2. Set `WORLD_ID` and `WORLD_ADDRESS` under `vars` in `wrangler.jsonc`.
3. `npx wrangler login`, then `npm run deploy`.
4. Put the Worker's address in the page: `scoreServer(scene, { url: "https://score-server.<account>.workers.dev", tell })`.

## Deploy on Bonto

1. `npm install -g @sidequestvr/bonto`, then `bonto auth login`.
2. `bonto apps create "Score server" <subdomain>`.
3. Push this folder to a git repository, then `bonto git set-remote <subdomain> <repository URL>` and
   `bonto git pull <subdomain>` (or write the files with `bonto files write` / `bonto files upload`).
4. `bonto packages set-node-version <subdomain> 22` (or newer), and `bonto packages install <subdomain> jose` if
   `bonto packages list <subdomain>` doesn't show it installed from `package.json`.
5. `bonto apps update <subdomain> --start-script start --env WORLD_ID=<id> --env WORLD_ADDRESS=<address> --env DATA_DIR=<a folder that persists>`.
6. Put `https://<subdomain>.bonto.run` in the page. A sleeping app wakes on the first request, so that request is slow;
   the page helper's refusal and retry cover the nonces a restart forgets.

## Run it anywhere else

The Node host runs on any Node 22.18 or newer: `npm install --omit=dev`, set the settings above, `npm start`, and put it
behind HTTPS (a reverse proxy or the platform's own). Keep `DATA_DIR` on a disk that survives restarts and back it up.

## Check it

`npm run typecheck` checks both hosts. The kit's own tests run the shared logic and the Node host end to end over HTTP
with a locally signed token.
