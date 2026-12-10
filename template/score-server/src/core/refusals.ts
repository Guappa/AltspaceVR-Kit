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
    detail: "this game is scored by replaying its seed and inputs, and the run carried neither; send both.",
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
    detail: "the run would take this player past the most the game lets anyone gain in a day.",
  },
  "save-too-large": {
    status: 413,
    detail: "the save is larger than the server keeps per slot; keep less in it.",
  },
  busy: {
    status: 503,
    detail: "the server holds as many unused nonces as it keeps; try again in a few minutes.",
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
