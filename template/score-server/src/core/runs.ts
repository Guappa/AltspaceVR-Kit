import { BOARD_SIZE, isShown } from "./board.ts";
import { isRefused, type Refused, refuse } from "./refusals.ts";

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
// the day's gain counts the last 24 hours by the hour, so no clock time hands out a fresh allowance
const HOURS_PER_DAY = 24;
// a page retries a run within minutes, so the newest few hundred ids per player per game are enough to count each once
const REMEMBERED_RUNS = 500;

export interface Bounds {
  maxScorePerRun: number;
  maxRunsPerMinute: number;
  maxGainPerDay: number;
}

export interface GameDefinition {
  bounds: Bounds;
  // "best" ranks a player by their best run, "total" by everything they have scored
  ranking: "best" | "total";
  // the most rows of the board a read answers, 1 to 100, all by default; a page showing ten doesn't stop a caller asking for more
  shown?: number;
  // a deterministic game's own scoring against the seed the server issued, whose result wins over the page's score
  replay?(seed: string, inputs: readonly unknown[]): number;
}

export interface RunClaim {
  runId: string;
  score?: number;
  // the seed the server issued with the run id, never one the page sends
  seed?: string;
  inputs?: readonly unknown[];
}

export interface PlayerRecord {
  name: string;
  best: number;
  total: number;
  gains: Array<[hour: number, gained: number]>;
  recentRunsAt: number[];
  counted: Array<[runId: string, score: number]>;
}

export interface RunCounted {
  score: number;
  duplicate: boolean;
  record: PlayerRecord;
}

export const emptyRecord = (name: string): PlayerRecord => ({
  name,
  best: 0,
  total: 0,
  gains: [],
  recentRunsAt: [],
  counted: [],
});

export const countedBefore = (record: PlayerRecord, runId: string): number | null =>
  record.counted.find(([counted]) => counted === runId)?.[1] ?? null;

const recentGains = (record: PlayerRecord, hour: number): PlayerRecord["gains"] =>
  record.gains.filter(([at]) => hour - at < HOURS_PER_DAY);

function gainedWithin(record: PlayerRecord, now: number, score: number): PlayerRecord["gains"] {
  const hour = Math.floor(now / HOUR_MS);
  const recent = recentGains(record, hour);
  const current = recent.find(([at]) => at === hour);
  return current ? recent.map(([at, gained]): [number, number] => [at, at === hour ? gained + score : gained]) : [...recent, [hour, score]];
}

const gainOf = (gains: PlayerRecord["gains"]): number => gains.reduce((sum, [, gained]) => sum + gained, 0);

// What's wrong with the world's games, for a host to stop on rather than serve them.
export function gamesProblem(games: Readonly<Record<string, GameDefinition>>): string | null {
  for (const [name, definition] of Object.entries(games))
    if (!isShown(definition.shown)) return `game "${name}" in src/games.ts has a shown that isn't a whole number from 1 to ${BOARD_SIZE}`;
  return null;
}

// The record with one more run this minute, or why the minute or the day has no room for one; checked before a replay, so a player past either costs the server nothing.
export function startedRun(definition: GameDefinition, record: PlayerRecord, now: number): PlayerRecord | Refused {
  const { bounds } = definition;
  const recentRunsAt = record.recentRunsAt.filter((at) => now - at < MINUTE_MS);
  if (recentRunsAt.length >= bounds.maxRunsPerMinute) return refuse("too-many-runs");
  if (gainOf(recentGains(record, Math.floor(now / HOUR_MS))) >= bounds.maxGainPerDay) return refuse("daily-gain-exceeded");
  return { ...record, recentRunsAt: [...recentRunsAt, now] };
}

export const rankedScore = (definition: GameDefinition, record: PlayerRecord): number =>
  definition.ranking === "best" ? record.best : record.total;

function scoreOf(definition: GameDefinition, claim: RunClaim): number | Refused {
  if (definition.replay) {
    if (claim.seed === undefined || claim.inputs === undefined) return refuse("replay-needs-inputs");
    return definition.replay(claim.seed, claim.inputs);
  }
  return claim.score ?? refuse("score-missing");
}

// Counts a run once, from the player's own record: a runId already counted answers as before and changes nothing.
export function countRun(definition: GameDefinition, record: PlayerRecord, claim: RunClaim, now: number): RunCounted | Refused {
  const earlier = countedBefore(record, claim.runId);
  if (earlier !== null) return { score: earlier, duplicate: true, record };
  const started = startedRun(definition, record, now);
  if (isRefused(started)) return started;
  const score = scoreOf(definition, claim);
  if (typeof score !== "number") return score;
  const { bounds } = definition;
  if (!Number.isInteger(score) || score < 0 || score > bounds.maxScorePerRun) return refuse("score-out-of-bounds");
  const gains = gainedWithin(record, now, score);
  if (gainOf(gains) > bounds.maxGainPerDay) return refuse("daily-gain-exceeded");
  return {
    score,
    duplicate: false,
    record: {
      ...started,
      best: Math.max(record.best, score),
      total: record.total + score,
      gains,
      counted: [...record.counted, [claim.runId, score] as [string, number]].slice(-REMEMBERED_RUNS),
    },
  };
}
