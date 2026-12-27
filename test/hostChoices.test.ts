import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { wireMatchHost } from "../src/net/index.ts";
import {
  advance,
  asScene,
  closeRooms,
  crash,
  cutOff,
  type FakePage,
  hostsSeen,
  join,
  Network,
  PATHS,
  reconnect,
  runAs,
  startLoading,
} from "./support/fakeRoom.ts";
import { hostByObject } from "./support/ownedObject.ts";

const BUILD = { id: "first", builtAt: 1, compatibility: 1, version: "1.0.0" };
const enter = (network: Network, uid: string): Promise<FakePage> => join(network, { uid, name: uid }, BUILD);
const running = (network: Network): string[] =>
  network
    .livePages()
    .filter((page) => page.game.isHost())
    .map((page) => page.uid);

async function objectRoom() {
  const network = new Network(BUILD);
  const object = hostByObject(network);
  const first = await enter(network, "first");
  await advance(1500);
  const second = await enter(network, "second");
  const third = await enter(network, "third");
  await advance(3000);
  return { network, object, first, second, third };
}

afterEach(closeRooms);

describe("the owner of a hidden synced object runs the room", () => {
  it("names the first player in as host on every page", async () => {
    const { network } = await objectRoom();
    assert.deepEqual(running(network), ["first"]);
    assert.deepEqual(hostsSeen(network), ["first", "first", "first"]);
  });

  it("follows the object to the next owner when the host leaves", async () => {
    const { network } = await objectRoom();
    crash(network, "first");
    await advance(2500);
    assert.deepEqual(running(network), ["second"]);
    assert.deepEqual(hostsSeen(network), ["second", "second"]);
  });

  it("asks for the object when the host's page freezes, and the frozen page follows once it wakes", async () => {
    const { network, first } = await objectRoom();
    first.stalled = true;
    await advance(9000);
    assert.equal(network.page("third").game.host, "second");
    first.stalled = false;
    await advance(2000);
    assert.deepEqual(running(network), ["second"]);
    assert.deepEqual(hostsSeen(network), ["second", "second", "second"]);
  });

  it("a host back from a lost connection takes on what the room shared meanwhile", async () => {
    const { network, first, second } = await objectRoom();
    cutOff(first);
    crashView(network, first);
    await advance(2500);
    assert.deepEqual(running(network), ["second"]);
    second.board.coins = 40;
    await runAs(second, () => second.owned.write(second.coinsKey, second.board.coins));
    reconnect(network, first);
    await advance(2000);
    assert.deepEqual(running(network), ["second"]);
    assert.equal(first.board.coins, 40);
    assert.equal(network.valueAt(PATHS.coins), 40);
  });

  it("never lets a page that only watches run the room", async () => {
    const { network, first } = await objectRoom();
    first.game.watchOnly = true;
    await advance(10_000);
    assert.deepEqual(running(network), ["second"]);
  });

  it("passes over a page that only watches when the host's page freezes", async () => {
    const { network, first, second } = await objectRoom();
    second.game.watchOnly = true;
    await runAs(second, () => second.builds.announceWatchOnly());
    await advance(500);
    first.stalled = true;
    await advance(8500);
    assert.equal(network.page("third").game.isHost(), true);
  });

  it("doesn't believe another player who names themselves while the host is heard", async () => {
    const { network, third } = await objectRoom();
    network.oneShot(third, { tag: "room-host:host" });
    await advance(500);
    assert.deepEqual(hostsSeen(network), ["first", "first", "first"]);
  });

  it("a host back from a stall takes on what the room shared before it runs the game again", async () => {
    const { network, first } = await objectRoom();
    first.stalled = true;
    await advance(4500);
    network.apply(PATHS.coins, 40, null);
    first.stalled = false;
    await advance(1000);
    assert.equal(first.game.isHost(), false);
    await advance(6000);
    assert.equal(running(network).length, 1);
    assert.equal(first.board.coins, 40);
    assert.equal(network.valueAt(PATHS.coins), 40);
  });

  it("stops running the room when the app no longer answers, and goes on once it does", async () => {
    const { network, object, first } = await objectRoom();
    object.unanswered = first;
    await advance(3000);
    assert.equal(first.game.isHost(), false);
    await advance(9000);
    assert.deepEqual(running(network), ["second"]);
    object.unanswered = null;
    await advance(3000);
    assert.equal(first.game.host, "second");
  });

  for (const ownsWhileLoading of [false, true])
    it(`stays with its host while a newcomer loads whom the app ${ownsWhileLoading ? "names" : "does not name"} the owner`, async () => {
      const { network, object } = await objectRoom();
      object.ownsWhileLoading = ownsWhileLoading;
      const page = await startLoading(network, { uid: "a-newcomer", name: "a-newcomer" }, BUILD, { loadsMs: 8000 });
      await advance(7900);
      assert.equal(page.game.host, null);
      await advance(20_000);
      assert.deepEqual(hostsSeen(network), ["first", "first", "first", "first"]);
    });

  it("stays with its host while a returning player loads who has the room's values long before their place in it", async () => {
    const { network } = await objectRoom();
    crash(network, "third");
    const page = await startLoading(network, { uid: "third", name: "third" }, BUILD, { loadsMs: 60_000, valuesAfterMs: -50_000 });
    await advance(59_900);
    assert.equal(page.game.host, null);
    for (let passed = 0; passed < 20_000; passed += 100) {
      await advance(100);
      assert.deepEqual(running(network), ["first"]);
    }
  });

  it("announces every page's build and drops those of players long gone", async () => {
    const { network, first } = await objectRoom();
    assert.deepEqual([...first.builds.hostLine()].sort(), ["first", "second", "third"]);
    assert.ok(first.builds.buildOf("third"));
    crash(network, "third");
    await advance(65_000);
    assert.equal(first.builds.buildOf("third"), undefined);
  });
});

// the others see a cut-off player leave
function crashView(network: Network, gone: FakePage): void {
  for (const page of network.livePages()) if (page !== gone) page.view.delete(gone.uid);
}

const seat = (uid: string, isHost: boolean, isPresent = true): BS.MatchSeat => ({
  uid,
  name: uid,
  isHost,
  isPresent,
  isLocal: false,
});

async function matchRoom() {
  const network = new Network(BUILD);
  network.match = {
    key: "match",
    status: "inProgress",
    seats: [seat("second", true), seat("first", false), seat("third", false)],
  };
  network.wireHost = (page) => wireMatchHost(asScene(page.scene), page.store, page.game, page.builds);
  for (const uid of ["first", "second", "third"]) await enter(network, uid);
  await advance(4000);
  const change = async (match: BS.Match | null): Promise<void> => {
    network.match = match;
    for (const page of network.livePages()) await runAs(page, () => page.scene.emit("match-changed", match));
  };
  return { network, change };
}

describe("the match's host runs the room", () => {
  it("names the match's host on every page", async () => {
    const { network } = await matchRoom();
    assert.deepEqual(hostsSeen(network), ["second", "second", "second"]);
  });

  it("agrees on a stand-in while the host is away, and gives the room back", async () => {
    const { network, change } = await matchRoom();
    const match = network.match!;
    await change({ ...match, seats: [seat("second", true, false), seat("third", false), seat("first", false)] });
    assert.deepEqual(hostsSeen(network), ["first", "first", "first"]);
    await change(match);
    assert.deepEqual(hostsSeen(network), ["second", "second", "second"]);
  });

  it("a host back from a lost connection takes on the stand-in's game before running it", async () => {
    const { network } = await matchRoom();
    const second = network.page("second");
    await advance(3000);
    cutOff(second);
    network.apply(PATHS.coins, 40, null);
    await advance(500);
    reconnect(network, second);
    await runAs(second, () => second.scene.emit("host-ext", { command: "instances", evt: "room", data: {} }));
    await advance(500);
    assert.equal(second.game.isHost(), false);
    await advance(4000);
    assert.equal(second.game.isHost(), true);
    assert.equal(second.board.coins, 40);
  });

  it("keeps running the room through a full snapshot without a lost connection", async () => {
    const { network } = await matchRoom();
    const second = network.page("second");
    network.fullSnapshot(second);
    await advance(500);
    assert.equal(second.game.isHost(), true);
  });

  it("agrees on a stand-in when the match's host only watches", async () => {
    const { network } = await matchRoom();
    const second = network.page("second");
    second.game.watchOnly = true;
    await runAs(second, () => second.builds.announceWatchOnly());
    await advance(1000);
    assert.deepEqual(hostsSeen(network), ["first", "first", "first"]);
  });

  it("a host that loses the role takes on what the room holds", async () => {
    const { network, change } = await matchRoom();
    const second = network.page("second");
    second.board.coins = 40;
    await runAs(second, () => second.owned.write(second.coinsKey, second.board.coins));
    await advance(500);
    second.board.coins = 7;
    const match = network.match!;
    await change({ ...match, seats: [seat("first", true), seat("second", false), seat("third", false)] });
    await advance(500);
    assert.equal(second.game.isHost(), false);
    assert.equal(second.board.coins, 40);
  });

  it("a page already in the room knows its host as soon as the call returns", async () => {
    const { network } = await matchRoom();
    const second = network.page("second");
    second.game.host = null;
    await runAs(second, () => {
      void wireMatchHost(asScene(second.scene), second.store, second.game, second.builds);
      assert.equal(second.game.host, "second");
    });
  });

  it("a match's host who loads the page takes on the room's game before running it", async () => {
    const { network } = await matchRoom();
    crash(network, "second");
    network.apply(PATHS.coins, 40, null);
    const second = await startLoading(network, { uid: "second", name: "second" }, BUILD, { loadsMs: 8000, valuesAfterMs: 500 });
    await advance(7900);
    assert.equal(second.game.host, null);
    await advance(4000);
    assert.equal(second.game.isHost(), true);
    assert.equal(second.board.coins, 40);
  });

  it("nobody runs the room once the match is over", async () => {
    const { network, change } = await matchRoom();
    await change(null);
    assert.deepEqual(hostsSeen(network), [null, null, null]);
  });
});
