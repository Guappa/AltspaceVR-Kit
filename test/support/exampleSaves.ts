import {
  allOf,
  boundedGain,
  numberAt,
  onlyGrows,
  projected,
  type SaveDefinition,
} from "../../template/score-server/src/world/saveRules.ts";

const SEEDS_PER_SECOND = 1;
const MOST_AWAY_MS = 8 * 60 * 60 * 1000;

// The README's example slot, as a world would list it in src/world/saves.ts.
export const EXAMPLE_SAVES: Readonly<Record<string, SaveDefinition>> = {
  garden: {
    check: allOf(
      boundedGain("seeds", { perSecond: SEEDS_PER_SECOND, allowance: 20, mostAwayMs: MOST_AWAY_MS }),
      onlyGrows("harvests"),
    ),
    boards: {
      "garden-harvests": (save) => numberAt(save, "harvests"),
      "garden-seeds": projected("seeds", { perSecond: SEEDS_PER_SECOND, mostAwayMs: MOST_AWAY_MS }),
    },
  },
};
