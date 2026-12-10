import type { GameDefinition } from "./core/runs.ts";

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

// Each world lists its own games here; a key is the `game` the page sends.
export const GAMES: Readonly<Record<string, GameDefinition>> = {
  "echo-lights": {
    bounds: { maxScorePerRun: LONGEST_ECHO, maxRunsPerMinute: 6, maxGainPerDay: 2_000 },
    ranking: "best",
    replay: echoLights,
  },
};
