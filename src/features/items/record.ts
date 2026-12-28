import { isCount } from "../../math/readers.ts";
import { jsonBytes } from "../../sdk/oneShots.ts";
import { isPlainObject } from "../../sdk/stateKeys.ts";
import { type Holdings, packHoldings, readHoldings } from "./holdings.ts";

export interface ItemRequest {
  // when the asking page loaded and its count of asks, so one served is never served again
  readonly visit: number;
  readonly number: number;
  readonly action: string;
  readonly details: Readonly<Record<string, unknown>>;
}

export interface ServedAsk extends ItemRequest {
  readonly by: string;
  readonly refused: string | null;
}

export interface LastServed {
  readonly by: string;
  readonly visit: number;
  readonly number: number;
  readonly refused: boolean;
}

export interface ItemsRecord {
  readonly held: Holdings;
  // how far each player's asks are served, the latest player at the end; one served is never served again
  readonly last: readonly LastServed[];
  // the latest asks in full, for pages to hear what was done; several, as quick writes reach a page as one
  readonly recent: readonly ServedAsk[];
}

// the three together stay under the app's limit for one space-state value (the SDK's scene-api page, Limits)
export const HELD_BYTES = 10_500;
const LAST_BYTES = 2500;
const RECENT_BYTES = 2500;
export const DETAILS_BYTES = 200;
const ACTION_CHARACTERS = 64;
const REFUSED_CHARACTERS = 200;

const packLast = ({ by, visit, number, refused }: LastServed): unknown[] => [by, visit, number, refused ? 1 : 0];
const packAsk = ({ by, visit, number, action, details, refused }: ServedAsk): unknown[] => [
  by,
  visit,
  number,
  action,
  details,
  refused,
];

export const packItems = ({ held, last, recent }: ItemsRecord): object => ({
  held: packHoldings(held),
  last: last.map(packLast),
  recent: recent.map(packAsk),
});

// the record travels as text inside a value, so its quotes count twice
const bytesOf = (packed: object): number => jsonBytes(JSON.stringify(packed));
export const heldBytes = (held: Holdings): number => bytesOf(packHoldings(held));

export function readItemRequest({ visit, number, action, details }: Record<string, unknown>): ItemRequest | null {
  if (
    !isCount(visit) ||
    !isCount(number) ||
    typeof action !== "string" ||
    action.length > ACTION_CHARACTERS ||
    !isPlainObject(details)
  )
    return null;
  return jsonBytes(details) <= DETAILS_BYTES ? { visit, number, action, details } : null;
}

function readAsk(packed: unknown): ServedAsk | null {
  if (!Array.isArray(packed)) return null;
  const [by, visit, number, action, details, refused] = packed as unknown[];
  const request = readItemRequest({ visit, number, action, details });
  if (!request || typeof by !== "string" || (refused !== null && typeof refused !== "string")) return null;
  return { by, ...request, refused };
}

function readLast(packed: unknown): LastServed | null {
  if (!Array.isArray(packed)) return null;
  const [by, visit, number, refused] = packed as unknown[];
  if (typeof by !== "string" || !isCount(visit) || !isCount(number)) return null;
  return { by, visit, number, refused: refused === 1 };
}

export function readItems(stored: unknown): ItemsRecord | null {
  if (!isPlainObject(stored) || !Array.isArray(stored.last) || !Array.isArray(stored.recent)) return null;
  const held = readHoldings(stored.held);
  if (!held) return null;
  return {
    held,
    last: stored.last.map(readLast).filter((entry) => entry !== null),
    recent: stored.recent.map(readAsk).filter((ask) => ask !== null),
  };
}

type AskNumber = Pick<ItemRequest, "visit" | "number">;

export const lastOf = (record: ItemsRecord, uid: string | undefined): LastServed | undefined =>
  record.last.find(({ by }) => by === uid);

export const isSameAsk = (left: AskNumber, right: AskNumber): boolean =>
  left.visit === right.visit && left.number === right.number;

export const isServed = (request: AskNumber, last: AskNumber | undefined): boolean =>
  last !== undefined && (request.visit < last.visit || (request.visit === last.visit && request.number <= last.number));

function newestWithin<Entry>(entries: readonly Entry[], pack: (entry: Entry) => unknown[], mostBytes: number): Entry[] {
  let kept = [...entries];
  while (bytesOf(kept.map(pack)) > mostBytes) kept = kept.slice(1);
  return kept;
}

export const withLast = (record: ItemsRecord, entry: LastServed): ItemsRecord => ({
  ...record,
  last: newestWithin([...record.last.filter(({ by }) => by !== entry.by), entry], packLast, LAST_BYTES),
});

export function withServed(record: ItemsRecord, ask: ServedAsk, held: Holdings): ItemsRecord {
  const { by, visit, number } = ask;
  const refused = ask.refused?.slice(0, REFUSED_CHARACTERS) ?? null;
  return {
    ...withLast(record, { by, visit, number, refused: refused !== null }),
    held,
    recent: newestWithin([...record.recent, { ...ask, refused }], packAsk, RECENT_BYTES),
  };
}
