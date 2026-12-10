import { emptyTable, type TableRecord, type TableRequest } from "./record.ts";

export interface TurnResult<State> {
  state: State;
  // false keeps the turn with the same player for another action
  turnEnds: boolean;
}

// a world's game at a table: pure, so whichever page hosts the table computes the same result
export interface TableGame<State, Action> {
  // where a table starts, and where it returns once the last player stands
  fresh(): State;
  readState(value: unknown): State | null;
  readAction(value: unknown): Action | null;
  // null turns the action down
  act(state: State, seat: number, action: Action): TurnResult<State> | null;
  // what the table does for a player whose turn ran out or who left mid-turn; without it the turn just passes on
  timeUp?(state: State, seat: number): State;
}

export interface TableRules {
  seats: number;
  // fewer seated than this and no turn runs
  minPlayers: number;
  turnSeconds: number;
  // a player who lets this many turns in a row run out is stood up, so the table plays on without them
  freeAfterMissedTurns: number;
}

export const TABLE_RULES: Omit<TableRules, "seats"> = { minPlayers: 2, turnSeconds: 30, freeAfterMissedTurns: 3 };

export interface TableTurns<State, Action> {
  empty(): TableRecord<State>;
  // the record a request leads to, or null when the host turns it down
  serve(record: TableRecord<State>, request: TableRequest<Action>, by: string): TableRecord<State> | null;
  // the seat's player left or stood up; on their turn the table acts for them first
  free(record: TableRecord<State>, seat: number): TableRecord<State>;
  timeUp(record: TableRecord<State>): TableRecord<State>;
}

function nextSeat(seats: readonly (string | null)[], after: number): number | null {
  for (let step = 1; step <= seats.length; step++) {
    const seat = (after + step) % seats.length;
    if (seats[seat] !== null) return seat;
  }
  return null;
}

const withMissed = (missed: readonly number[], seat: number, count: number): number[] =>
  missed.map((kept, index) => (index === seat ? count : kept));

// Seated players take turns in seat order; whatever changes the seats or a turn goes through here so every host agrees.
export function tableTurns<State, Action>(game: TableGame<State, Action>, rules: TableRules): TableTurns<State, Action> {
  const seatedCount = (record: TableRecord<State>): number => record.seats.filter((uid) => uid !== null).length;
  const nextMove = (record: TableRecord<State>): TableRecord<State> => ({ ...record, move: record.move + 1 });
  const newTurn = (record: TableRecord<State>, actor: number | null): TableRecord<State> => ({
    ...record,
    actor,
    move: record.move + 1,
    turn: record.turn + 1,
  });
  const settle = (record: TableRecord<State>): TableRecord<State> => {
    const seated = seatedCount(record);
    if (seated === 0) return emptyTable(rules.seats, game.fresh(), record.move + 1, record.turn + 1);
    if (seated < rules.minPlayers) return record.actor === null ? record : newTurn(record, null);
    if (record.actor !== null && record.seats[record.actor] !== null) return record;
    return newTurn(record, nextSeat(record.seats, record.actor ?? rules.seats - 1));
  };
  const passTurn = (record: TableRecord<State>, from: number): TableRecord<State> =>
    settle(seatedCount(record) < rules.minPlayers ? record : newTurn(record, nextSeat(record.seats, from)));
  const actFor = (record: TableRecord<State>, seat: number): State => game.timeUp?.(record.state, seat) ?? record.state;
  const unseat = (record: TableRecord<State>, seat: number): TableRecord<State> => ({
    ...record,
    seats: record.seats.map((uid, index) => (index === seat ? null : uid)),
    missed: withMissed(record.missed, seat, 0),
  });
  const free = (record: TableRecord<State>, seat: number): TableRecord<State> => {
    if (record.actor !== seat) return settle(nextMove(unseat(record, seat)));
    return passTurn(unseat({ ...record, state: actFor(record, seat) }, seat), seat);
  };
  const act = (record: TableRecord<State>, seat: number, action: Action): TableRecord<State> | null => {
    if (record.actor !== seat) return null;
    const result = game.act(record.state, seat, action);
    if (result === null) return null;
    const acted = { ...record, state: result.state, missed: withMissed(record.missed, seat, 0) };
    return result.turnEnds ? passTurn(acted, seat) : nextMove(acted);
  };
  return {
    empty: () => emptyTable(rules.seats, game.fresh()),
    serve(record, request, by) {
      const mine = record.seats.indexOf(by);
      if (request.want === "sit")
        return mine >= 0 || record.seats[request.seat] !== null
          ? null
          : settle(nextMove({ ...record, seats: record.seats.map((uid, seat) => (seat === request.seat ? by : uid)) }));
      if (mine < 0 || mine !== request.seat) return null;
      if (request.want === "stand") return free(record, mine);
      return request.move === record.move && request.action !== undefined ? act(record, mine, request.action) : null;
    },
    free,
    timeUp(record) {
      const seat = record.actor;
      if (seat === null) return record;
      const missed = (record.missed[seat] ?? 0) + 1;
      if (missed >= rules.freeAfterMissedTurns) return free(record, seat);
      return passTurn({ ...record, state: actFor(record, seat), missed: withMissed(record.missed, seat, missed) }, seat);
    },
  };
}
