import type { RoomBuilds } from "../../net/builds.ts";
import { guardOwned, type OwnedKey } from "../../net/owned.ts";
import { wireRequests } from "../../net/requests.ts";
import type { HostedRoom } from "../../net/room.ts";
import { phaseElapsed } from "../../net/snapshotLink.ts";
import type { Store } from "../../sdk/store.ts";
import { TEXT } from "../../text.ts";
import { hostTable, type TableHosting } from "./host.ts";
import { readTableRecord, readTableRequest, storedTable, type TableRecord, type TableRequest, tableAnswered } from "./record.ts";
import { TABLE_RULES, type TableGame, type TableRules, type TableTurns, tableTurns } from "./turns.ts";

export interface TableOptions<State, Action> {
  // the space-state key; table t keeps its record, host, alive stamp and nearby players under `${path}.${t}`
  path: string;
  // the one-shot tag; table t's requests travel as `${tag}:${t}:ask` and its host's beat as `${tag}:${t}:beat`
  tag: string;
  count: number;
  seats: number;
  game: TableGame<State, Action>;
  rules?: Partial<Omit<TableRules, "seats">>;
  // whether this page's player stands near the table (a zone round it, from `presence`), which lets them host it
  near?(table: number): boolean;
  aliveEverySeconds?: number;
}

export interface TableView<State> {
  table: number;
  host: string | null;
  seats: readonly (string | null)[];
  actor: number | null;
  // an action names the move it follows, so one sent again after it was served is turned down
  move: number;
  turn: number;
  state: State;
  mySeat: number | null;
  myTurn: boolean;
  // what is left of the turn by the host's clock, counted on this page's; null with no turn running or before a beat
  secondsLeft: number | null;
}

export interface Tables<State, Action> {
  sit(table: number, seat: number): void;
  stand(table: number): void;
  // sent only on this player's turn, so a press out of turn never reaches the host
  act(table: number, action: Action): boolean;
  view(table: number): TableView<State>;
  // the tables this page hosts
  hosted(): number[];
}

const FEATURE = "Table";
const TICK_MS = 500;
const BEAT_MS = 1000;
// ticks this far apart mean this page was stalled, so it waits for the election before acting on a deadline it slept through
const STALLED_MS = 3000;
const IDLE_PHASE = "idle";
const turnPhase = (turn: number): string => `turn:${turn}`;

interface Local {
  hosting: TableHosting;
  key: OwnedKey;
  near: Set<string>;
  nearHere: boolean;
  // when the host's clock for a turn started, in this page's ms
  clock: { turn: number; startedAt: number };
  beatAt: number;
}

// Seats, turns and a deadline per table, each table hosted by one of its own players and handed over when they stall.
export async function wireTables<State, Action>(
  scene: BS.Scene,
  store: Store,
  world: HostedRoom,
  builds: RoomBuilds,
  options: TableOptions<State, Action>,
): Promise<Tables<State, Action>> {
  const rules: TableRules = { ...TABLE_RULES, ...options.rules, seats: options.seats };
  const turns: TableTurns<State, Action> = tableTurns(options.game, rules);
  const tables = [...Array(options.count).keys()];
  const records: TableRecord<State>[] = tables.map(() => turns.empty());
  const locals: Local[] = [];
  const pathOf = (table: number): string => `${options.path}.${table}`;
  const read = (value: unknown): TableRecord<State> =>
    readTableRecord(value, options.seats, options.game.readState) ?? turns.empty();

  // seated players first, in seat order, then players standing near, so a table's host is someone at it
  const candidates = (table: number): string[] => {
    const present = world.room();
    const seated = records[table]!.seats.filter((uid): uid is string => uid !== null && present.has(uid));
    const near = [...(locals[table]?.near ?? [])].filter((uid) => present.has(uid) && !seated.includes(uid)).sort();
    return [...seated, ...near];
  };

  for (const table of tables) {
    const recordPath = `${pathOf(table)}.record`;
    const nearPath = `${pathOf(table)}.near`;
    records[table] = read(await store.read(recordPath, FEATURE));
    const readNear = (value: unknown): Set<string> =>
      new Set(
        value !== null && typeof value === "object"
          ? Object.entries(value).flatMap(([uid, flag]) => (flag === true ? [uid] : []))
          : [],
      );
    const near = readNear(await store.read(nearPath, FEATURE));
    const resetTable = async (): Promise<void> => {
      records[table] = turns.empty();
      await store.write(recordPath, storedTable(records[table]!), FEATURE);
    };
    const hosting = await hostTable(scene, store, world, builds, {
      table,
      path: pathOf(table),
      tag: `${options.tag}:${table}:beat`,
      candidates: () => candidates(table),
      resetTable,
      aliveEverySeconds: options.aliveEverySeconds,
    });
    const key: OwnedKey = { path: recordPath, feature: FEATURE, current: () => storedTable(records[table]!) };
    locals[table] = { hosting, key, near, nearHere: false, clock: { turn: -1, startedAt: Date.now() }, beatAt: 0 };
    store.watch(recordPath, (value) => {
      // the host's own record is the newest; an echo of an older write of its own would only turn it back
      if (hosting.room.isHost()) return;
      records[table] = read(value);
      hosting.candidatesChanged();
    });
    store.watch(nearPath, (value) => {
      locals[table]!.near = readNear(value);
      hosting.candidatesChanged();
    });
    hosting.candidatesChanged();
  }

  const owned = tables.map((table) => guardOwned(store, locals[table]!.hosting.room, [locals[table]!.key]));
  const apply = (table: number, next: TableRecord<State>): void => {
    records[table] = next;
    void owned[table]!.write(locals[table]!.key, storedTable(next));
    locals[table]!.hosting.candidatesChanged();
  };

  const requests = tables.map((table) => {
    const { hosting } = locals[table]!;
    const channel = wireRequests(
      scene,
      hosting.room,
      {
        tag: `${options.tag}:${table}:ask`,
        read: (message) => readTableRequest(message, options.seats, options.game.readAction),
        answered: (request) => tableAnswered(request, records[table]!, world.me()),
      },
      { heartbeat: hosting.link },
    );
    channel.serve((request, by) => {
      const next = turns.serve(records[table]!, request, by);
      if (next === null) console.log(TEXT.tables.turnedDown(request.want, table, world.nameOf(by)));
      else apply(table, next);
    });
    return channel;
  });

  // the host's clock for a turn it took over carries on from its predecessor's beat, so a handover gives no extra time
  const turnStartedAt = (table: number, now: number): number => {
    const local = locals[table]!;
    const { turn } = records[table]!;
    if (local.clock.turn !== turn) {
      const heard = phaseElapsed(local.hosting.link.heardPhase(), turnPhase(turn), now);
      local.clock = { turn, startedAt: now - (heard ?? 0) * 1000 };
    }
    return local.clock.startedAt;
  };

  const freeLeavers = (table: number, record: TableRecord<State>): TableRecord<State> => {
    const present = world.room();
    return record.seats.reduce((kept, uid, seat) => {
      if (uid === null || present.has(uid)) return kept;
      console.log(TEXT.tables.left(table, world.nameOf(uid)));
      return turns.free(kept, seat);
    }, record);
  };

  const runOutTurn = (table: number, record: TableRecord<State>, now: number): TableRecord<State> => {
    if (record.actor === null || now - turnStartedAt(table, now) < rules.turnSeconds * 1000) return record;
    const name = world.nameOf(record.seats[record.actor]!);
    const missed = (record.missed[record.actor] ?? 0) + 1;
    console.log(
      missed >= rules.freeAfterMissedTurns
        ? TEXT.tables.stoodUp(table, name, missed)
        : TEXT.tables.timeUp(table, name, rules.turnSeconds),
    );
    return turns.timeUp(record);
  };

  const pruneNear = (table: number): void => {
    const { near } = locals[table]!;
    const present = world.room();
    if ([...near].every((uid) => present.has(uid))) return;
    const kept = Object.fromEntries([...near].filter((uid) => present.has(uid)).map((uid) => [uid, true]));
    void store.write(`${pathOf(table)}.near`, kept, FEATURE);
  };

  const host = (table: number, now: number): void => {
    const local = locals[table]!;
    const before = records[table]!;
    const next = runOutTurn(table, freeLeavers(table, before), now);
    if (next !== before) apply(table, next);
    pruneNear(table);
    if (now - local.beatAt < BEAT_MS) return;
    local.beatAt = now;
    const { actor, turn } = records[table]!;
    const elapsed = actor === null ? 0 : (now - turnStartedAt(table, now)) / 1000;
    local.hosting.link.beat({ id: actor === null ? IDLE_PHASE : turnPhase(turn), elapsedSeconds: elapsed });
  };

  const followNear = (table: number): void => {
    const me = world.me();
    const local = locals[table]!;
    const nearHere = options.near?.(table) ?? false;
    if (!me || world.watchOnly || nearHere === local.nearHere) return;
    local.nearHere = nearHere;
    void store.write(`${pathOf(table)}.near.${me}`, nearHere, FEATURE);
  };

  let tickedAt = Date.now();
  setInterval(() => {
    const now = Date.now();
    const stalled = now - tickedAt > STALLED_MS;
    tickedAt = now;
    for (const table of tables) {
      followNear(table);
      if (!stalled && locals[table]!.hosting.room.isHost()) host(table, now);
    }
  }, TICK_MS);

  const secondsLeft = (table: number, record: TableRecord<State>, now: number): number | null => {
    if (record.actor === null) return null;
    const { hosting } = locals[table]!;
    const elapsed = hosting.room.isHost()
      ? (now - turnStartedAt(table, now)) / 1000
      : phaseElapsed(hosting.link.heardPhase(), turnPhase(record.turn), now);
    return elapsed === null ? null : Math.max(0, rules.turnSeconds - elapsed);
  };

  const mySeat = (table: number): number | null => {
    const me = world.me();
    const seat = me === undefined ? -1 : records[table]!.seats.indexOf(me);
    return seat < 0 ? null : seat;
  };

  const send = (table: number, request: TableRequest<Action>): void => requests[table]!.send(request);

  return {
    sit(table, seat) {
      send(table, { want: "sit", seat, move: records[table]!.move });
    },
    stand(table) {
      const seat = mySeat(table);
      if (seat !== null) send(table, { want: "stand", seat, move: records[table]!.move });
    },
    act(table, action) {
      const record = records[table]!;
      const seat = mySeat(table);
      if (seat === null || record.actor !== seat) return false;
      send(table, { want: "act", seat, move: record.move, action });
      return true;
    },
    view(table) {
      const record = records[table]!;
      const seat = mySeat(table);
      return {
        table,
        host: locals[table]!.hosting.room.host,
        seats: record.seats,
        actor: record.actor,
        move: record.move,
        turn: record.turn,
        state: record.state,
        mySeat: seat,
        myTurn: seat !== null && record.actor === seat,
        secondsLeft: secondsLeft(table, record, Date.now()),
      };
    },
    hosted: () => tables.filter((table) => locals[table]!.hosting.room.isHost()),
  };
}
