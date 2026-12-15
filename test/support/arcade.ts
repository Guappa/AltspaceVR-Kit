import { type DropAndMergeRules, type DropAndMergeState, dropAndMergeGame } from "../../src/features/dropAndMerge/game.ts";
import { seededRandom } from "../../src/math/index.ts";
import type { TimedInput } from "../../src/net/index.ts";

// a small container, so a run fills it and ends within a test's few thousand ticks
export const RULES: DropAndMergeRules = {
  width: 240,
  height: 320,
  sizes: [10, 14, 19, 25, 32, 40].map((radius, index) => ({ radius, score: (index + 1) * 5 })),
  dropSizes: 3,
  lineHeight: 260,
  overAfterTicks: 90,
  dropEveryTicks: 20,
  ticksPerSecond: 60,
  gravity: 1500,
  mostTicks: 12_000,
};

export const GAME = dropAndMergeGame(RULES);
export const TICK_MS = 1000 / RULES.ticksPerSecond;

// a player's drops: one every `every` ticks at spots of a seeded random
export function scriptedDrops(seed: number, count: number, every: number, first = 5): TimedInput<number>[] {
  const random = seededRandom(seed);
  return [...Array(count).keys()].map((index) => [first + index * every, Math.floor(random() * RULES.width)] as const);
}

// plays a run's inputs up to a tick, each before its tick's step, as every page applies them
function play(state: DropAndMergeState, inputs: readonly TimedInput<number>[], tick: number, afterStep = (): void => {}): void {
  let next = 0;
  while (state.tick < tick && !state.over) {
    while (next < inputs.length && inputs[next]![0] === state.tick) GAME.applyInput(state, inputs[next++]![1]);
    GAME.step(state);
    afterStep();
  }
}

// plays the drops live, as the player's page does, reading the hash every `hashEvery` ticks
export function playLive(
  seed: string,
  drops: readonly TimedInput<number>[],
  ticks: number,
  hashEvery = 100,
): { state: DropAndMergeState; hashes: number[] } {
  const state = GAME.newGame(seed);
  const hashes: number[] = [];
  play(state, drops, ticks, () => {
    if (state.tick % hashEvery === 0) hashes.push(GAME.hash(state));
  });
  return { state, hashes };
}

// the state a run's inputs lead to at a tick, before that tick's inputs, as every page computes it
export function stateAt(seed: string, inputs: readonly TimedInput<number>[], tick: number): DropAndMergeState {
  const state = GAME.newGame(seed);
  play(state, inputs, tick);
  return state;
}
