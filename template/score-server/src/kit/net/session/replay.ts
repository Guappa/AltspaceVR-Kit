import type { DeterministicGame, TimedInput } from "./game.ts";

export interface ReplayLimits {
  // ticks played past the last input, so pieces still moving settle before the score is read
  settleTicks: number;
  // the most ticks a replay runs, so a forged run can't hold a server's CPU
  mostTicks: number;
}

// A run's inputs as sent: each [tick, input] in tick order, or null when any entry could not have come from a page.
export function readTimedInputs<State, Input>(
  game: DeterministicGame<State, Input>,
  entries: readonly unknown[],
  mostTicks: number,
): TimedInput<Input>[] | null {
  const read: TimedInput<Input>[] = [];
  let lastTick = 0;
  for (const entry of entries) {
    if (!Array.isArray(entry) || entry.length !== 2) return null;
    const [tick, wire] = entry as unknown[];
    if (!Number.isInteger(tick) || (tick as number) < lastTick || (tick as number) > mostTicks) return null;
    const input = game.readInput(wire);
    if (input === null) return null;
    lastTick = tick as number;
    read.push([lastTick, input]);
  }
  return read;
}

function playTo<State, Input>(game: DeterministicGame<State, Input>, state: State, tick: number): void {
  while (game.tick(state) < tick && !game.over(state)) game.step(state);
}

// Plays a run from its seed and inputs and reads the score, as a score server does; a run it can't read scores 0.
export function replayRun<State, Input>(
  game: DeterministicGame<State, Input>,
  seed: string,
  entries: readonly unknown[],
  limits: ReplayLimits,
): number {
  const inputs = readTimedInputs(game, entries, limits.mostTicks);
  if (inputs === null) return 0;
  const state = game.newGame(seed);
  for (const [tick, input] of inputs) {
    playTo(game, state, tick);
    if (game.over(state)) break;
    game.applyInput(state, input);
  }
  const lastTick = inputs.at(-1)?.[0] ?? 0;
  playTo(game, state, Math.min(limits.mostTicks, lastTick + limits.settleTicks));
  return game.score(state);
}
