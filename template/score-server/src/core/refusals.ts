// Every reason the server turns a request down, with the status it answers and what the world's creator reads.
export const REFUSALS = {
  "bad-request": {
    status: 400,
    detail: "the request is missing a field or carries one of the wrong kind; send what the page helper sends.",
  },
  "too-large": {
    status: 413,
    detail: "the request is larger than the server reads; send fewer inputs or a smaller save.",
  },
  "length-required": {
    status: 411,
    detail: "the request carries no Content-Length, so the server won't read it; send the body as one JSON string, as the page helper does.",
  },
  "no-such-route": {
    status: 404,
    detail: "the server has no such address; check the page's server URL and the path it posts to.",
  },
  "token-invalid": {
    status: 401,
    detail:
      "the role token isn't one SideQuest signed for a player (forged, damaged or not a role token); ask the app for a fresh one.",
  },
  "token-wrong-world": {
    status: 401,
    detail: "the role token is for another world; check the server's WORLD_ID setting against the world's id.",
  },
  "keys-unreachable": {
    status: 503,
    detail: "the server couldn't fetch SideQuest's token keys to check the role token (a network fault or SideQuest down); try again in a moment.",
  },
  "token-expired": {
    status: 401,
    detail: "the role token has expired; ask for a fresh nonce and token.",
  },
  "nonce-unknown": {
    status: 401,
    detail: "the token's nonce was never issued here, is already used or has run out; ask for a fresh nonce and token.",
  },
  "unknown-game": {
    status: 404,
    detail:
      "the server has no game or board by that name; add its definition to src/games.ts (runs), src/world/saves.ts (save boards), src/ledger.ts (stakes) or src/deals.ts (deals) and deploy.",
  },
  "top-up-limit": {
    status: 429,
    detail: "this player has had every top-up the world allows in 24 hours; the next one frees up as the oldest passes a day.",
  },
  "top-up-not-needed": {
    status: 422,
    detail: "a top-up is only for a balance below the world's floor for one, and this player's is at or above it.",
  },
  "stake-out-of-bounds": {
    status: 422,
    detail: "the stake isn't a whole number of credits from 1 to the game's mostStake in src/ledger.ts.",
  },
  "balance-too-low": {
    status: 422,
    detail: "the player hasn't the credits for this stake; stake less, or top up once the balance is below the floor.",
  },
  "stake-differs": {
    status: 409,
    detail:
      "this player already staked on this round with another pick or amount, and a round takes one stake a player; resend the first stake, or use a new round id.",
  },
  "round-unknown": {
    status: 404,
    detail:
      "the server issued no such round for this game, or it ended over 30 days ago; have the table's host start one with /ledger/round (creditLedger's round) and stake on its roundId.",
  },
  "round-closed": {
    status: 409,
    detail: "this round's stake window has ended, so it takes no more stakes; stake on the next round the host starts.",
  },
  "round-open": {
    status: 409,
    detail: "this round still takes stakes, so it can't settle yet; settle once its closesAt has passed.",
  },
  "too-many-rounds": {
    status: 429,
    detail: "this player already hosts the most open rounds the server allows (MOST_OPEN_ROUNDS in src/core/ledgerStore.ts); start the next once one closes.",
  },
  "no-stake": {
    status: 404,
    detail: "this player has no stake on this round to settle; stake first, with the same game and round id.",
  },
  "deal-unknown": {
    status: 404,
    detail:
      "the server issued no such deal for this game, it is over 12 hours old, or its dealer has started 16 newer ones (MOST_OPEN_DEALS in src/core/dealStore.ts); have the table's host start one with /deal/start (serverDeals' start) and use its dealId.",
  },
  "roster-invalid": {
    status: 422,
    detail:
      "a deal's roster needs one entry a seat in src/deals.ts, each an account id (serverDeals' account) or null for an empty seat, with at least one account and none twice.",
  },
  "not-your-seat": {
    status: 403,
    detail:
      "the deal's roster gives this seat to another account or to nobody; ask for the seat the roster names this player in, or have the host start a new deal with this player in its roster.",
  },
  "draw-too-large": {
    status: 422,
    detail: "the ask would add more items at once than the deal's mostDraw in src/deals.ts; draw no more than that per ask, as the game's turns allow.",
  },
  "too-many-items": {
    status: 422,
    detail: "the seat would hold fewer items than it was dealt or more than the deal's mostItems in src/deals.ts.",
  },
  "pile-empty": {
    status: 409,
    detail: "the deal's pile has too few items left for that draw; end the deal and deal again with a new deal id.",
  },
  "not-in-deal": {
    status: 404,
    detail: "this player holds no seat in the deal; ask for a seat's items first.",
  },
  "unknown-list": {
    status: 404,
    detail: "the server has no access list by that name; add it to src/world/access.ts and deploy.",
  },
  "unknown-stops": {
    status: 404,
    detail: "the server counts no steps by that name; add them to src/world/stops.ts and deploy.",
  },
  "unknown-items": {
    status: 404,
    detail: "the server keeps no items by that name; add them to src/world/items.ts and deploy.",
  },
  "admin-refused": {
    status: 401,
    detail:
      "the request carries no Authorization: Bearer header or not the server's ACCESS_ADMIN_SECRET; send the secret the host's environment holds, from a server or an adapter, never from a page.",
  },
  "admin-unset": {
    status: 503,
    detail:
      "the server's ACCESS_ADMIN_SECRET is missing or shorter than 32 characters, so it takes no access changes and drops nobody's items; set a long random one in the host's secrets and deploy again.",
  },
  "backup-refused": {
    status: 401,
    detail:
      "the request carries no Authorization: Bearer header or not the server's BACKUP_SECRET; run npm run set-backup-secret -- --replace to give the server and this computer a new one.",
  },
  "backup-unset": {
    status: 503,
    detail:
      "the server's BACKUP_SECRET is missing or shorter than 32 characters, so its backup routes are closed; run npm run set-backup-secret to open them.",
  },
  "listed-in-source": {
    status: 409,
    detail:
      "the account is named on this list in src/world/access.ts, which no admin call overrides; take it out of the file and deploy to remove it.",
  },
  "rules-invalid": {
    status: 500,
    detail:
      "the server's src/games.ts, src/ledger.ts, src/deals.ts, src/world/saves.ts, src/world/access.ts, src/world/items.ts or src/world/stops.ts breaks a rule the server keeps (its log names which); fix it and deploy again.",
  },
  "replay-needs-inputs": {
    status: 400,
    detail: "this game is scored by replaying its inputs against the server's seed, and the run carried none; send them.",
  },
  "run-not-started": {
    status: 422,
    detail:
      "this game replays a seed the server issues, and the run id isn't one it issued in the last 30 minutes or was already sent (each run id is replayed once, scored or refused); start each run with startRun and send its runId.",
  },
  "score-missing": {
    status: 400,
    detail: "this game takes the page's score and the run carried none; send the score.",
  },
  "score-out-of-bounds": {
    status: 422,
    detail: "the run's score is negative, not a whole number or above the most one run can make.",
  },
  "too-many-runs": {
    status: 429,
    detail: "this player has sent more runs this minute than the game allows; the run can be sent again in a minute.",
  },
  "daily-gain-exceeded": {
    status: 422,
    detail: "the run would take this player past the most the game lets anyone gain in 24 hours; it frees up hour by hour.",
  },
  "save-too-large": {
    status: 413,
    detail: "the save is larger than the server keeps per slot; keep less in it.",
  },
  "save-implausible": {
    status: 422,
    detail:
      "the save breaks the world's checks in src/world/saves.ts (reason says which), so the server keeps the save it had; load the slot again and play on from it.",
  },
  "save-behind": {
    status: 409,
    detail:
      "the slot holds a newer save than the one this page's progress grew from (another device or tab saved it, or a backup put it back), so the server keeps that one; load the slot again and play on from it.",
  },
  "too-many-slots": {
    status: 422,
    detail: "this player already keeps the most save slots the server allows (MOST_SAVE_SLOTS in src/core/keeper.ts); save into a slot already in use.",
  },
  "rate-limited": {
    status: 429,
    detail: "this address sent more requests than the server serves in a short while; wait a few seconds and try again.",
  },
  "player-rate-limited": {
    status: 429,
    detail: "this player sent more requests than the server serves one player in a short while; wait a few seconds and try again.",
  },
  "origin-unset": {
    status: 500,
    detail:
      "the server's WORLD_ORIGIN is missing or not an exact origin; set it to the world's page origin, https://<address>.<world host>, with no trailing slash or path, and deploy again.",
  },
  "secret-unset": {
    status: 500,
    detail:
      "the server's NONCE_SECRET is missing or shorter than 32 characters; set a long random one (`npx wrangler secret put NONCE_SECRET` on Cloudflare, the app's environment on Node) and deploy again.",
  },
  "server-fault": {
    status: 500,
    detail: "the server failed while working the request out; its log says why.",
  },
} as const satisfies Record<string, { status: number; detail: string }>;

export type RefusalCode = keyof typeof REFUSALS;

export interface Refused {
  refused: RefusalCode;
  field?: string;
  // the world's own sentence for a save its checks turned down
  reason?: string;
}

export const refuse = (code: RefusalCode, field?: string): Refused => (field ? { refused: code, field } : { refused: code });

export const isRefused = (value: unknown): value is Refused => typeof value === "object" && value !== null && "refused" in value;
