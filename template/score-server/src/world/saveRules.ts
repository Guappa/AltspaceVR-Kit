// Pure save rules both the page and the server run from byte-identical copies with the same kit math pin.

// The server dates a save when it arrives, so after a slow one the next holds more play than the time between the two.
// What a field left unused of the time the server saw pass carries over to its next save, so honest play still fits.
export interface SpareTime {
  // by field, in ms, as kept with the stored save
  readonly before: Readonly<Record<string, number>>;
  // what a rule leaves for the save after this one
  readonly after: Record<string, number>;
}

// null keeps the save; a sentence refuses it, and the server answers that sentence as the refusal's reason. A check that
// calls another passes `spare` on.
export type SaveCheck = (
  previousData: unknown,
  previousSavedAt: number | null,
  nextData: unknown,
  now: number,
  spare?: SpareTime,
) => string | null;

// a board's score from the player's latest kept save as of `now`, so an absent player's total can keep climbing;
// null keeps them off the board
export type BoardScore = (save: unknown, savedAt: number, now: number) => number | null;

export interface SaveDefinition {
  check?: SaveCheck;
  // boards the server ranks from this slot's kept saves, by board name; no page-sent number reaches them
  boards?: Readonly<Record<string, BoardScore>>;
  // the most rows a read of each board answers, by board name, 1 to 100, all by default; a page showing ten doesn't stop a caller asking for more
  shown?: Readonly<Record<string, number>>;
}

export interface Projection {
  // what the field gains each second the player is away
  perSecond: number;
  // the most time away that counts, the same cap the world puts on what it pays for time away
  mostAwayMs: number;
}

export interface GainBound {
  // the most the field may rise for each second of server time since the stored save
  perSecond: number;
  // all the field may start at, in a slot's first save or the first one holding it; later saves get none of it
  allowance: number;
  // the most time away that counts; none for no cap
  mostAwayMs?: number;
}

// the most time a field carries over, and what it starts with, since how long the first save travelled is unknown
export const MOST_SPARE_MS = 60_000;

const REASONS = {
  notNumber: (field: string): string => `${field} is missing or not a number`,
  gainTooFast: (field: string, most: number): string =>
    `${field} rose past ${most}, the most the time since the last save allows`,
  fell: (field: string, before: number): string => `${field} fell below ${before}, and it only grows`,
  outOfRange: (field: string, least: number, most: number): string => `${field} is outside ${least} to ${most}`,
  tooLarge: (most: number): string => `the save is over ${most} bytes as JSON`,
};

const isFiniteNumber = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);

// the value at a dotted path into a save, such as "stats.coins"
export const valueAt = (data: unknown, path: string): unknown =>
  path
    .split(".")
    .reduce<unknown>(
      (value, key) =>
        typeof value === "object" && value !== null && Object.hasOwn(value, key) ? (value as Record<string, unknown>)[key] : undefined,
      data,
    );

export const numberAt = (data: unknown, path: string): number | null => {
  const value = valueAt(data, path);
  return isFiniteNumber(value) ? value : null;
};

// A field's value as it would stand now: what was saved plus what time away earns, capped, without touching the save.
export const projected =
  (field: string, { perSecond, mostAwayMs }: Projection): BoardScore =>
  (save, savedAt, now) => {
    const value = numberAt(save, field);
    return value === null ? null : value + (perSecond * Math.min(Math.max(0, now - savedAt), mostAwayMs)) / 1000;
  };

export const allOf =
  (...checks: SaveCheck[]): SaveCheck =>
  (previousData, previousSavedAt, nextData, now, spare) => {
    for (const check of checks) {
      const reason = check(previousData, previousSavedAt, nextData, now, spare);
      if (reason !== null) return reason;
    }
    return null;
  };

// A number that rises no faster than the server's clock allows, so all its saves together never claim more time than
// passed since the first, plus the minute a field starts with.
export const boundedGain =
  (field: string, { perSecond, allowance, mostAwayMs = Number.POSITIVE_INFINITY }: GainBound): SaveCheck =>
  (previousData, previousSavedAt, nextData, now, spare) => {
    const value = numberAt(nextData, field);
    if (value === null) return REASONS.notNumber(field);
    const before = numberAt(previousData, field) ?? allowance;
    const carried = spare ? (spare.before[field] ?? MOST_SPARE_MS) : 0;
    const usable = previousSavedAt === null ? 0 : Math.min(Math.max(0, now - previousSavedAt), mostAwayMs) + carried;
    const most = before + (perSecond * usable) / 1000;
    if (value > most) return REASONS.gainTooFast(field, Math.floor(most));
    if (spare) {
      const used = perSecond > 0 ? (Math.max(0, value - before) / perSecond) * 1000 : 0;
      const left = previousSavedAt === null ? MOST_SPARE_MS : Math.min(MOST_SPARE_MS, usable - used);
      spare.after[field] = Math.min(left, spare.after[field] ?? MOST_SPARE_MS);
    }
    return null;
  };

// A number that never falls, so an older save sent again can't roll a one-off reward back to claim it twice.
export const onlyGrows =
  (field: string): SaveCheck =>
  (previousData, _previousSavedAt, nextData) => {
    const value = numberAt(nextData, field);
    if (value === null) return REASONS.notNumber(field);
    const before = numberAt(previousData, field);
    return before !== null && value < before ? REASONS.fell(field, before) : null;
  };

export const numberWithin =
  (field: string, least: number, most: number): SaveCheck =>
  (_previousData, _previousSavedAt, nextData) => {
    const value = numberAt(nextData, field);
    return value !== null && value >= least && value <= most ? null : REASONS.outOfRange(field, least, most);
  };

export const mostBytes =
  (most: number): SaveCheck =>
  (_previousData, _previousSavedAt, nextData) =>
    new TextEncoder().encode(JSON.stringify(nextData)).length <= most ? null : REASONS.tooLarge(most);
