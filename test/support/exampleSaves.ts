import { boundedGain, projected, type SaveDefinition } from "../../template/score-server/src/world/saveRules.ts";

const COINS_PER_SECOND = 1;
const COINS_PER_LEVEL = 10;
const MOST_AWAY_MS = 8 * 60 * 60 * 1000;

const coinsNow = projected("coins", { perSecond: COINS_PER_SECOND, mostAwayMs: MOST_AWAY_MS });
const levelFor = (coins: number): number => Math.floor(coins / COINS_PER_LEVEL);

// The README's example slot, as a world would list it in src/world/saves.ts.
export const EXAMPLE_SAVES: Readonly<Record<string, SaveDefinition>> = {
  progress: {
    check: boundedGain("coins", { perSecond: COINS_PER_SECOND, allowance: 20, mostAwayMs: MOST_AWAY_MS }),
    boards: {
      "progress-level": (save, savedAt, now) => {
        const coins = coinsNow(save, savedAt, now);
        return coins === null ? null : levelFor(coins);
      },
      "progress-coins": coinsNow,
    },
  },
};
