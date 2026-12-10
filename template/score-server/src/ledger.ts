import type { LedgerRules } from "./core/ledger.ts";

// Play credits only, worth nothing and never bought or cashed out; the server draws each game from its outcome table.
export const LEDGER: LedgerRules = {
  startBalance: 1_000,
  mostBalance: 100_000,
  topUp: { amount: 500, mostPerDay: 2, below: 100 },
  games: {
    "coin-toss": {
      mostStake: 100,
      stakeSeconds: 20,
      outcomes: { heads: { weight: 1, pays: 1.9 }, tails: { weight: 1, pays: 1.9 } },
    },
    "colour-wheel": {
      mostStake: 50,
      stakeSeconds: 30,
      outcomes: { red: { weight: 9, pays: 2 }, blue: { weight: 9, pays: 2 }, gold: { weight: 1, pays: 15 } },
    },
  },
};
