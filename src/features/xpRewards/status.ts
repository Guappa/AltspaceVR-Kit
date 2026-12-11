import { isCount, isNumber } from "../../math/readers.ts";

export type XpKeyState = "available" | "claimed" | "not_yet" | "unknown" | "none";

// one key the world named, once the app has looked it up; times are UTC text or null
export interface XpKeyStatus {
  state: XpKeyState;
  canEarn: boolean;
  xp: number;
  claimed: number;
  limit: number | null;
  resetsAt: string | null;
  periodEndsAt: string | null;
}

export interface XpWeeklyLimit {
  reached: boolean;
  earned: number;
  max: number;
  remaining: number;
  resetsAt: string | null;
}

// what the local player can still earn here; `keys` is empty until `loaded`
export interface XpStatus {
  loaded: boolean;
  signedIn: boolean;
  xpLimitReached: boolean;
  weeklyLimit: XpWeeklyLimit | null;
  keys: Readonly<Partial<Record<string, XpKeyStatus>>>;
}

export const XP_STATUS_UNREAD: XpStatus = { loaded: false, signedIn: false, xpLimitReached: false, weeklyLimit: null, keys: {} };

const KEY_STATES: readonly XpKeyState[] = ["available", "claimed", "not_yet", "unknown", "none"];

type Fields = Readonly<Record<string, unknown>>;

const fieldsOf = (value: unknown): Fields | null =>
  typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Fields) : null;

const textOrNull = (value: unknown): string | null => (typeof value === "string" ? value : null);

const numberOr = (value: unknown, fallback: number): number => (isNumber(value) ? value : fallback);

function readKey(fields: Fields): XpKeyStatus {
  const state = KEY_STATES.find((known) => known === fields.state) ?? "unknown";
  return {
    state,
    canEarn: fields.canEarn === true,
    xp: numberOr(fields.xp, 0),
    claimed: isCount(fields.claimed) ? fields.claimed : 0,
    limit: isCount(fields.limit) ? fields.limit : null,
    resetsAt: textOrNull(fields.resetsAt),
    periodEndsAt: textOrNull(fields.periodEndsAt),
  };
}

function readWeeklyLimit(fields: Fields | null): XpWeeklyLimit | null {
  if (!fields) return null;
  return {
    reached: fields.reached === true,
    earned: numberOr(fields.earned, 0),
    max: numberOr(fields.max, 0),
    remaining: numberOr(fields.remaining, 0),
    resetsAt: textOrNull(fields.resetsAt),
  };
}

// The app's status as the page may rely on it: anything missing or of the wrong kind reads as "can't earn".
export function readXpStatus(value: unknown): XpStatus | null {
  const fields = fieldsOf(value);
  if (!fields) return null;
  const keys: Record<string, XpKeyStatus> = {};
  for (const [key, entry] of Object.entries(fieldsOf(fields.keys) ?? {})) {
    const entryFields = fieldsOf(entry);
    if (entryFields) keys[key] = readKey(entryFields);
  }
  return {
    loaded: fields.loaded === true,
    signedIn: fields.signedIn === true,
    xpLimitReached: fields.xpLimitReached === true,
    weeklyLimit: readWeeklyLimit(fieldsOf(fields.weeklyLimit)),
    keys,
  };
}
