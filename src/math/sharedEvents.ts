import { MATH_TEXT } from "./messages.ts";
import { isNumber } from "./readers.ts";

// What a page that arrives with an event under way does: join it in step, sit it out until the next run, or play it from the top on its own.
export type LateJoin = "catch-up" | "wait-for-next" | "from-start";

// A page has no shared clock, so a timed record says whose clock its times are on and when that page sent it.
export interface SentStamp {
  sentBy: string;
  sentAt: number;
}

// a live arrival is moments old, so its sender's clock can be matched to this one; the snapshot read on joining is of unknown age
export type Arrival = "live" | "snapshot";

// `startsAt` is on `sentBy`'s clock; `decidedBy` is the page that timed it, which keeps timing it while present
export interface SharedEventRecord extends SentStamp {
  decidedBy: string;
  startsAt: number;
}

// One run at a start, or a run every `everySeconds` from `epoch`, both on this page's clock, with nothing stored between runs.
export type SharedSchedule = { startsAt: number } | { everySeconds: number; epoch: number };

// an event this few seconds in is one this page heard start a moment late, not one it arrived in the middle of
export const LATE_JOIN_GRACE_SECONDS = 2;

const UID_LENGTH_LIMIT = 128;
const isUid = (value: unknown): value is string =>
  typeof value === "string" && value.length > 0 && value.length <= UID_LENGTH_LIMIT;

export function readSharedEventRecord(value: unknown): SharedEventRecord | null {
  if (value === null || typeof value !== "object") return null;
  const { sentBy, sentAt, decidedBy, startsAt } = value as Record<string, unknown>;
  if (!isUid(sentBy) || !isUid(decidedBy) || !isNumber(sentAt) || !isNumber(startsAt)) return null;
  return { sentBy, sentAt, decidedBy, startsAt };
}

// A start `leadSeconds` from now on this page's clock, timed by this page.
export function newSharedEvent(me: string, localNow: number, leadSeconds: number): SharedEventRecord {
  return { sentBy: me, sentAt: localNow, decidedBy: me, startsAt: localNow + leadSeconds * 1000 };
}

// A record of this page's, on its clock, as a value `store.write` restamps at each try, so a retried write's wait is never read as skew.
export function stampEachSend(record: SharedEventRecord, clock: () => number = Date.now): () => SharedEventRecord {
  return () => ({ ...record, sentAt: clock() });
}

// Milliseconds to add to a record's times to read them on this page's clock; its own echo and the joining snapshot are read as they stand.
export function clockShift(stamp: SentStamp, arrival: Arrival, me: string, localNow: number): number {
  if (arrival === "snapshot" || stamp.sentBy === me) return 0;
  return localNow - stamp.sentAt;
}

// The record with its times on this page's clock, stamped as sent by it now, ready to keep or to pass on in a snapshot.
export function onMyClock(record: SharedEventRecord, arrival: Arrival, me: string, localNow: number): SharedEventRecord {
  const shift = clockShift(record, arrival, me, localNow);
  return { ...record, startsAt: record.startsAt + shift, sentBy: me, sentAt: localNow };
}

function periodMsOf(schedule: { everySeconds: number }): number {
  if (!(schedule.everySeconds > 0)) throw new RangeError(MATH_TEXT.badRepeat(schedule.everySeconds));
  return schedule.everySeconds * 1000;
}

// The start of the run under way or most recently begun; a one-off's own start, even before it comes.
export function runStartAt(schedule: SharedSchedule, now: number): number {
  if ("startsAt" in schedule) return schedule.startsAt;
  const periodMs = periodMsOf(schedule);
  return schedule.epoch + Math.floor((now - schedule.epoch) / periodMs) * periodMs;
}

// The start this page plays the event from, or null when there is nothing left for it to play.
export function sharedEventPlan(
  lastsSeconds: number,
  schedule: SharedSchedule,
  now: number,
  lateJoin: LateJoin,
  graceSeconds = LATE_JOIN_GRACE_SECONDS,
): { startedAt: number; fromTop: boolean } | null {
  const periodMs = "startsAt" in schedule ? null : periodMsOf(schedule);
  if (periodMs !== null && lastsSeconds * 1000 > periodMs)
    throw new RangeError(MATH_TEXT.runsOverlap(lastsSeconds, periodMs / 1000));
  const startedAt = runStartAt(schedule, now);
  const elapsedSeconds = (now - startedAt) / 1000;
  const next = periodMs === null ? null : { startedAt: startedAt + periodMs, fromTop: false };
  if (elapsedSeconds >= lastsSeconds) return next;
  if (elapsedSeconds < graceSeconds || lateJoin === "catch-up") return { startedAt, fromTop: false };
  return lateJoin === "from-start" ? { startedAt: now, fromTop: true } : next;
}
