import { isCount, isNumber } from "../../math/readers.ts";

const ROUND_PHASES = ["waiting", "gathering", "playing", "result"] as const;
export type RoundPhase = (typeof ROUND_PHASES)[number];

export interface Joiner {
  readonly uid: string;
  readonly name: string;
  // players who joined under the same name here are dealt the same role; null for one on their own
  readonly party: string | null;
}

export interface RoundPlayer extends Joiner {
  // 1 and up, dealt at random, for a place, a colour or a label of this player's own
  readonly number: number;
  readonly role: string;
  readonly out: boolean;
}

export interface RoundRecord {
  // counts up with every round, for a world to stamp its own records and requests with
  readonly id: number;
  readonly phase: RoundPhase;
  // the room's clock when the phase began
  readonly since: number;
  // drawn by the host as the round begins; every page draws the same from it
  readonly seed: number;
  // who wants to play, in the order they asked; someone who asks during a round waits here for the next
  readonly joined: readonly Joiner[];
  readonly players: readonly RoundPlayer[];
  // the side that won, null for nobody
  readonly winner: string | null;
}

export type RoundRequest =
  { want: "join"; round: number; party: string | null } | { want: "leave" } | { want: "start"; round: number };

const TEXT_LIMIT = 128;
// what a player typed, cut to what every page's reader takes; blank is no party
export const partyOf = (typed: string | undefined): string | null => typed?.trim().slice(0, TEXT_LIMIT) || null;
export const nameIn = (name: string): string => name.slice(0, TEXT_LIMIT);

export const EMPTY_ROUND: RoundRecord = {
  id: 1,
  phase: "waiting",
  since: 0,
  seed: 0,
  joined: [],
  players: [],
  winner: null,
};

const BOT_UID = "bot:";
// a bot's place in the record of players; a player's own uid from the app never looks like it
export const botUid = (name: string): string => BOT_UID + name;
export const isBotUid = (uid: string): boolean => uid.startsWith(BOT_UID);

const isText = (value: unknown): value is string => typeof value === "string" && value.length <= TEXT_LIMIT;
const fieldsOf = (value: unknown): Record<string, unknown> => (value ?? {}) as Record<string, unknown>;
const isJoiner = (value: unknown): value is Joiner => {
  const { uid, name, party } = fieldsOf(value);
  return isText(uid) && uid !== "" && isText(name) && (party === null || isText(party));
};

export function readRound(value: unknown, roles: ReadonlySet<string>): RoundRecord | null {
  const { id, phase, since, seed, joined, players, winner } = fieldsOf(value);
  const isPlayer = (player: unknown): player is RoundPlayer => {
    const { number, role, out } = fieldsOf(player);
    return isJoiner(player) && isCount(number) && roles.has(role as string) && typeof out === "boolean";
  };
  if (!isCount(id) || !ROUND_PHASES.includes(phase as RoundPhase) || !isNumber(since) || !isCount(seed)) return null;
  if (!Array.isArray(joined) || !joined.every(isJoiner) || !Array.isArray(players) || !players.every(isPlayer)) return null;
  if (winner !== null && !isText(winner)) return null;
  return { id, phase: phase as RoundPhase, since, seed, joined, players, winner };
}

export function readRoundRequest({ want, round, party }: Record<string, unknown>): RoundRequest | null {
  if (want === "leave") return { want };
  if (want === "join") return isCount(round) && (party === null || isText(party)) ? { want, round, party } : null;
  return want === "start" && isCount(round) ? { want, round } : null;
}
