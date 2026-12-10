import { type DeterministicGame, runEnded, type TimedInput } from "./game.ts";

// A run's inputs as sent: each [tick, input] in tick order, or null when any entry could not have come from a page.
export function readTimedInputs<State, Input>(
  game: DeterministicGame<State, Input>,
  entries: readonly unknown[],
): TimedInput<Input>[] | null {
  const read: TimedInput<Input>[] = [];
  let lastTick = 0;
  for (const entry of entries) {
    if (!Array.isArray(entry) || entry.length !== 2) return null;
    const [tick, wire] = entry as unknown[];
    if (!Number.isInteger(tick) || (tick as number) < lastTick || (tick as number) > game.mostTicks) return null;
    const input = game.readInput(wire);
    if (input === null) return null;
    lastTick = tick as number;
    read.push([lastTick, input]);
  }
  return read;
}

function playTo<State, Input>(game: DeterministicGame<State, Input>, state: State, tick: number): void {
  while (game.tick(state) < tick && !runEnded(game, state)) game.step(state);
}

// Plays a run to its end (its own over or the tick cap) as the page does; a run it can't read scores 0.
export function replayRun<State, Input>(
  game: DeterministicGame<State, Input>,
  seed: string,
  entries: readonly unknown[],
): number {
  const inputs = readTimedInputs(game, entries);
  if (inputs === null) return 0;
  const state = game.newGame(seed);
  for (const [tick, input] of inputs) {
    playTo(game, state, tick);
    if (runEnded(game, state)) break;
    game.applyInput(state, input);
  }
  playTo(game, state, game.mostTicks);
  return game.score(state);
}
