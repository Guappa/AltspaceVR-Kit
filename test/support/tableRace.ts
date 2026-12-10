import { isCount } from "../../src/math/readers.ts";
import type { TableGame } from "../../src/features/index.ts";

// a reference table game: each turn adds 1 to 3 to a shared count, and whoever brings it to the goal wins and starts it over
export const RACE_GOAL = 21;

export interface RaceState {
  count: number;
  wins: number;
  // the seat that won last, or -1
  winner: number;
}

export type RaceStep = 1 | 2 | 3;

const fresh = (): RaceState => ({ count: 0, wins: 0, winner: -1 });

const add = (state: RaceState, seat: number, step: number): RaceState => {
  const count = state.count + step;
  return count >= RACE_GOAL ? { count: 0, wins: state.wins + 1, winner: seat } : { ...state, count };
};

export const RACE: TableGame<RaceState, RaceStep> = {
  fresh,
  readState(value) {
    if (value === null || typeof value !== "object") return null;
    const { count, wins, winner } = value as Record<string, unknown>;
    if (!isCount(count) || count >= RACE_GOAL || !isCount(wins) || !Number.isInteger(winner) || (winner as number) < -1)
      return null;
    return { count, wins, winner: winner as number };
  },
  readAction: (value) => (value === 1 || value === 2 || value === 3 ? value : null),
  act: (state, seat, step) => ({ state: add(state, seat, step), turnEnds: true }),
  // a player out of time adds the least, so the count still moves
  timeUp: (state, seat) => add(state, seat, 1),
};
