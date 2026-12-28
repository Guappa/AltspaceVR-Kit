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

export interface ItemsRecord {
  readonly held: Holdings;
  // the last ask of each player the host served, the latest at the end
  readonly served: readonly ServedAsk[];
}

// the two together stay under the app's limit for one space-state value (the SDK's scene-api page, Limits)
export const HELD_BYTES = 11_000;
const SERVED_BYTES = 4000;
export const DETAILS_BYTES = 200;
const REFUSED_CHARACTERS = 200;

const packAsk = ({ by, visit, number, action, details, refused }: ServedAsk): unknown[] => [
  by,
  visit,
  number,
  action,
  details,
  refused,
];

export const packItems = ({ held, served }: ItemsRecord): object => ({ held: packHoldings(held), served: served.map(packAsk) });

// the record travels as text inside a value, so its quotes count twice
const bytesOf = (packed: object): number => jsonBytes(JSON.stringify(packed));
export const heldBytes = (held: Holdings): number => bytesOf(packHoldings(held));

export function readItemRequest({ visit, number, action, details }: Record<string, unknown>): ItemRequest | null {
  if (!isCount(visit) || !isCount(number) || typeof action !== "string" || !isPlainObject(details)) return null;
  return jsonBytes(details) <= DETAILS_BYTES ? { visit, number, action, details } : null;
}

function readAsk(packed: unknown): ServedAsk | null {
  if (!Array.isArray(packed)) return null;
  const [by, visit, number, action, details, refused] = packed as unknown[];
  const request = readItemRequest({ visit, number, action, details });
  if (!request || typeof by !== "string" || (refused !== null && typeof refused !== "string")) return null;
  return { by, ...request, refused };
}

export function readItems(stored: unknown): ItemsRecord | null {
  if (!isPlainObject(stored) || !Array.isArray(stored.served)) return null;
  const held = readHoldings(stored.held);
  return held && { held, served: stored.served.map(readAsk).filter((ask) => ask !== null) };
}

export const servedOf = (record: ItemsRecord, uid: string | undefined): ServedAsk | undefined =>
  record.served.find(({ by }) => by === uid);

export const isServed = (request: ItemRequest, last: ItemRequest | undefined): boolean =>
  last !== undefined && (request.visit < last.visit || (request.visit === last.visit && request.number <= last.number));

export function withServed(record: ItemsRecord, ask: ServedAsk, held: Holdings): ItemsRecord {
  const refused = ask.refused?.slice(0, REFUSED_CHARACTERS) ?? null;
  let served = [...record.served.filter(({ by }) => by !== ask.by), { ...ask, refused }];
  // an old answer has long reached its player, and dropping it keeps players who left from filling the record
  while (served.length > 1 && bytesOf(served.map(packAsk)) > SERVED_BYTES) served = served.slice(1);
  return { held, served };
}
