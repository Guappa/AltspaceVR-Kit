import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import {
  readTableRecord,
  storedTable,
  type TableOptions,
  type TableRecord,
  type Tables,
  tableAnswered,
  tableTurns,
  wireTables,
} from "../src/features/index.ts";
import { sameStoredValue } from "../src/sdk/index.ts";
import { arcadeRoom, BUILD, playerOf } from "./support/arcadeRoom.ts";
import { advance, closeRooms, crash, elapsed, type FakePage, join, linesSince, type Network, runAs } from "./support/fakeRoom.ts";
import { RACE, RACE_GOAL, type RaceState, type RaceStep } from "./support/tableRace.ts";

type RaceTables = Tables<RaceState, RaceStep>;
const RULES = { seats: 4, minPlayers: 2, turnSeconds: 6, freeAfterMissedTurns: 2 };

afterEach(closeRooms);

describe("a table's turns", () => {
  const turns = tableTurns(RACE, RULES);
  const seat = (record: TableRecord<RaceState>, at: number, by: string): TableRecord<RaceState> =>
    turns.serve(record, { want: "sit", seat: at, move: record.move }, by)!;
  const step = (record: TableRecord<RaceState>, by: string, size: RaceStep): TableRecord<RaceState> | null =>
    turns.serve(record, { want: "act", seat: record.seats.indexOf(by), move: record.move, action: size }, by);
  const threeSeated = (): TableRecord<RaceState> => seat(seat(seat(turns.empty(), 0, "ann"), 2, "bo"), 3, "cy");

  it("seats one player a seat, starts turns once two sit and frees a seat on standing", () => {
    const one = seat(turns.empty(), 1, "ann");
    assert.equal(one.actor, null, "one player plays nobody");
    assert.equal(turns.serve(one, { want: "sit", seat: 1, move: one.move }, "bo"), null, "a taken seat");
    assert.equal(turns.serve(one, { want: "sit", seat: 2, move: one.move }, "ann"), null, "a second seat");
    const two = seat(one, 3, "bo");
    assert.deepEqual([two.seats, two.actor], [[null, "ann", null, "bo"], 1]);
    const stood = turns.serve(two, { want: "stand", seat: 3, move: two.move }, "bo")!;
    assert.deepEqual([stood.seats, stood.actor], [[null, "ann", null, null], null]);
  });

  it("passes the turn in seat order, round past empty seats, and starts the count over at the goal", () => {
    let record = threeSeated();
    const order: (string | null)[] = [];
    for (let index = 0; index < 4; index++) {
      order.push(record.seats[record.actor!]!);
      record = step(record, record.seats[record.actor!]!, 3)!;
    }
    assert.deepEqual(order, ["ann", "bo", "cy", "ann"]);
    while (record.state.wins === 0) record = step(record, record.seats[record.actor!]!, 3)!;
    assert.deepEqual([record.state.count, record.state.winner], [0, 0], `seat 0 reached ${RACE_GOAL}`);
  });

  it("turns down an action from a player whose turn it isn't, or one naming a move that has passed", () => {
    const record = threeSeated();
    assert.equal(step(record, "bo", 2), null);
    const stale = { want: "act", seat: 0, move: record.move - 1, action: 2 } as const;
    assert.equal(turns.serve(record, stale, "ann"), null);
    assert.ok(tableAnswered(stale, record, "ann"), "a stale action stops resending");
  });

  it("acts for a player whose time ran out, and stands them up after too many in a row", () => {
    const record = threeSeated();
    const once = turns.timeUp(record);
    assert.deepEqual([once.state.count, once.seats[once.actor!], once.missed[0]], [1, "bo", 1]);
    const back = step(step(once, "bo", 1)!, "cy", 1)!;
    const twice = turns.timeUp(back);
    assert.deepEqual([twice.seats[0], twice.seats[twice.actor!], twice.state.count], [null, "bo", 4]);
  });

  it("acts for a player who leaves on their turn, and resets the table once the last one stands", () => {
    const record = threeSeated();
    const left = turns.free(record, 0);
    assert.deepEqual([left.state.count, left.seats[left.actor!]], [1, "bo"]);
    const empty = turns.free(turns.free(left, 2), 3);
    assert.deepEqual([empty.seats.every((uid) => uid === null), empty.state, empty.actor], [true, RACE.fresh(), null]);
    assert.ok(empty.move > record.move, "the move count never goes back, so old actions stay stale");
  });

  it("keeps a record whole through space state's stored form", () => {
    const record = turns.timeUp(threeSeated());
    const stored = storedTable(record);
    assert.deepEqual(readTableRecord(stored, RULES.seats, RACE.readState), record);
    assert.ok(sameStoredValue(stored, JSON.parse(JSON.stringify(stored))));
    assert.equal(readTableRecord({ ...stored, actor: 1 }, RULES.seats, RACE.readState), null, "an actor in an empty seat");
    assert.equal(readTableRecord({ ...stored, seated: { 9: "ann" } }, RULES.seats, RACE.readState), null);
  });
});

interface Room {
  network: Network;
  pages: FakePage[];
  tables: RaceTables[];
  near: Map<string, boolean[]>;
}

async function tableRoom(
  count: number,
  rules: Partial<typeof RULES> = {},
  options: Partial<TableOptions<RaceState, RaceStep>> = {},
): Promise<Room> {
  const network = await arcadeRoom(count);
  const pages = [...Array(count).keys()].map((index) => network.page(playerOf(index).uid));
  const near = new Map<string, boolean[]>();
  const tables: RaceTables[] = [];
  for (const page of pages) tables.push(await wire(page, near, rules, options));
  await advance(1000);
  return { network, pages, tables, near };
}

function wire(
  page: FakePage,
  near: Map<string, boolean[]>,
  rules: Partial<typeof RULES>,
  options: Partial<TableOptions<RaceState, RaceStep>> = {},
): Promise<RaceTables> {
  const { seats, ...turnRules } = { ...RULES, ...rules };
  return runAs(page, () =>
    wireTables(page.scene as unknown as BS.Scene, page.store, page.game, page.builds, {
      path: "lounge.tables",
      tag: "lounge-tables",
      count: 2,
      seats,
      game: RACE,
      rules: turnRules,
      near: (table) => near.get(page.uid)?.[table] ?? false,
      ...options,
    }),
  );
}

const as = <Result>(page: FakePage, work: () => Result): Promise<Result> => runAs(page, work);

async function sitDown(room: Room, table: number, seated: [page: number, seat: number][]): Promise<void> {
  for (const [page, seat] of seated) {
    await as(room.pages[page]!, () => room.tables[page]!.sit(table, seat));
    await advance(1500);
  }
  await advance(2000);
}

const actor = (room: Room, table: number): string | null => {
  const view = room.tables[0]!.view(table);
  return view.actor === null ? null : view.seats[view.actor]!;
};

async function playTurn(room: Room, table: number, size: RaceStep): Promise<void> {
  const index = room.pages.findIndex((page) => page.uid === actor(room, table));
  assert.ok(await as(room.pages[index]!, () => room.tables[index]!.act(table, size)), "it is this player's turn");
  await advance(1500);
}

describe("tables in a room", () => {
  it("shows who sits where on every page, and frees a seat when its player stands or leaves the world", async () => {
    const room = await tableRoom(3);
    await sitDown(room, 0, [
      [1, 0],
      [2, 2],
    ]);
    for (const tables of room.tables)
      assert.deepEqual(tables.view(0).seats, [room.pages[1]!.uid, null, room.pages[2]!.uid, null]);
    assert.equal(room.tables[2]!.view(0).mySeat, 2);
    await as(room.pages[2]!, () => room.tables[2]!.stand(0));
    await advance(2000);
    for (const tables of room.tables) assert.equal(tables.view(0).seats[2], null);
    await sitDown(room, 0, [[2, 3]]);
    crash(room.network, room.pages[2]!.uid);
    await advance(5000);
    assert.deepEqual(room.tables[0]!.view(0).seats, [room.pages[1]!.uid, null, null, null]);
    assert.equal(room.tables[0]!.view(0).actor, null, "one player left plays nobody");
  });

  it("hosts a table nobody sits at by the room's line, then hands it to a seated player", async () => {
    const room = await tableRoom(3);
    assert.equal(room.tables[2]!.view(0).host, room.pages[0]!.uid);
    await sitDown(room, 0, [
      [2, 0],
      [1, 1],
    ]);
    for (const tables of room.tables) assert.equal(tables.view(0).host, room.pages[2]!.uid);
    assert.deepEqual(room.tables[2]!.hosted(), [0]);
  });

  it("advances turns through the table's host and plays the reference game to its goal", async () => {
    const room = await tableRoom(3);
    await sitDown(room, 0, [
      [1, 0],
      [2, 1],
    ]);
    assert.equal(actor(room, 0), room.pages[1]!.uid);
    await playTurn(room, 0, 3);
    assert.equal(actor(room, 0), room.pages[2]!.uid);
    for (const tables of room.tables) assert.equal(tables.view(0).state.count, 3);
    while (room.tables[0]!.view(0).state.wins === 0) await playTurn(room, 0, 3);
    for (const tables of room.tables) assert.deepEqual(tables.view(0).state, { count: 0, wins: 1, winner: 0 });
  });

  it("acts for a player whose deadline passes, then stands them up after too many", async () => {
    const room = await tableRoom(3);
    await sitDown(room, 0, [
      [1, 0],
      [2, 1],
    ]);
    const from = elapsed();
    const turn = room.tables[0]!.view(0).turn;
    assert.ok(room.tables[2]!.view(0).secondsLeft! > 0, "every page counts the deadline down");
    await advance((RULES.turnSeconds + 1) * 1000);
    const view = room.tables[0]!.view(0);
    assert.deepEqual([view.turn, view.state.count, view.seats[view.actor!]], [turn + 1, 1, room.pages[2]!.uid]);
    assert.equal(linesSince(from, "turn ran past").length, 1);
    await playTurn(room, 0, 2);
    await advance((RULES.turnSeconds + 1) * 1000);
    assert.equal(room.tables[2]!.view(0).seats[0], null, "two missed turns in a row stand the player up");
  });

  it("turns down an action from a player whose turn it isn't", async () => {
    const room = await tableRoom(3);
    await sitDown(room, 0, [
      [1, 0],
      [2, 1],
    ]);
    const before = room.tables[0]!.view(0);
    assert.equal(await as(room.pages[2]!, () => room.tables[2]!.act(0, 3)), false, "the page sends nothing out of turn");
    const from = elapsed();
    const forged = { tag: "lounge-tables:0:ask", want: "act", seat: 1, move: before.move, action: 3, pressId: "forged" };
    await as(room.pages[2]!, () => room.pages[2]!.scene.OneShot(forged));
    await advance(1500);
    const after = room.tables[0]!.view(0);
    assert.deepEqual([after.state, after.actor, after.turn], [before.state, before.actor, before.turn]);
    assert.equal(linesSince(from, "turned down").length, 1);
  });

  it("hands a stalled host's table to the next seated player without losing the turn", async () => {
    const room = await tableRoom(4, { turnSeconds: 30 });
    await sitDown(room, 0, [
      [1, 0],
      [2, 1],
      [3, 2],
    ]);
    await playTurn(room, 0, 2);
    await playTurn(room, 0, 2);
    const before = room.tables[3]!.view(0);
    assert.deepEqual([before.host, before.seats[before.actor!]], [room.pages[1]!.uid, room.pages[3]!.uid]);
    room.pages[1]!.stalled = true;
    await advance(12_000);
    for (const index of [0, 2, 3]) assert.equal(room.tables[index]!.view(0).host, room.pages[2]!.uid);
    const after = room.tables[3]!.view(0);
    assert.deepEqual([after.turn, after.actor, after.state], [before.turn, before.actor, before.state]);
    assert.ok(after.secondsLeft! < 30 - 10, "the new host's clock carries on from the old one's beat");
    await playTurn(room, 0, 3);
    assert.equal(room.tables[0]!.view(0).state.count, 7, "the new host serves the next action");
    room.pages[1]!.stalled = false;
    await advance(8000);
    assert.equal(room.tables[1]!.view(0).host, room.pages[2]!.uid, "the woken page follows its successor");
    assert.equal(room.tables[1]!.view(0).state.count, 7);
  });

  it("spreads tables over different hosts, so one stalled page leaves the other table playing", async () => {
    const room = await tableRoom(5, { turnSeconds: 30 });
    await sitDown(room, 0, [
      [1, 0],
      [2, 1],
    ]);
    await sitDown(room, 1, [
      [3, 0],
      [4, 1],
    ]);
    assert.deepEqual([room.tables[0]!.view(0).host, room.tables[0]!.view(1).host], [room.pages[1]!.uid, room.pages[3]!.uid]);
    room.pages[1]!.stalled = true;
    await playTurn(room, 1, 3);
    assert.equal(room.tables[0]!.view(1).state.count, 3, "the other table plays on at once");
    await advance(10_000);
    assert.equal(room.tables[0]!.view(0).host, room.pages[2]!.uid);
    assert.equal(room.tables[4]!.view(1).host, room.pages[3]!.uid);
  });

  it("lets a player standing near an empty table host it", async () => {
    const room = await tableRoom(3);
    room.near.set(room.pages[2]!.uid, [false, true]);
    await advance(8000);
    for (const tables of room.tables) assert.equal(tables.view(1).host, room.pages[2]!.uid);
    assert.equal(room.tables[0]!.view(0).host, room.pages[0]!.uid, "the other table stays with the room's line");
  });

  it("shows a late joiner the turn in play and its deadline", async () => {
    const room = await tableRoom(3, { turnSeconds: 30 });
    await sitDown(room, 0, [
      [1, 0],
      [2, 1],
    ]);
    await playTurn(room, 0, 3);
    const late = await join(room.network, playerOf(3), BUILD);
    const lateTables = await wire(late, room.near, { turnSeconds: 30 });
    await advance(2000);
    const view = lateTables.view(0);
    const current = room.tables[0]!.view(0);
    assert.deepEqual([view.turn, view.actor, view.state, view.host], [current.turn, current.actor, current.state, current.host]);
    assert.ok(view.secondsLeft !== null && Math.abs(view.secondsLeft - current.secondsLeft!) < 1.5);
  });
});
