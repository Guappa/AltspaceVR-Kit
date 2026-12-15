import { isCount, isNumber } from "../math/readers.ts";
import { type Fields, fieldsOf, type ServerAnswer, type ServerLinkOptions, serverLink } from "./serverLink.ts";

export interface PickOdds {
  pick: string;
  // the share of rounds it comes up in, 0 to 1, from the table the server draws from
  chance: number;
  // what a stake on it returns when it comes up, as a multiple of the stake, the stake included
  pays: number;
  // what a stake on it returns on average, as a share of the stake
  returns: number;
}

// "off" where the world gives no top-ups at all
export type TopUp =
  | "off"
  | {
      amount: number;
      // a top-up is there only for a balance, open stakes included, below this
      below: number;
      // top-ups left in the last 24 hours
      left: number;
      // when the next one frees up, in ms since 1970; null while one is free
      nextAt: number | null;
    };

export interface LedgerBalance {
  balance: number;
  topUp: TopUp;
  // every game's odds, to show beside its stakes
  games: Record<string, PickOdds[]>;
}

export interface Stake {
  game: string;
  // a round the server issued to the table's host (`round`), which the host puts in its record for every page
  roundId: string;
  pick: string;
  amount: number;
}

export interface RoundStarted {
  roundId: string;
  // stakes are taken until this, in ms since 1970 by the server's clock, and the round settles from it on
  closesAt: number;
}

export interface StakeTaken {
  balance: number;
  // the server already held this stake, so nothing was taken twice
  duplicate: boolean;
  odds: PickOdds;
}

export interface RoundSettled {
  // the round's outcome, drawn once by the server and the same for every player in the round
  outcome: string;
  paid: number;
  balance: number;
  // the round already paid this player, so nothing was paid twice
  duplicate: boolean;
}

export interface CreditLedger {
  balance(): Promise<ServerAnswer<LedgerBalance>>;
  topUp(): Promise<ServerAnswer<LedgerBalance>>;
  // for the table's host alone: a new round that takes stakes for the game's stakeSeconds
  round(game: string): Promise<ServerAnswer<RoundStarted>>;
  // safe to send again with the same round id: the server takes it once
  stake(stake: Stake): Promise<ServerAnswer<StakeTaken>>;
  // once the round's closesAt has passed; safe to send again: the first settle draws the outcome, every later one answers the same
  settle(game: string, roundId: string): Promise<ServerAnswer<RoundSettled>>;
}

const isShare = (value: unknown): value is number => isNumber(value) && value >= 0;

function readOdds(value: unknown): PickOdds | null {
  const fields = fieldsOf(value);
  if (!fields) return null;
  const { pick, chance, pays, returns } = fields;
  return typeof pick === "string" && isShare(chance) && isShare(pays) && isShare(returns)
    ? { pick, chance, pays, returns }
    : null;
}

function readOddsTables(value: unknown): Record<string, PickOdds[]> | null {
  const fields = fieldsOf(value);
  if (!fields) return null;
  const tables = Object.entries(fields).map(
    ([game, picks]) => [game, Array.isArray(picks) ? picks.map(readOdds) : null] as const,
  );
  const readable = tables.every(([, picks]) => picks?.every((odds) => odds !== null));
  return readable ? (Object.fromEntries(tables) as Record<string, PickOdds[]>) : null;
}

function readBalance(value: Fields): LedgerBalance | null {
  const topUp = fieldsOf(value.topUp);
  const games = readOddsTables(value.games);
  if (!isCount(value.balance) || !games) return null;
  if (value.topUp === "off") return { balance: value.balance, topUp: "off", games };
  const { amount, below, left, nextAt } = topUp ?? {};
  if (!isCount(amount) || !isCount(below) || !isCount(left) || !(nextAt === null || isNumber(nextAt))) return null;
  return { balance: value.balance, topUp: { amount, below, left, nextAt }, games };
}

function readRoundStarted(value: Fields): RoundStarted | null {
  const { roundId, closesAt } = value;
  return typeof roundId === "string" && isCount(closesAt) ? { roundId, closesAt } : null;
}

function readStakeTaken(value: Fields): StakeTaken | null {
  const odds = readOdds(value.odds);
  if (!isCount(value.balance) || typeof value.duplicate !== "boolean" || !odds) return null;
  return { balance: value.balance, duplicate: value.duplicate, odds };
}

function readRoundSettled(value: Fields): RoundSettled | null {
  const { outcome, paid, balance, duplicate } = value;
  if (typeof outcome !== "string" || !isCount(paid) || !isCount(balance) || typeof duplicate !== "boolean") return null;
  return { outcome, paid, balance, duplicate };
}

// A page's play credits, held by the world's score server: the page names stakes, the server keeps every balance.
export function creditLedger(scene: Pick<BS.Scene, "GetRoleToken">, options: ServerLinkOptions): CreditLedger {
  const link = serverLink(scene, options);
  return {
    balance: () => link.read("/ledger/balance", {}, readBalance),
    topUp: () => link.read("/ledger/top-up", {}, readBalance),
    round: (game) => link.read("/ledger/round", { game }, readRoundStarted),
    stake: (stake) => link.read("/ledger/stake", { ...stake }, readStakeTaken),
    settle: (game, roundId) => link.read("/ledger/settle", { game, roundId }, readRoundSettled),
  };
}
