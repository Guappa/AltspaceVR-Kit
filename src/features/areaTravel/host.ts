import type { TravelRecord } from "./record.ts";

export interface TravelDecision {
  // the moment requires players standing in another area to come along (a round starting there), not only arrivals
  carry?: boolean;
  // the world's owner reset the room: everyone standing in an area goes back to this area's arrival point
  reset?: boolean;
}

export const decidedTravel = <Area extends string>(
  record: TravelRecord<Area>,
  area: Area,
  decision: TravelDecision,
  now: number,
): TravelRecord<Area> => ({
  ...record,
  decision: record.decision + 1,
  area,
  carry: decision.carry === true,
  resetAt: decision.reset === true ? now : 0,
});

export const doorwayTravel = <Area extends string>(record: TravelRecord<Area>, open: boolean): TravelRecord<Area> => ({
  ...record,
  doorwayOpen: open,
});

// a word past its repeat window, or from a tenure a returning host has yet to outrank, places players but carries nobody
export const stateOnly = <Area extends string>(record: TravelRecord<Area>): TravelRecord<Area> => ({
  ...record,
  carry: false,
  resetAt: 0,
});

// A decision is its host's session, as the app vouches for the sender, and that host's own count within it; a record read from space state names no host.
export interface Decided {
  host: string | null;
  record: TravelRecord;
}

// a record from space state matches a word only when it decides the same, so a joiner it carried is not carried again by the word
export function sameDecision(one: Decided, other: Decided): boolean {
  if (one.record.decision !== other.record.decision) return false;
  if (one.host !== null && other.host !== null) return one.host === other.host;
  const [mine, theirs] = [one.record, other.record];
  return mine.area === theirs.area && mine.carry === theirs.carry && mine.resetAt === theirs.resetAt;
}

export interface CarryMoment {
  standing: string | null;
  // whether this page already weighed the decision, so a decision heard again never carries twice
  weighed: boolean;
  joining: boolean;
  resetNewer: boolean;
}

// standing in no area is a smooth teleport's flight between its exit and entry, so nobody is carried from there
export function carries(record: TravelRecord, moment: CarryMoment): boolean {
  if (moment.standing === null || moment.weighed) return false;
  if (moment.resetNewer) return true;
  if (moment.standing === record.area) return false;
  return moment.joining || record.carry;
}
