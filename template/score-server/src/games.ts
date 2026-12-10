import type { GameDefinition } from "./core/runs.ts";
import { type DropAndMergeRules, dropAndMergeGame } from "./kit/features/dropAndMerge/game.ts";
import { replayRun } from "./kit/net/session/replay.ts";

const LIGHTS = 4;
const LONGEST_ECHO = 40;

// FNV-1a over the seed, then xorshift: the same seed gives the same sequence on the page and here.
function seededSequence(seed: string): () => number {
  let state = 2_166_136_261;
  for (const char of seed) state = Math.imul(state ^ char.charCodeAt(0), 16_777_619);
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return state >>> 0;
  };
}

// An example game: the page starts a run with `startRun`, lights the sequence of the seed the server issued with it and
// the player presses it back; the score is how far they got.
function echoLights(seed: string, inputs: readonly unknown[]): number {
  const next = seededSequence(seed);
  let matched = 0;
  for (const input of inputs.slice(0, LONGEST_ECHO)) {
    if (input !== next() % LIGHTS) break;
    matched++;
  }
  return matched;
}

// An example deterministic game: the page plays these same rules on the kit's stations and submits each run's seed and
// drops, and the server plays them again with the kit's own code, copied into src/kit/ at the kit's tag.
export const DROP_AND_MERGE_RULES: DropAndMergeRules = {
  width: 600,
  height: 800,
  sizes: [14, 19, 25, 31, 38, 46, 55, 64, 75, 88, 102].map((radius, index) => ({ radius, score: 2 + index * (index + 3) })),
  dropSizes: 5,
  lineHeight: 680,
  overAfterTicks: 150,
  dropEveryTicks: 24,
  ticksPerSecond: 60,
  gravity: 1500,
};
const DROP_AND_MERGE = dropAndMergeGame(DROP_AND_MERGE_RULES);
// pieces settle within seconds of the last drop; a run past twenty minutes costs a replay more CPU than it is worth
const DROP_AND_MERGE_REPLAY = { settleTicks: 20 * 60, mostTicks: 20 * 60 * 60 };

// Each world lists its own games here; a key is the `game` the page sends.
export const GAMES: Readonly<Record<string, GameDefinition>> = {
  "echo-lights": {
    bounds: { maxScorePerRun: LONGEST_ECHO, maxRunsPerMinute: 6, maxGainPerDay: 2_000 },
    ranking: "best",
    replay: echoLights,
  },
  "drop-and-merge": {
    bounds: { maxScorePerRun: 200_000, maxRunsPerMinute: 4, maxGainPerDay: 2_000_000 },
    ranking: "best",
    replay: (seed, inputs) => replayRun(DROP_AND_MERGE, seed, inputs, DROP_AND_MERGE_REPLAY),
  },
};
