import { type Refused, refuse } from "./refusals.ts";

const MINUTE_MS = 60_000;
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
  // a deterministic game's own scoring, run on the server, whose result wins over the score the page sends
  replay?(seed: string, inputs: readonly unknown[]): number;
}

export interface RunClaim {
  runId: string;
  score?: number;
  seed?: string;
  inputs?: readonly unknown[];
}

export interface PlayerRecord {
  name: string;
  best: number;
  total: number;
  day: string;
  gainedToday: number;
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
  day: "",
  gainedToday: 0,
  recentRunsAt: [],
  counted: [],
});

const dayOf = (now: number): string => new Date(now).toISOString().slice(0, 10);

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
  const earlier = record.counted.find(([runId]) => runId === claim.runId);
  if (earlier) return { score: earlier[1], duplicate: true, record };
  const score = scoreOf(definition, claim);
  if (typeof score !== "number") return score;
  const { bounds } = definition;
  if (!Number.isInteger(score) || score < 0 || score > bounds.maxScorePerRun) return refuse("score-out-of-bounds");
  const recentRunsAt = record.recentRunsAt.filter((at) => now - at < MINUTE_MS);
  if (recentRunsAt.length >= bounds.maxRunsPerMinute) return refuse("too-many-runs");
  const day = dayOf(now);
  const gainedToday = (record.day === day ? record.gainedToday : 0) + score;
  if (gainedToday > bounds.maxGainPerDay) return refuse("daily-gain-exceeded");
  return {
    score,
    duplicate: false,
    record: {
      ...record,
      best: Math.max(record.best, score),
      total: record.total + score,
      day,
      gainedToday,
      recentRunsAt: [...recentRunsAt, now],
      counted: [...record.counted, [claim.runId, score] as [string, number]].slice(-REMEMBERED_RUNS),
    },
  };
}
