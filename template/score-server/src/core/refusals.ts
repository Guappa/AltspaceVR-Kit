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
    detail: "the server has no game by that name; add its definition to src/games.ts and deploy.",
  },
  "replay-needs-inputs": {
    status: 400,
    detail: "this game is scored by replaying its inputs against the server's seed, and the run carried none; send them.",
  },
  "run-not-started": {
    status: 422,
    detail:
      "this game replays a seed the server issues, and the run id isn't one it issued in the last 30 minutes or another player already sent it; start each run with startRun and send its runId.",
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
  "too-many-slots": {
    status: 422,
    detail: "this player already keeps the most save slots the server allows (MOST_SAVE_SLOTS in src/core/keeper.ts); save into a slot already in use.",
  },
  "rate-limited": {
    status: 429,
    detail: "this address sent more requests than the server serves in a short while; wait a few seconds and try again.",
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
}

export const refuse = (code: RefusalCode, field?: string): Refused => (field ? { refused: code, field } : { refused: code });

export const isRefused = (value: unknown): value is Refused => typeof value === "object" && value !== null && "refused" in value;
