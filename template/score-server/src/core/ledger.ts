import { type RandomBelow, WORD_RANGE } from "../kit/math/random.ts";
import { type Refused, refuse } from "./refusals.ts";

const DAY_MS = 24 * 60 * 60_000;
const NAME = /^[A-Za-z0-9_-]{1,40}$/;
// a round's stake window, so a round started and forgotten still closes within the day
const MOST_STAKE_SECONDS = 24 * 60 * 60;

export interface Outcome {
  // how often it comes up against the game's other outcomes
  weight: number;
  // what a stake on it returns when it comes up, as a multiple of the stake, the stake included
  pays: number;
}

export interface LedgerGame {
  mostStake: number;
  // how long a round takes stakes after its host starts it; it settles only once this has passed
  stakeSeconds: number;
  outcomes: Readonly<Record<string, Outcome>>;
}

// Play credits only: they start at startBalance and change only by capped top-ups, stakes and the server's own draws.
export interface LedgerRules {
  startBalance: number;
  // no balance grows past this, so no player hoards a fortune to show off
  mostBalance: number;
  topUp: {
    amount: number;
    // top-ups in any 24 hours
    mostPerDay: number;
    // a top-up is there only for a balance, open stakes included, below this
    below: number;
  };
  games: Readonly<Record<string, LedgerGame>>;
}

export interface PickOdds {
  pick: string;
  // the share of rounds it comes up in, 0 to 1
  chance: number;
  pays: number;
  // what a stake on it returns on average, as a share of the stake: below 1 loses over time
  returns: number;
}

export interface LedgerAccount {
  balance: number;
  topUpsAt: number[];
}

// "off" where the world gives no top-ups at all
export type TopUpState =
  | "off"
  | {
      amount: number;
      below: number;
      // top-ups left in the last 24 hours
      left: number;
      // when the oldest top-up of the last 24 hours leaves them, so another is free; null while one is free now
      nextAt: number | null;
    };

export interface HeldStake {
  pick: string;
  amount: number;
  // null until the round settles for this player
  paid: number | null;
}

export interface StakeTaken {
  account: LedgerAccount;
  stake: HeldStake;
  duplicate: boolean;
}

const isWhole = (value: number, least: number): boolean => Number.isSafeInteger(value) && value >= least;

const totalWeight = (game: LedgerGame): number => Object.values(game.outcomes).reduce((sum, { weight }) => sum + weight, 0);

export function oddsOf(game: LedgerGame): PickOdds[] {
  const total = totalWeight(game);
  return Object.entries(game.outcomes).map(([pick, { weight, pays }]) => ({
    pick,
    chance: weight / total,
    pays,
    returns: (weight / total) * pays,
  }));
}

function gameProblem(name: string, game: LedgerGame): string | null {
  if (!NAME.test(name)) return `the game name "${name}" must be 1 to 40 letters, digits, - or _`;
  if (!isWhole(game.mostStake, 1)) return `${name}: mostStake must be a whole number of at least 1`;
  if (!isWhole(game.stakeSeconds, 1) || game.stakeSeconds > MOST_STAKE_SECONDS)
    return `${name}: stakeSeconds must be a whole number from 1 to ${MOST_STAKE_SECONDS}`;
  const outcomes = Object.entries(game.outcomes);
  if (outcomes.length < 2) return `${name}: list at least two outcomes, so a stake can lose as well as win`;
  for (const [pick, { weight, pays }] of outcomes) {
    if (!NAME.test(pick)) return `${name}: the outcome "${pick}" must be 1 to 40 letters, digits, - or _`;
    if (!isWhole(weight, 1)) return `${name}.${pick}: weight must be a whole number of at least 1`;
    if (!Number.isFinite(pays) || pays < 0) return `${name}.${pick}: pays must be a number of 0 or more`;
  }
  if (totalWeight(game) > WORD_RANGE)
    return `${name}: the outcomes' weights add up past 2^32, more than the server's draw reaches; scale them down`;
  return null;
}

// What's wrong with a world's ledger rules, for the host to stop on before it serves a single stake.
export function ledgerRulesProblem(rules: LedgerRules): string | null {
  const { startBalance, mostBalance, topUp } = rules;
  if (!isWhole(startBalance, 0) || !isWhole(mostBalance, 1) || startBalance > mostBalance)
    return "startBalance and mostBalance must be whole numbers, with startBalance no more than mostBalance";
  if (!isWhole(topUp.amount, 0) || !isWhole(topUp.mostPerDay, 0) || !isWhole(topUp.below, 0))
    return "topUp's amount, mostPerDay and below must be whole numbers of 0 or more";
  for (const [name, game] of Object.entries(rules.games)) {
    const problem = gameProblem(name, game);
    if (problem) return problem;
  }
  return null;
}

// Picks that pay back a stake or more on average, which a player can stake on over and over to grow their balance.
export const ledgerRulesWarnings = (rules: LedgerRules): string[] =>
  Object.entries(rules.games).flatMap(([name, game]) =>
    oddsOf(game)
      .filter(({ returns }) => returns >= 1)
      .map(
        ({ pick, returns }) =>
          `${name}.${pick}: a stake on it returns ${returns.toFixed(2)} times itself on average, so players gain credits on average by staking on it; set its pays below ${(game.outcomes[pick]!.pays / returns).toFixed(2)}`,
      ),
  );

export const newAccount = (rules: LedgerRules): LedgerAccount => ({ balance: rules.startBalance, topUpsAt: [] });

const topUpsWithin = (account: LedgerAccount, now: number): number[] => account.topUpsAt.filter((at) => now - at < DAY_MS);

export function topUpState(rules: LedgerRules, account: LedgerAccount, now: number): TopUpState {
  const { amount, below, mostPerDay } = rules.topUp;
  if (amount === 0 || mostPerDay === 0) return "off";
  const recent = topUpsWithin(account, now);
  const nextAt = recent.length < mostPerDay ? null : Math.min(...recent) + DAY_MS;
  return { amount, below, left: Math.max(0, mostPerDay - recent.length), nextAt };
}

// `staked` is what the player has on rounds not yet settled, which counts toward the floor as the balance does
export function toppedUp(rules: LedgerRules, account: LedgerAccount, now: number, staked: number): LedgerAccount | Refused {
  const recent = topUpsWithin(account, now);
  if (recent.length >= rules.topUp.mostPerDay) return refuse("top-up-limit");
  if (account.balance + staked >= rules.topUp.below) return refuse("top-up-not-needed");
  return { balance: Math.min(rules.mostBalance, account.balance + rules.topUp.amount), topUpsAt: [...recent, now] };
}

// A stake is taken once per player and round: the same stake again answers as before, a different one is refused.
export function staked(
  game: LedgerGame,
  account: LedgerAccount,
  held: HeldStake | null,
  wanted: { pick: string; amount: number },
): StakeTaken | Refused {
  if (held) {
    if (held.pick !== wanted.pick || held.amount !== wanted.amount) return refuse("stake-differs");
    return { account, stake: held, duplicate: true };
  }
  if (!Object.hasOwn(game.outcomes, wanted.pick)) return refuse("bad-request", "pick");
  if (!isWhole(wanted.amount, 1) || wanted.amount > game.mostStake) return refuse("stake-out-of-bounds");
  if (wanted.amount > account.balance) return refuse("balance-too-low");
  return {
    account: { ...account, balance: account.balance - wanted.amount },
    stake: { pick: wanted.pick, amount: wanted.amount, paid: null },
    duplicate: false,
  };
}

// What a held stake pays against the round's outcome, within the cap; a pick or outcome since taken out of the game refunds it.
export function settled(
  rules: LedgerRules,
  game: LedgerGame,
  account: LedgerAccount,
  stake: HeldStake,
  outcome: string,
): { account: LedgerAccount; paid: number } {
  const played = Object.hasOwn(game.outcomes, outcome) && Object.hasOwn(game.outcomes, stake.pick);
  const won = (): number => (stake.pick === outcome ? Math.floor(stake.amount * game.outcomes[outcome]!.pays) : 0);
  const paid = played ? won() : stake.amount;
  return { account: { ...account, balance: Math.min(rules.mostBalance, account.balance + paid) }, paid };
}

// One outcome by its weight, from the server's own random source: the odds the page shows are the odds drawn.
export function drawOutcome(game: LedgerGame, randomBelow: RandomBelow): string {
  let left = randomBelow(totalWeight(game));
  const outcomes = Object.entries(game.outcomes);
  return (outcomes.find(([, { weight }]) => (left -= weight) < 0) ?? outcomes.at(-1)!)[0];
}
