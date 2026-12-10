import { idleStation, type StationRecord, type StationRequest } from "./record.ts";

export interface StationFreeing {
  // a finished game stays on show this long before the machine frees
  overFreeAfterSeconds: number;
  // the player's page sent nothing (no input, no beat) for this long: a closed app or a headset taken off
  silentFreeAfterSeconds: number;
  // the player stepped out of the world's zone round the machine for this long
  awayFreeAfterSeconds: number;
  // no input for this long while playing frees the machine too; null leaves a player who stops dropping alone
  idleFreeAfterSeconds: number | null;
}

export const STATION_FREEING: StationFreeing = {
  overFreeAfterSeconds: 30,
  silentFreeAfterSeconds: 25,
  awayFreeAfterSeconds: 30,
  idleFreeAfterSeconds: null,
};

const SECOND_MS = 1000;

// The record a request leads to, or null when the host turns it down: each names the run it means, so a repeat is stale.
export function servedRecord(
  record: StationRecord,
  request: StationRequest,
  by: string,
  holdsAnother: boolean,
): StationRecord | null {
  const ownRun = record.player === by && request.run === record.run;
  switch (request.want) {
    case "claim":
      if (record.phase !== "idle" || request.run !== record.run + 1 || holdsAnother || !request.seed) return null;
      return { run: request.run, phase: "playing", player: by, seed: request.seed, score: 0 };
    case "again":
      if (record.player !== by || record.phase === "idle" || request.run !== record.run + 1 || !request.seed) return null;
      return { run: request.run, phase: "playing", player: by, seed: request.seed, score: 0 };
    case "leave":
      return ownRun && record.phase !== "idle" ? idleStation(record.run, record.seed) : null;
    case "over":
      return ownRun && record.phase === "playing" ? { ...record, phase: "over", score: request.score ?? 0 } : null;
  }
}

export interface StationFacts {
  present: boolean;
  silentMs: number;
  overForMs: number;
  idleMs: number;
}

// Whether the host frees a busy machine: its player gone, silent, done long enough or idle past the world's limit.
export function freeingDue(record: StationRecord, facts: StationFacts, freeing: StationFreeing): boolean {
  if (record.phase === "idle") return false;
  if (!facts.present) return true;
  if (record.phase === "over") return facts.overForMs >= freeing.overFreeAfterSeconds * SECOND_MS;
  if (facts.silentMs >= freeing.silentFreeAfterSeconds * SECOND_MS) return true;
  return freeing.idleFreeAfterSeconds !== null && facts.idleMs >= freeing.idleFreeAfterSeconds * SECOND_MS;
}
