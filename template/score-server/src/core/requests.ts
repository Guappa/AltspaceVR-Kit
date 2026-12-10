import { BOARD_SIZE } from "./board.ts";
import { isRefused, type Refused, refuse } from "./refusals.ts";
import type { RunClaim } from "./runs.ts";

export const SAVE_CAP_BYTES = 64 * 1024;
// a save at its cap plus the token and the field names around it
export const MOST_BODY_BYTES = SAVE_CAP_BYTES + 8 * 1024;
const MOST_INPUTS = 10_000;
const LONGEST_NAME = 32;
const DEFAULT_BOARD_ROWS = 10;
const RUN_ID = /^[A-Za-z0-9_-]{1,64}$/;
const SLOT = /^[A-Za-z0-9_-]{1,40}$/;
// control characters, line breaks and bidi overrides, which could reorder or break the board where it is shown
const UNSHOWABLE = /[\p{Cc}\p{Zl}\p{Zp}\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/gu;

export interface Signed {
  token: string;
}

export interface RunRequest extends Signed, Omit<RunClaim, "seed"> {
  game: string;
  // a label for the board, which the page fills from the player's display name; it decides nothing
  name: string;
}

export interface BoardRequest extends Signed {
  game: string;
  limit: number;
}

export interface LoadRequest extends Signed {
  slot: string;
}

export interface SaveRequest extends LoadRequest {
  data: string;
}

type Fields = Record<string, unknown>;

function signed(body: unknown): Fields | Refused {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return refuse("bad-request", "body");
  const fields = body as Fields;
  return typeof fields.token === "string" && fields.token !== "" ? fields : refuse("bad-request", "token");
}

export const boardName = (name: string): string =>
  Array.from(name.replace(UNSHOWABLE, "").trim()).slice(0, LONGEST_NAME).join("");

const matches = (value: unknown, pattern: RegExp): value is string => typeof value === "string" && pattern.test(value);

export function readRunRequest(body: unknown): RunRequest | Refused {
  const fields = signed(body);
  if (isRefused(fields)) return fields;
  const { token, game, runId, score, inputs, name } = fields as Fields & Signed;
  if (typeof game !== "string") return refuse("bad-request", "game");
  if (!matches(runId, RUN_ID)) return refuse("bad-request", "runId");
  if (score !== undefined && typeof score !== "number") return refuse("bad-request", "score");
  if (inputs !== undefined && (!Array.isArray(inputs) || inputs.length > MOST_INPUTS)) return refuse("bad-request", "inputs");
  return { token, game, runId, score, inputs, name: typeof name === "string" ? boardName(name) : "" };
}

export function readBoardRequest(body: unknown): BoardRequest | Refused {
  const fields = signed(body);
  if (isRefused(fields)) return fields;
  const { token, game, limit = DEFAULT_BOARD_ROWS } = fields as Fields & Signed;
  if (typeof game !== "string") return refuse("bad-request", "game");
  if (!Number.isInteger(limit) || (limit as number) < 1) return refuse("bad-request", "limit");
  return { token, game, limit: Math.min(limit as number, BOARD_SIZE) };
}

export function readLoadRequest(body: unknown): LoadRequest | Refused {
  const fields = signed(body);
  if (isRefused(fields)) return fields;
  return matches(fields.slot, SLOT) ? { token: fields.token as string, slot: fields.slot } : refuse("bad-request", "slot");
}

export function readSaveRequest(body: unknown): SaveRequest | Refused {
  const load = readLoadRequest(body);
  if (isRefused(load)) return load;
  const { data } = body as Fields;
  if (typeof data !== "string") return refuse("bad-request", "data");
  if (new TextEncoder().encode(data).length > SAVE_CAP_BYTES) return refuse("save-too-large");
  return { ...load, data };
}
