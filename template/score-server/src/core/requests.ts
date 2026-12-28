import { ACTION_CHARACTERS, DETAILS_BYTES } from "../kit/math/items/actions.ts";
import { MOST_ASKS_AT_ONCE } from "../kit/math/items/serverKept.ts";
import { isPlainObject, jsonBytes } from "../kit/math/plainData.ts";
import { isCount } from "../kit/math/readers.ts";
import type { AccessChange } from "./accessStore.ts";
import { isRefused, type Refused, refuse } from "./refusals.ts";
import type { RunClaim } from "./runs.ts";
import { isSaveId, type SaveIdentity } from "./saveIds.ts";

export const SAVE_CAP_BYTES = 64 * 1024;
// a save at its cap plus the token and the field names around it
export const MOST_BODY_BYTES = SAVE_CAP_BYTES + 8 * 1024;
const MOST_INPUTS = 10_000;
const LONGEST_NAME = 32;
const DEFAULT_BOARD_ROWS = 10;
const RUN_ID = /^[A-Za-z0-9_-]{1,64}$/;
export const SLOT = /^[A-Za-z0-9_-]{1,40}$/;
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
  // a label for a board the save feeds, as a run's name is; it decides nothing
  name: string;
  // absent from a page from before saves had ids, whose save replaces whatever is held
  identity?: SaveIdentity;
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
  return { token, game, limit: limit as number };
}

export interface SaveBoardRequest {
  board: string;
  limit: number;
}

export function readSaveBoardRequest(body: unknown): SaveBoardRequest | Refused {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return refuse("bad-request", "body");
  const { board, limit = DEFAULT_BOARD_ROWS } = body as Fields;
  if (typeof board !== "string") return refuse("bad-request", "board");
  if (!Number.isInteger(limit) || (limit as number) < 1) return refuse("bad-request", "limit");
  return { board, limit: limit as number };
}

export function readLoadRequest(body: unknown): LoadRequest | Refused {
  const fields = signed(body);
  if (isRefused(fields)) return fields;
  return matches(fields.slot, SLOT) ? { token: fields.token as string, slot: fields.slot } : refuse("bad-request", "slot");
}

export interface GameRequest extends Signed {
  game: string;
}

export interface DealStartRequest extends GameRequest {
  // one entry a seat: the account the seat is dealt to, or null for a seat nobody holds; checked against the deal
  roster: unknown[];
}

export interface RoundRequest extends GameRequest {
  // a round the server issued, shared by every player staking on it
  roundId: string;
}

export interface StakeRequest extends RoundRequest {
  pick: string;
  amount: number;
}

export interface DealRequest extends GameRequest {
  // a deal the server issued
  dealId: string;
}

export interface SeatRequest extends DealRequest {
  seat: number;
  // how many items the seat should hold in all; left out, the deal's hand or what it holds already
  count?: number;
}

export function readSigned(body: unknown): Signed | Refused {
  const fields = signed(body);
  return isRefused(fields) ? fields : { token: fields.token as string };
}

export function readGameRequest(body: unknown): GameRequest | Refused {
  const fields = signed(body);
  if (isRefused(fields)) return fields;
  return typeof fields.game === "string" ? { token: fields.token as string, game: fields.game } : refuse("bad-request", "game");
}

export function readDealStartRequest(body: unknown): DealStartRequest | Refused {
  const request = readGameRequest(body);
  if (isRefused(request)) return request;
  const { roster } = body as Fields;
  return Array.isArray(roster) ? { ...request, roster } : refuse("bad-request", "roster");
}

// a game's name and the id of one round or deal of it, which the server issued and every player in it shares
function gameAndId(body: unknown, idField: string): { token: string; game: string; id: string } | Refused {
  const request = readGameRequest(body);
  if (isRefused(request)) return request;
  const id = (body as Fields)[idField];
  return matches(id, RUN_ID) ? { ...request, id } : refuse("bad-request", idField);
}

export function readRoundRequest(body: unknown): RoundRequest | Refused {
  const named = gameAndId(body, "roundId");
  return isRefused(named) ? named : { token: named.token, game: named.game, roundId: named.id };
}

export function readStakeRequest(body: unknown): StakeRequest | Refused {
  const round = readRoundRequest(body);
  if (isRefused(round)) return round;
  const { pick, amount } = body as Fields;
  if (typeof pick !== "string") return refuse("bad-request", "pick");
  if (typeof amount !== "number") return refuse("bad-request", "amount");
  return { ...round, pick, amount };
}

export function readDealRequest(body: unknown): DealRequest | Refused {
  const named = gameAndId(body, "dealId");
  return isRefused(named) ? named : { token: named.token, game: named.game, dealId: named.id };
}

export function readSeatRequest(body: unknown): SeatRequest | Refused {
  const deal = readDealRequest(body);
  if (isRefused(deal)) return deal;
  const { seat, count } = body as Fields;
  if (!isCount(seat)) return refuse("bad-request", "seat");
  if (count === undefined) return { ...deal, seat };
  return isCount(count) ? { ...deal, seat, count } : refuse("bad-request", "count");
}

function readSaveIdentity({ saveId, basedOn }: Fields): SaveIdentity | Refused {
  if (!isSaveId(saveId)) return refuse("bad-request", "saveId");
  // empty for a save last written before saves had ids
  if (basedOn !== undefined && basedOn !== null && basedOn !== "" && !isSaveId(basedOn)) return refuse("bad-request", "basedOn");
  return { saveId, basedOn };
}

export function readSaveRequest(body: unknown): SaveRequest | Refused {
  const load = readLoadRequest(body);
  if (isRefused(load)) return load;
  const { data, name, saveId } = body as Fields;
  if (typeof data !== "string") return refuse("bad-request", "data");
  if (new TextEncoder().encode(data).length > SAVE_CAP_BYTES) return refuse("save-too-large");
  const request = { ...load, data, name: typeof name === "string" ? boardName(name) : "" };
  if (saveId === undefined) return request;
  const identity = readSaveIdentity(body as Fields);
  return isRefused(identity) ? identity : { ...request, identity };
}

export interface AccessRequest extends Signed {
  // one list to ask about; left out, every list the player is on
  list?: string;
}

export function readAccessRequest(body: unknown): AccessRequest | Refused {
  const fields = signed(body);
  if (isRefused(fields)) return fields;
  const { token, list } = fields as Fields & Signed;
  if (list === undefined) return { token };
  return typeof list === "string" ? { token, list } : refuse("bad-request", "list");
}

const ACCOUNT = /^[\x21-\x7e]{1,128}$/;
const EVENT_ID = /^[\x21-\x7e]{1,200}$/;
const ACCESS_ACTIONS: ReadonlySet<unknown> = new Set(["add", "remove"]);

export function readAccessChange(body: unknown): AccessChange | Refused {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return refuse("bad-request", "body");
  const { list, account, action, until, eventId } = body as Fields;
  if (typeof list !== "string") return refuse("bad-request", "list");
  if (!matches(account, ACCOUNT)) return refuse("bad-request", "account");
  if (!ACCESS_ACTIONS.has(action)) return refuse("bad-request", "action");
  if (until !== undefined && until !== null && !(Number.isSafeInteger(until) && (until as number) > 0)) return refuse("bad-request", "until");
  if (eventId !== undefined && eventId !== null && !matches(eventId, EVENT_ID)) return refuse("bad-request", "eventId");
  return { list, account, action: action as AccessChange["action"], until: (until as number | undefined) ?? null, eventId: (eventId as string | undefined) ?? null };
}

export interface ItemAskRequest {
  number: number;
  action: string;
  details: Record<string, unknown>;
}

export interface ItemsRequest extends Signed {
  items: string;
  visit: string;
  settled: number;
  asks: ItemAskRequest[];
}

function readItemAsk(value: unknown): ItemAskRequest | null {
  if (!isPlainObject(value)) return null;
  const { number, action, details } = value;
  if (!isCount(number) || typeof action !== "string" || action.length > ACTION_CHARACTERS) return null;
  return isPlainObject(details) && jsonBytes(details) <= DETAILS_BYTES ? { number, action, details } : null;
}

export function readItemsRequest(body: unknown): ItemsRequest | Refused {
  const fields = signed(body);
  if (isRefused(fields)) return fields;
  const { token, items, visit, settled, asks } = fields as Fields & Signed;
  if (typeof items !== "string") return refuse("bad-request", "items");
  if (!matches(visit, RUN_ID)) return refuse("bad-request", "visit");
  if (!isCount(settled)) return refuse("bad-request", "settled");
  if (!Array.isArray(asks) || asks.length > MOST_ASKS_AT_ONCE) return refuse("bad-request", "asks");
  const read = asks.map(readItemAsk).filter((ask) => ask !== null);
  // counted up by one page, so how far they are served says which of them were
  const isInOrder = read.every((ask, index) => ask.number > (read[index - 1]?.number ?? settled));
  return read.length === asks.length && isInOrder ? { token, items, visit, settled, asks: read } : refuse("bad-request", "asks");
}

export interface ForgetRequest {
  account: string;
  // null for everything kept for the account
  items: string | null;
}

export function readForgetRequest(body: unknown): ForgetRequest | Refused {
  if (!isPlainObject(body)) return refuse("bad-request", "body");
  const { account, items = null } = body;
  if (!matches(account, ACCOUNT)) return refuse("bad-request", "account");
  return items === null || typeof items === "string" ? { account, items } : refuse("bad-request", "items");
}

export type CountRequest = [step: string, minutes: number];

export interface StopRequest extends Signed {
  stops: string;
  edition: string;
  counts: CountRequest[];
}

const isCountRequest = (value: unknown): value is CountRequest =>
  Array.isArray(value) && value.length === 2 && typeof value[0] === "string" && isCount(value[1]);

export function readStopRequest(body: unknown): StopRequest | Refused {
  const fields = signed(body);
  if (isRefused(fields)) return fields;
  const { token, stops, edition, counts } = fields as Fields & Signed;
  if (typeof stops !== "string") return refuse("bad-request", "stops");
  if (typeof edition !== "string") return refuse("bad-request", "edition");
  if (!Array.isArray(counts) || counts.length === 0 || !counts.every(isCountRequest)) return refuse("bad-request", "counts");
  return { token, stops, edition, counts };
}

export interface BackupPageRequest {
  table: string;
  after: number;
}

export function readBackupPageRequest(body: unknown): BackupPageRequest | Refused {
  if (typeof body !== "object" || body === null) return refuse("bad-request", "body");
  const { table, after = 0 } = body as Fields;
  if (typeof table !== "string") return refuse("bad-request", "table");
  return Number.isSafeInteger(after) ? { table, after: after as number } : refuse("bad-request", "after");
}

export interface RestoredSave {
  player: string;
  slot: string;
  data: string;
  name: string;
  spare: Record<string, number>;
}

function readRestoredSave(value: unknown): RestoredSave | null {
  if (typeof value !== "object" || value === null) return null;
  const { player, slot, data, name, spare } = value as Fields;
  if (!matches(player, ACCOUNT) || !matches(slot, SLOT) || typeof name !== "string") return null;
  if (typeof data !== "string" || new TextEncoder().encode(data).length > SAVE_CAP_BYTES) return null;
  if (typeof spare !== "object" || spare === null || !Object.values(spare).every(Number.isFinite)) return null;
  return { player, slot, data, name: boardName(name), spare: spare as Record<string, number> };
}

// One broken save turns down the whole request, before any is written.
export function readRestoreRequest(body: unknown): RestoredSave[] | Refused {
  const saves = typeof body === "object" && body !== null ? (body as Fields).saves : null;
  if (!Array.isArray(saves) || saves.length === 0) return refuse("bad-request", "saves");
  const read = saves.map(readRestoredSave);
  const broken = read.indexOf(null);
  return broken < 0 ? (read as RestoredSave[]) : refuse("bad-request", `saves[${broken}]`);
}
