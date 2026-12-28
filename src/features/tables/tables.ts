import { untilInRoom } from "../../net/arrival.ts";
import type { RoomBuilds } from "../../net/builds.ts";
import { guardOwned, type OwnedKey, PREDECESSOR_WRITE_MS } from "../../net/owned.ts";
import { wireRequests } from "../../net/requests.ts";
import { CLAIM_MS, type HostedRoom, LEAVE_SETTLE_MS, ROOM_SETTLE_MS } from "../../net/room.ts";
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
  // whether this page's player stands near the table (a zone round it, from `presence`), which lets them host it while nobody sits there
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
  // on the table's host only: a change that awaits (sealing a deal), kept as a move only if nothing moved meanwhile
  hostChange(table: number, change: (view: TableView<State>) => Promise<State | null>): Promise<boolean>;
}

const FEATURE = "Table";
const TICK_MS = 500;
const BEAT_MS = 1000;
// ticks this far apart mean this page was stalled, so it waits for the election before acting on a deadline it slept through
const STALLED_MS = 3000;
// a turn taken over keeps at least this, so its player's press sent to the silent host can still arrive by resend
const TAKEOVER_SECONDS_LEFT = 2;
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
  // seated players this page's room list doesn't show, and since when
  absentSince: Map<string, number>;
}

// Seats, turns and a deadline per table, each table hosted by one of its own players and handed over when they stall.
export async function wireTables<State, Action>(
  scene: BS.Scene,
  store: Store,
  world: HostedRoom,
  builds: RoomBuilds,
  options: TableOptions<State, Action>,
): Promise<Tables<State, Action>> {
  await untilInRoom(scene, store);
  const rules: TableRules = { ...TABLE_RULES, ...options.rules, seats: options.seats };
  const turns: TableTurns<State, Action> = tableTurns(options.game, rules);
  const tables = [...Array(options.count).keys()];
  const records: TableRecord<State>[] = tables.map(() => turns.empty());
  const locals: Local[] = [];
  const pathOf = (table: number): string => `${options.path}.${table}`;
  const read = (value: unknown): TableRecord<State> =>
    readTableRecord(value, options.seats, options.game.readState) ?? turns.empty();
  const loadedAt = Date.now();

  // the seated players in seat order, or with nobody seated the players standing near, so a table's host is someone at it
  const candidates = (table: number): string[] => {
    const present = world.room();
    const seated = records[table]!.seats.filter((uid): uid is string => uid !== null && present.has(uid));
    if (seated.length > 0) return seated;
    return [...(locals[table]?.near ?? [])].filter((uid) => present.has(uid)).sort();
  };

  // one leaf, so a flag written meanwhile by someone else survives; an empty object is how space state drops a key
  const writeNearFlag = (table: number, uid: string, near: boolean): void => {
    void store.write(`${pathOf(table)}.near.${uid}`, near ? true : {}, FEATURE);
  };

  const fromPredecessor = (table: number, value: unknown): boolean => {
    if (Date.now() - locals[table]!.hosting.heldSince() > PREDECESSOR_WRITE_MS) return false;
    const record = readTableRecord(value, options.seats, options.game.readState);
    return record !== null && record.move > records[table]!.move;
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
    const key: OwnedKey = {
      path: recordPath,
      feature: FEATURE,
      current: () => storedTable(records[table]!),
      adopts: (value) => fromPredecessor(table, value),
    };
    locals[table] = {
      hosting,
      key,
      near,
      nearHere: false,
      clock: { turn: -1, startedAt: Date.now() },
      beatAt: 0,
      absentSince: new Map(),
    };
    store.watch(recordPath, (value) => {
      // the host's own record is the newest; an echo of an older write of its own would only turn it back
      if (hosting.room.isHost() && !fromPredecessor(table, value)) return;
      records[table] = read(value);
      hosting.candidatesChanged();
    });
    store.watch(nearPath, (value) => {
      const local = locals[table]!;
      local.near = readNear(value);
      const me = world.me();
      // the host's cleanup rewrites the whole list, so a flag raised or dropped as it ran comes back wrong and goes again
      if (me && !world.watchOnly && local.near.has(me) !== local.nearHere) writeNearFlag(table, me, local.nearHere);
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

  // a turn taken over carries on from the predecessor's last beat: no extra time, and none of its silence charged
  const turnStartedAt = (table: number, now: number): number => {
    const local = locals[table]!;
    const { turn } = records[table]!;
    if (local.clock.turn !== turn) {
      const heard = local.hosting.link.heardPhase();
      const elapsed =
        heard?.id === turnPhase(turn) ? Math.min(heard.elapsedSeconds, rules.turnSeconds - TAKEOVER_SECONDS_LEFT) : 0;
      local.clock = { turn, startedAt: now - Math.max(0, elapsed) * 1000 };
    }
    return local.clock.startedAt;
  };

  // a player missing from the room list only briefly (the list catching up, a reconnect) keeps their seat
  const freeLeavers = (table: number, record: TableRecord<State>, now: number): TableRecord<State> => {
    const present = world.room();
    const { absentSince } = locals[table]!;
    for (const uid of absentSince.keys()) if (present.has(uid) || !record.seats.includes(uid)) absentSince.delete(uid);
    return record.seats.reduce((kept, uid, seat) => {
      if (uid === null || present.has(uid)) return kept;
      const since = absentSince.get(uid) ?? now;
      absentSince.set(uid, since);
      if (now - since < LEAVE_SETTLE_MS) return kept;
      absentSince.delete(uid);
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

  // one write however many leavers, as anyone can write a flag for a made-up player
  const pruneNear = (table: number, now: number): void => {
    // the room list fills in over the first moments, so a player not in it yet may well be near
    if (now - loadedAt < ROOM_SETTLE_MS) return;
    const local = locals[table]!;
    const present = world.room();
    if ([...local.near].every((uid) => present.has(uid))) return;
    local.near = new Set([...local.near].filter((uid) => present.has(uid)));
    void store.write(`${pathOf(table)}.near`, Object.fromEntries([...local.near].map((uid) => [uid, true])), FEATURE);
  };

  const host = (table: number, now: number): void => {
    const local = locals[table]!;
    const before = records[table]!;
    const next = runOutTurn(table, freeLeavers(table, before, now), now);
    if (next !== before) apply(table, next);
    pruneNear(table, now);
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
    writeNearFlag(table, me, nearHere);
  };

  let tickedAt = Date.now();
  // the room's own check after a stall settles who hosts within a claim window, and a table it lost meanwhile runs on a dead clock
  let wokeAt = Number.NEGATIVE_INFINITY;
  setInterval(() => {
    const now = Date.now();
    if (now - tickedAt > STALLED_MS) wokeAt = now;
    tickedAt = now;
    for (const table of tables) {
      followNear(table);
      if (now - wokeAt >= CLAIM_MS && locals[table]!.hosting.room.isHost()) host(table, now);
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

  const view = (table: number): TableView<State> => {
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
  };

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
    view,
    hosted: () => tables.filter((table) => locals[table]!.hosting.room.isHost()),
    async hostChange(table, change) {
      const { room } = locals[table]!.hosting;
      if (!room.isHost()) return false;
      const before = records[table]!;
      const state = await change(view(table));
      if (state === null || records[table] !== before || !room.isHost()) return false;
      apply(table, { ...before, state, move: before.move + 1 });
      return true;
    },
  };
}
