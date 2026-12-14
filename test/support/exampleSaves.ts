import {
  allOf,
  boundedGain,
  numberAt,
  onlyGrows,
  projected,
  type SaveDefinition,
} from "../../template/score-server/src/world/saveRules.ts";

const COINS_PER_SECOND = 1;
const LEVELS_PER_SECOND = 1 / 60;
const MOST_AWAY_MS = 8 * 60 * 60 * 1000;

// The README's example slot, as a world would list it in src/world/saves.ts.
export const EXAMPLE_SAVES: Readonly<Record<string, SaveDefinition>> = {
  progress: {
    check: allOf(
      boundedGain("coins", { perSecond: COINS_PER_SECOND, allowance: 20, mostAwayMs: MOST_AWAY_MS }),
      boundedGain("level", { perSecond: LEVELS_PER_SECOND, allowance: 10, mostAwayMs: MOST_AWAY_MS }),
      onlyGrows("level"),
    ),
    boards: {
      "progress-level": (save) => numberAt(save, "level"),
      "progress-coins": projected("coins", { perSecond: COINS_PER_SECOND, mostAwayMs: MOST_AWAY_MS }),
    },
  },
};
