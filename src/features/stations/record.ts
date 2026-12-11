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

// the run a machine plays as the host says by one-shot, which a page believes only from the host the room knows, as anyone may write a record
export interface StationRun {
  run: number;
  // null while the machine is idle
  player: string | null;
  seed: string;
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
const isPlayer = (value: unknown): value is string =>
  typeof value === "string" && value.length > 0 && value.length <= PLAYER_LENGTH_LIMIT;

export const stationRunOf = (record: StationRecord): StationRun => ({
  run: record.run,
  player: record.phase === "idle" ? null : record.player,
  seed: record.seed,
});

export function readStationRecord(value: unknown): StationRecord | null {
  if (value === null || typeof value !== "object") return null;
  const { run, phase, player, seed, score } = value as Record<string, unknown>;
  if (!isCount(run) || !PHASES.includes(phase as StationPhase) || !isCount(score)) return null;
  if (typeof seed !== "string" || seed.length > SEED_LENGTH_LIMIT) return null;
  // an idle machine has no player; space state drops a null leaf, so an idle record may arrive without one
  if (phase === "idle") return { run, phase, player: null, seed, score };
  return isPlayer(player) ? { run, phase: phase as StationPhase, player, seed, score } : null;
}

export interface StationWord {
  station: number;
  run: StationRun;
  // marks the word sent as the host served the run, so a page hearing it plays from the seed
  start: boolean;
  // counts the host page's changes to the machine within its session; a reloaded page is a new session and counts afresh
  revision: number;
}

export function readStationRun(message: Record<string, unknown>, stations: number): StationWord | null {
  const { station, run, player, seed, start, revision } = message;
  if (!isCount(station) || station >= stations || !isCount(run) || typeof start !== "boolean") return null;
  if (!isCount(revision)) return null;
  if (typeof seed !== "string" || seed.length > SEED_LENGTH_LIMIT) return null;
  if (player !== null && !isPlayer(player)) return null;
  return { station, run: { run, player, seed }, start, revision };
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
  heard: StationRun | null,
  me: string | undefined,
  holdsAnother: boolean,
): boolean {
  if (request.want === "claim" && holdsAnother) return true;
  // a machine idle at the run the press saw, or past it, can take no again; only the host's word says so, as anyone can write a record
  if (request.want === "again" && heard?.player === null && heard.run >= request.run - 1) return true;
  if (request.want === "claim" || request.want === "again") return record.run >= request.run;
  if (request.want === "leave") return record.run !== request.run || record.phase === "idle" || record.player !== me;
  return record.run !== request.run || record.phase !== "playing";
}
