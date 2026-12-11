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
  serial: record.serial + 1,
  decision: record.decision + 1,
  area,
  carry: decision.carry === true,
  resetAt: decision.reset === true ? now : record.resetAt,
});

export const doorwayTravel = <Area extends string>(record: TravelRecord<Area>, open: boolean): TravelRecord<Area> => ({
  ...record,
  serial: record.serial + 1,
  doorwayOpen: open,
});

export interface CarryMoment {
  standing: string | null;
  // the decision this page last weighed, so a decision heard again never carries twice
  weighed: number | null;
  joining: boolean;
  resetNewer: boolean;
}

// standing in no area is a smooth teleport's flight between its exit and entry, so nobody is carried from there
export function carries(record: TravelRecord, moment: CarryMoment): boolean {
  if (moment.standing === null || moment.weighed === record.decision) return false;
  if (moment.resetNewer) return true;
  if (moment.standing === record.area) return false;
  return moment.joining || record.carry;
}
