// A game every page plays alike: no clock, no Math.random, no trigonometry, so the same seed and inputs give the same state.
export interface DeterministicGame<State, Input> {
  newGame(seed: string): State;
  // one fixed tick; the session calls it at its tick rate, and a replay as fast as it can
  step(state: State): void;
  // whether applyInput would change anything now, so the playing page never records or sends an input the rules refuse
  accepts(state: State, input: Input): boolean;
  // applied between ticks, at the tick the playing page applied it; an input the rules refuse changes nothing
  applyInput(state: State, input: Input): void;
  // plain JSON (numbers, text, lists and records), so it travels in one-shots and loads on any page
  save(state: State): unknown;
  // what arrives from another page is checked: null for anything save could never have made
  load(saved: unknown): State | null;
  hash(state: State): number;
  // ticks played since newGame
  tick(state: State): number;
  readInput(wire: unknown): Input | null;
  over(state: State): boolean;
  score(state: State): number;
  // the most ticks a run plays: every page ends a run there, and a score server replays no further
  readonly mostTicks: number;
}

// an input and the tick it was applied at, as a run records it and a score server replays it
export type TimedInput<Input> = readonly [tick: number, input: Input];

// A run ends at the game's own over or at its tick cap, by the same rule on every page and on a score server.
export const runEnded = <State, Input>(game: DeterministicGame<State, Input>, state: State): boolean =>
  game.over(state) || game.tick(state) >= game.mostTicks;
