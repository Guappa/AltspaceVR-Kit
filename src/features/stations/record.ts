import { isCount } from "../../math/readers.ts";

export type StationPhase = "idle" | "playing" | "over";

// one machine as the host keeps it: the run counts up on every claim, so a request names the run it means
export interface StationRecord {
  run: number;
  phase: StationPhase;
  player: string | null;
  seed: string;
  score: number;
}

export type StationWant = "claim" | "again" | "leave" | "over";

export interface StationRequest {
  station: number;
  want: StationWant;
  run: number;
  seed?: string;
  score?: number;
}

const PHASES: readonly StationPhase[] = ["idle", "playing", "over"];
const WANTS: readonly StationWant[] = ["claim", "again", "leave", "over"];
const SEED_LENGTH_LIMIT = 64;
const PLAYER_LENGTH_LIMIT = 128;

export const idleStation = (run = 0, seed = ""): StationRecord => ({ run, phase: "idle", player: null, seed, score: 0 });

const isSeed = (value: unknown): value is string =>
  typeof value === "string" && value.length > 0 && value.length <= SEED_LENGTH_LIMIT;

export function readStationRecord(value: unknown): StationRecord | null {
  if (value === null || typeof value !== "object") return null;
  const { run, phase, player, seed, score } = value as Record<string, unknown>;
  if (!isCount(run) || !PHASES.includes(phase as StationPhase) || !isCount(score)) return null;
  if (typeof seed !== "string" || seed.length > SEED_LENGTH_LIMIT) return null;
  const playerOk = typeof player === "string" && player.length > 0 && player.length <= PLAYER_LENGTH_LIMIT;
  // an idle machine has no player; space state drops a null leaf, so an idle record may arrive without one
  if (phase === "idle") return { run, phase, player: null, seed, score };
  return playerOk ? { run, phase: phase as StationPhase, player, seed, score } : null;
}

export function readStationRequest(message: Record<string, unknown>, stations: number): StationRequest | null {
  const { station, want, run, seed, score } = message;
  if (!isCount(station) || station >= stations || !WANTS.includes(want as StationWant) || !isCount(run)) return null;
  const request: StationRequest = { station, want: want as StationWant, run };
  if ((want === "claim" || want === "again") && !isSeed(seed)) return null;
  if (isSeed(seed)) request.seed = seed;
  if (want === "over" && !isCount(score)) return null;
  if (isCount(score)) request.score = score;
  return request;
}

// whether the record already shows what the request asked for, or the host's refusal, so the page stops sending it
export function stationAnswered(
  request: StationRequest,
  record: StationRecord,
  me: string | undefined,
  holdsAnother: boolean,
): boolean {
  if (request.want === "claim" && holdsAnother) return true;
  if (request.want === "claim" || request.want === "again") return record.run >= request.run;
  if (request.want === "leave") return record.run !== request.run || record.phase === "idle" || record.player !== me;
  return record.run !== request.run || record.phase !== "playing";
}
