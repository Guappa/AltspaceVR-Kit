import { isCount } from "../../math/readers.ts";

// one table as its host keeps it; `move` counts up on every served action and change of turn, so an action names the move it follows
export interface TableRecord<State> {
  move: number;
  // counts turns, so a deadline belongs to one turn and a new host can pick up its clock
  turn: number;
  seats: readonly (string | null)[];
  // the seat whose turn it is; null while too few sit to play
  actor: number | null;
  // turns each seat let run out in a row
  missed: readonly number[];
  state: State;
}

export type TableWant = "sit" | "stand" | "act";

export interface TableRequest<Action> {
  want: TableWant;
  seat: number;
  move: number;
  action?: Action;
}

const WANTS: readonly TableWant[] = ["sit", "stand", "act"];
const PLAYER_LENGTH_LIMIT = 128;

export const emptyTable = <State>(seats: number, state: State, move = 0, turn = 0): TableRecord<State> => ({
  move,
  turn,
  seats: Array<string | null>(seats).fill(null),
  actor: null,
  missed: Array<number>(seats).fill(0),
  state,
});

const isPlayer = (value: unknown): value is string =>
  typeof value === "string" && value.length > 0 && value.length <= PLAYER_LENGTH_LIMIT;

// space state keeps an object as its leaves and drops a null one, so seats travel keyed by number and an empty seat is absent
export function storedTable<State>(record: TableRecord<State>): Record<string, unknown> {
  const keyed = <Value>(values: readonly Value[], kept: (value: Value) => boolean): Record<string, Value> =>
    Object.fromEntries(values.flatMap((value, seat) => (kept(value) ? [[String(seat), value]] : [])));
  return {
    move: record.move,
    turn: record.turn,
    seated: keyed(record.seats, (uid) => uid !== null),
    ...(record.actor === null ? {} : { actor: record.actor }),
    missed: keyed(record.missed, (count) => count > 0),
    state: record.state,
  };
}

function seatMap<Value>(value: unknown, seats: number, admits: (member: unknown) => member is Value): Map<number, Value> | null {
  if (value === undefined) return new Map();
  if (value === null || typeof value !== "object") return null;
  const entries = Object.entries(value).map(([key, member]) => [Number(key), member] as const);
  if (entries.some(([seat, member]) => !isCount(seat) || seat >= seats || !admits(member))) return null;
  return new Map(entries as [number, Value][]);
}

export function readTableRecord<State>(
  value: unknown,
  seats: number,
  readState: (value: unknown) => State | null,
): TableRecord<State> | null {
  if (value === null || typeof value !== "object") return null;
  const { move, turn, seated, actor, missed, state } = value as Record<string, unknown>;
  if (!isCount(move) || !isCount(turn)) return null;
  const players = seatMap(seated, seats, isPlayer);
  const misses = seatMap(missed, seats, isCount);
  const read = readState(state);
  if (!players || !misses || read === null) return null;
  // a player sits in one seat at most, so a record with them in two was written by hand
  if (new Set(players.values()).size !== players.size) return null;
  if (actor !== undefined && (!isCount(actor) || !players.has(actor))) return null;
  const all = [...Array(seats).keys()];
  return {
    move,
    turn,
    seats: all.map((seat) => players.get(seat) ?? null),
    actor: actor === undefined ? null : actor,
    missed: all.map((seat) => misses.get(seat) ?? 0),
    state: read,
  };
}

export function readTableRequest<Action>(
  message: Record<string, unknown>,
  seats: number,
  readAction: (value: unknown) => Action | null,
): TableRequest<Action> | null {
  const { want, seat, move, action } = message;
  if (!WANTS.includes(want as TableWant) || !isCount(seat) || seat >= seats || !isCount(move)) return null;
  if (want !== "act") return { want: want as TableWant, seat, move };
  const read = readAction(action);
  return read === null ? null : { want, seat, move, action: read };
}

// whether the record already shows what the request asked for, or the host's refusal, so the page stops sending it
export function tableAnswered<State>(
  request: TableRequest<unknown>,
  record: TableRecord<State>,
  me: string | undefined,
): boolean {
  const mine = me === undefined ? -1 : record.seats.indexOf(me);
  if (request.want === "sit") return mine >= 0 || record.seats[request.seat] !== null;
  if (request.want === "stand") return mine < 0;
  return record.move !== request.move || record.actor !== request.seat || mine !== request.seat;
}
