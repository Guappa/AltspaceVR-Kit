import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { botUid, type RoleBook, type RoundOptions, type Rounds, wireRounds } from "../src/features/index.ts";
import { PRESS_KEPT_MS, wireBuilds, wireRoom } from "../src/net/index.ts";
import { arcadeRoom, playerOf } from "./support/arcadeRoom.ts";
import {
  advance,
  asScene,
  closeRooms,
  comeBack,
  crash,
  dropOut,
  type FakePage,
  join,
  Network,
  PATHS,
  runAs,
} from "./support/fakeRoom.ts";
import { BUILD } from "./support/arcadeRoom.ts";

const PATH = "field.round";
const TAG = "field-round";
const TEAMS: RoleBook = { red: { knownTo: "everyone" }, blue: { knownTo: "everyone" } };
const HIDDEN: RoleBook = { spy: { count: 1 }, crew: {} };

afterEach(closeRooms);

interface Field {
  network: Network;
  pages: FakePage[];
  rounds: Rounds[];
}

const wire = (page: FakePage, extra: Partial<RoundOptions>): Promise<Rounds> =>
  runAs(page, () =>
    wireRounds(asScene(page.scene), page.store, page.game, { path: PATH, tag: TAG, roles: TEAMS, gatherSeconds: null, ...extra }),
  );

async function field(count: number, extra: Partial<RoundOptions> = {}): Promise<Field> {
  const network = await arcadeRoom(count);
  const pages = [...Array(count).keys()].map((index) => network.page(playerOf(index).uid));
  const rounds: Rounds[] = [];
  for (const page of pages) rounds.push(await wire(page, extra));
  await advance(1000);
  return { network, pages, rounds };
}

const act = <Result>({ pages, rounds }: Field, index: number, work: (rounds: Rounds) => Result): Promise<Result> =>
  runAs(pages[index]!, () => work(rounds[index]!));

async function playing(count: number, extra: Partial<RoundOptions> = {}, parties: (string | undefined)[] = []): Promise<Field> {
  const world = await field(count, extra);
  for (let index = 0; index < count; index++) await act(world, index, (rounds) => rounds.join(parties[index]));
  await advance(1000);
  assert.deepEqual(await act(world, count - 1, (rounds) => rounds.start()), { sent: true });
  await advance(1000);
  return world;
}

const views = ({ rounds }: Field) => rounds.map((round) => round.view());
const countRole = (world: Field, role: string): number =>
  world.pages.filter(({ uid }) => world.rounds[0]!.roleOf(uid) === role).length;

describe("rounds of open teams", () => {
  it("deal even teams everyone can see, and end when one team is out", async () => {
    const world = await playing(4);
    assert.deepEqual([countRole(world, "red"), countRole(world, "blue")], [2, 2]);
    for (const view of views(world)) {
      assert.equal(view.phase, "playing");
      assert.ok(view.players.every(({ side }) => side !== null));
      assert.equal(view.seed, world.rounds[0]!.view().seed);
    }
    const reds = world.pages.filter(({ uid }) => world.rounds[0]!.roleOf(uid) === "red");
    assert.equal(await act(world, 1, (rounds) => rounds.putOut(reds[0]!.uid)), false, "only the host decides");
    await act(world, 0, (rounds) => rounds.putOut(reds[0]!.uid));
    await advance(1000);
    assert.equal(world.rounds[world.pages.indexOf(reds[0]!)]!.view().standing, "out");
    await act(world, 0, (rounds) => rounds.putOut(reds[1]!.uid));
    await advance(1000);
    assert.deepEqual(new Set(views(world).map(({ winner }) => winner)), new Set(["blue"]));
    await advance(21_000);
    assert.deepEqual(
      new Set(views(world).map(({ phase, id }) => `${phase} ${id}`)),
      new Set(["waiting 2"]),
      "and everyone joins anew",
    );
  });

  it("end by the world's own rule, such as a score, or when the time is up", async () => {
    let score = 0;
    const world = await playing(2, { decide: () => (score >= 3 ? { winner: "red" } : null) });
    await advance(5000);
    assert.equal(world.rounds[0]!.view().phase, "playing");
    score = 3;
    await advance(1000);
    assert.equal(world.rounds[1]!.view().winner, "red");
    closeRooms();
    const timed = await playing(2, { roundSeconds: 30, timeUp: { winner: "blue" } });
    await advance(25_000);
    assert.equal(timed.rounds[1]!.view().phase, "playing");
    await advance(6000);
    assert.equal(timed.rounds[1]!.view().winner, "blue");
  });
});

describe("rounds with secret roles", () => {
  it("tell each player only their own role until the result", async () => {
    const world = await playing(5, { roles: HIDDEN, minPlayers: 3 });
    assert.equal(countRole(world, "spy"), 1);
    for (const view of views(world)) {
      assert.ok(view.me?.role);
      assert.ok(view.players.every(({ uid, role }) => (uid === view.me!.uid) === (role !== null)));
    }
    await act(world, 0, (rounds) => rounds.finish({ winner: "crew" }));
    await advance(1000);
    assert.ok(views(world).every(({ players }) => players.every(({ role }) => role !== null)));
  });

  it("show a side its own members when the role says so", async () => {
    const roles: RoleBook = { chaser: { count: 2, knownTo: "side" }, runner: {} };
    const world = await playing(5, { roles });
    const chaser = views(world).find(({ me }) => me!.role === "chaser")!;
    const runner = views(world).find(({ me }) => me!.role === "runner")!;
    assert.equal(chaser.players.filter(({ role }) => role === "chaser").length, 2);
    assert.equal(runner.players.filter(({ role }) => role !== null).length, 1);
  });

  it("give a party one role between them, counted as one player", async () => {
    const world = await playing(4, { roles: HIDDEN, minPlayers: 3 }, ["duo", "duo"]);
    const [first, second] = world.pages;
    assert.equal(world.rounds[0]!.roleOf(first!.uid), world.rounds[0]!.roleOf(second!.uid));
    closeRooms();
    const small = await field(3, { roles: HIDDEN, minPlayers: 3 });
    for (let index = 0; index < 3; index++) await act(small, index, (rounds) => rounds.join(index < 2 ? "duo" : undefined));
    await advance(1000);
    const answer = await act(small, 1, (rounds) => rounds.start());
    assert.equal(!answer.sent && answer.refusal, "tooFew");
  });
});

describe("who is in a round", () => {
  it("starts by itself once enough have joined, and lets a player leave the queue", async () => {
    const world = await field(3, { gatherSeconds: 10 });
    await act(world, 1, (rounds) => rounds.join());
    await act(world, 2, (rounds) => rounds.join());
    await advance(1000);
    assert.ok(world.rounds[0]!.view().secondsLeft! > 8);
    await act(world, 2, (rounds) => rounds.leave());
    await advance(1000);
    assert.equal(world.rounds[0]!.view().phase, "waiting");
    await act(world, 2, (rounds) => rounds.join());
    await advance(12_000);
    assert.equal(world.rounds[0]!.view().phase, "playing");
    assert.equal(world.rounds[0]!.view().standing, "waiting", "who never joined only watches");
  });

  it("keeps a late player for the next round and shows them the one under way", async () => {
    const world = await playing(2);
    const page = await join(world.network, playerOf(2), BUILD);
    const late = await wire(page, {});
    await advance(1000);
    assert.equal(late.view().phase, "playing");
    await runAs(page, () => late.join());
    await advance(1000);
    assert.equal(late.view().me, null);
    assert.equal(late.view().joined.length, 1);
  });

  it("carries on under a new host, and puts a player out who stays away", async () => {
    const world = await playing(4);
    const { seed } = world.rounds[1]!.view();
    crash(world.network, world.pages[0]!.uid);
    await advance(10_000);
    assert.equal(world.rounds[1]!.view().seed, seed);
    assert.equal(world.rounds[1]!.view().players.find(({ uid }) => uid === world.pages[0]!.uid)!.out, false);
    await advance(20_000);
    assert.equal(world.rounds[2]!.view().players.find(({ uid }) => uid === world.pages[0]!.uid)!.out, true);
    assert.equal(world.rounds[2]!.view().phase, "playing");
  });

  it("shows a host who was cut off the room's round, in a world that wires its rounds before its builds", async () => {
    const network = new Network(BUILD);
    const rounds: Rounds[] = [];
    network.wireHost = async (page) => {
      rounds.push(await wire(page, {}));
      page.builds = await wireBuilds(page.store, page.game, { buildsPath: "field.builds", build: page.build });
      page.handover = await wireRoom(asScene(page.scene), page.store, page.game, page.link, {
        hostPath: PATHS.host,
        alivePath: PATHS.alive,
        builds: page.builds,
        resetGame: () => Promise.resolve(),
      });
    };
    const pages: FakePage[] = [];
    for (const index of [0, 1, 2, 3]) {
      pages.push(await join(network, playerOf(index), BUILD));
      await advance(6000);
    }
    const world = { network, pages, rounds };
    for (const index of [0, 1, 2, 3]) await act(world, index, (one) => one.join());
    await advance(1000);
    await act(world, 1, (one) => one.start());
    await advance(1000);
    network.stateError = (page) => (page.group === "main" ? null : "rate_limited");
    await dropOut(network, pages[0]!);
    await advance(45_000);
    assert.equal(rounds[0]!.view().id, 2, "alone, it ended the round and opened the next");
    await comeBack(network, pages[0]!);
    await advance(1000);
    assert.deepEqual(
      views(world).map(({ id, phase }) => `${phase} ${id}`),
      Array(4).fill("playing 1"),
    );
  });

  it("agrees on the time left whatever the pages' own clocks say", async () => {
    const network = await arcadeRoom(1);
    const early = await join(network, { ...playerOf(1), skew: 90_000 }, BUILD);
    const pages = [network.page(playerOf(0).uid), early];
    const rounds = [await wire(pages[0]!, { roundSeconds: 60 }), await wire(early, { roundSeconds: 60 })];
    const world = { network, pages, rounds };
    for (const index of [0, 1]) await act(world, index, (one) => one.join());
    await advance(1000);
    await act(world, 1, (one) => one.start());
    await advance(5000);
    const left = await Promise.all([0, 1].map((index) => act(world, index, (one) => one.view().secondsLeft!)));
    assert.ok(Math.abs(left[0]! - left[1]!) < 0.5, `${left[0]} and ${left[1]}`);
  });

  it("names what is wrong with roles that can't be dealt", async () => {
    await assert.rejects(field(1, { roles: { king: { count: 3 }, pawn: {} }, minPlayers: 2 }), /3/);
    closeRooms();
    await assert.rejects(field(1, { roles: { king: { count: 1 } }, minPlayers: 2 }));
  });

  it("doesn't queue the player whose press filled the round for the next one", async () => {
    const world = await field(3, { gatherSeconds: 10, maxPlayers: 3 });
    for (const index of [0, 1, 2]) await act(world, index, (rounds) => rounds.join());
    await advance(8000);
    for (const view of views(world)) {
      assert.equal(view.players.length, 3);
      assert.deepEqual(view.joined, []);
    }
  });

  it("deals only to players who are still in the room", async () => {
    const world = await field(4);
    for (const index of [0, 1, 2, 3]) await act(world, index, (rounds) => rounds.join());
    await advance(1000);
    crash(world.network, world.pages[3]!.uid);
    await advance(1000);
    await act(world, 0, (rounds) => rounds.start());
    await advance(1000);
    assert.equal(world.rounds[0]!.view().players.length, 3);
  });

  it("keeps a place for the other players a round needs, however large a party is", async () => {
    const world = await field(6, { roles: HIDDEN, minPlayers: 3, maxPlayers: 4 });
    for (let index = 0; index < 6; index++) await act(world, index, (rounds) => rounds.join(index < 4 ? "four" : " "));
    await advance(1000);
    assert.equal((await act(world, 5, (rounds) => rounds.start())).sent, false, "two alone and a party that can't fit");
    await act(world, 3, (rounds) => rounds.join("x".repeat(500)));
    await advance(1000);
    assert.equal((await act(world, 5, (rounds) => rounds.start())).sent, true);
    await advance(1000);
    const { players, joined } = world.rounds[1]!.view();
    assert.equal(players.length, 3);
    assert.deepEqual(new Set(joined.map(({ party }) => party)), new Set(["four"]));
  });

  it("lets the owner start alone with roles counted for a full game", async () => {
    const network = await arcadeRoom(1);
    network.owner = playerOf(0).uid;
    const page = network.page(playerOf(0).uid);
    const roles: RoleBook = { spy: { count: (playing) => playing - 3 }, crew: { count: 3 } };
    const rounds = await wire(page, { roles, minPlayers: 4, ownerMinPlayers: 1 });
    await advance(1000);
    await runAs(page, () => rounds.join());
    await advance(1000);
    await runAs(page, () => rounds.start());
    await advance(1000);
    assert.equal(rounds.view().phase, "playing");
    assert.equal(rounds.view().me!.role, "crew");
  });

  it("tells a player who tries to start short before the app says who owns the world", async () => {
    const network = await arcadeRoom(1);
    const page = network.page(playerOf(0).uid);
    Object.assign(page.scene, { GetRoomInfo: () => new Promise(() => undefined) });
    const rounds = await wire(page, { minPlayers: 4, ownerMinPlayers: 1 });
    await advance(1000);
    await runAs(page, () => rounds.join());
    await advance(PRESS_KEPT_MS);
    const answer = await runAs(page, () => rounds.start());
    assert.equal(!answer.sent && answer.refusal, "ownerUnknown");
  });

  it("survives its players dropping out for a moment under a host who only watches", async () => {
    const world = await field(3);
    for (const index of [1, 2]) await act(world, index, (rounds) => rounds.join());
    await advance(1000);
    await act(world, 1, (rounds) => rounds.start());
    await advance(1000);
    const { room } = world.pages[0]!.game;
    world.pages[0]!.game.room = () => new Set([world.pages[0]!.uid]);
    await advance(3000);
    world.pages[0]!.game.room = room;
    await advance(1000);
    assert.equal(world.rounds[0]!.view().phase, "playing");
    assert.equal(world.rounds[0]!.view().id, 1);
  });

  it("tells a player who joins partway the right time left, and stays right when the host restores its record", async () => {
    const world = await playing(2, { roundSeconds: 300 });
    await advance(100_000);
    const page = await join(world.network, { ...playerOf(2), skew: 90_000 }, BUILD);
    const late = await wire(page, { roundSeconds: 300 });
    await advance(5000);
    const gapTo = async (): Promise<number> => {
      const hosts = await act(world, 0, (rounds) => rounds.view().secondsLeft!);
      return Math.abs(hosts - (await runAs(page, () => late.view().secondsLeft!)));
    };
    assert.ok((await gapTo()) < 0.5);
    const kept = world.network.valueAt(PATH) as string;
    await runAs(page, () => page.scene.SpaceStateSet(PATH, kept.replace('"seed":', '"seed":1')));
    await advance(3000);
    assert.equal(world.network.valueAt(PATH), kept);
    assert.ok((await gapTo()) < 0.5);
  });
});

describe("bots in a round", () => {
  const bots = { names: ["Ash", "Birch", "Cedar"], fillTo: 4 };

  it("take the places left over, with roles and numbers like anyone's", async () => {
    const world = await playing(2, { bots });
    const { players } = world.rounds[1]!.view();
    assert.deepEqual(
      players
        .filter(({ isBot }) => isBot)
        .map(({ name }) => name)
        .sort(),
      ["Ash", "Birch"],
    );
    assert.deepEqual([...players.map(({ number }) => number)].sort(), [1, 2, 3, 4]);
    assert.equal(players.filter(({ role }) => role === "red").length, 2);
    await advance(30_000);
    assert.ok(
      world.rounds[0]!.view().players.every(({ out }) => !out),
      "and none is out for not being in the room",
    );
  });

  it("don't stand in for the people a round needs", async () => {
    const world = await field(1, { bots, minPlayers: 2 });
    await act(world, 0, (rounds) => rounds.join());
    await advance(1000);
    assert.equal(world.rounds[0]!.view().phase, "waiting");
    closeRooms();
    const alone = await playing(1, { bots, minPlayers: 1 });
    assert.equal(alone.rounds[0]!.view().players.length, 4);
  });

  it("are put out like players, and never keep a round open by themselves", async () => {
    const world = await playing(2, { bots: { names: ["Ash"], fillTo: 3 }, roles: { racer: {} }, decide: () => null });
    await act(world, 0, (rounds) => rounds.putOut(botUid("Ash")));
    assert.ok(world.rounds[0]!.view().players.find(({ isBot }) => isBot)!.out);
    closeRooms();
    const left = await playing(2, { bots, decide: () => null });
    const watcher = playerOf(5);
    await join(left.network, watcher, BUILD);
    const page = left.network.page(watcher.uid);
    const rounds = await wire(page, { bots, decide: () => null });
    for (const { uid } of left.pages) crash(left.network, uid);
    await advance(40_000);
    assert.deepEqual([rounds.view().phase, rounds.view().id], ["waiting", 2]);
  });

  it("don't play on once every person is out", async () => {
    const world = await playing(2, { bots, decide: () => null });
    for (const index of [0, 1]) await act(world, index, (rounds) => rounds.leave());
    await advance(1000);
    assert.equal(world.rounds[0]!.view().phase, "result");
  });

  it("leave a full round to the players, and are refused more places than it has", async () => {
    const world = await playing(4, { bots });
    assert.ok(world.rounds[0]!.view().players.every(({ isBot }) => !isBot));
    closeRooms();
    await assert.rejects(field(1, { bots: { names: ["Ash"], fillTo: 13 } }), /fillTo is 13 and maxPlayers 12/);
    await assert.rejects(field(1, { bots: { names: ["Ash", "Ash"], fillTo: 3 } }), /same name/);
  });
});
