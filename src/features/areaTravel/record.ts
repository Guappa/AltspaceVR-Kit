import { isCount, isNumber } from "../../math/readers.ts";

// The room's current area as the host keeps it.
export interface TravelRecord<Area extends string = string> {
  // counts every write, so the next host can tell its predecessor's last record from an older one
  serial: number;
  // the deciding host's own count of its decisions within its session, never carried over from a record or another host
  decision: number;
  area: Area;
  // whether this decision carries players standing in another area, or only moves the spawn point
  carry: boolean;
  // the host's clock when this decision was an owner reset, 0 when not; a reset carries everyone standing in an area back to its arrival
  resetAt: number;
  doorwayOpen: boolean;
}

export const restingTravel = <Area extends string>(area: Area): TravelRecord<Area> => ({
  serial: 0,
  decision: 0,
  area,
  carry: false,
  resetAt: 0,
  doorwayOpen: false,
});

export function readTravelRecord<Area extends string>(value: unknown, areas: ReadonlySet<Area>): TravelRecord<Area> | null {
  if (value === null || typeof value !== "object") return null;
  const { serial, decision, area, carry, resetAt, doorwayOpen } = value as Record<string, unknown>;
  if (!isCount(serial) || !isCount(decision)) return null;
  if (typeof area !== "string" || !areas.has(area as Area)) return null;
  if (typeof carry !== "boolean" || typeof doorwayOpen !== "boolean") return null;
  if (!isNumber(resetAt) || resetAt < 0) return null;
  return { serial, decision, area: area as Area, carry, resetAt, doorwayOpen };
}

// The host's word: its record, and the word's place among the words of the host page that sent it.
export interface TravelWord<Area extends string = string> {
  record: TravelRecord<Area>;
  // counts the host page's own words within its session; a reloaded page is a new session and counts afresh
  revision: number;
}

export function readTravelWord<Area extends string>(
  message: Record<string, unknown>,
  areas: ReadonlySet<Area>,
): TravelWord<Area> | null {
  const record = readTravelRecord(message, areas);
  if (record === null || !isCount(message.revision)) return null;
  return { record, revision: message.revision };
}
