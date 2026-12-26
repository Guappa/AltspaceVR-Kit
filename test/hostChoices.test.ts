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
  hostByObject(network);
  const first = await enter(network, "first");
  await advance(1500);
  const second = await enter(network, "second");
  const third = await enter(network, "third");
  await advance(3000);
  return { network, first, second, third };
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
    await advance(9000);
    assert.deepEqual(running(network), ["second"]);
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
  network.wireHost = async (page) => wireMatchHost(asScene(page.scene), page.store, page.game);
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
    cutOff(second);
    network.apply(PATHS.coins, 40, null);
    await advance(500);
    reconnect(network, second);
    await advance(500);
    assert.equal(second.game.isHost(), false);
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
