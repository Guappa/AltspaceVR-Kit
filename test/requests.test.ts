import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { type BuildStamp, PRESS_KEPT_MS, type Requests, wireRequests } from "../src/net/index.ts";
import { seededRandom } from "../src/math/index.ts";
import {
  advance,
  closeRooms,
  crash,
  cutOff,
  type Delivery,
  elapsed,
  type FakePage,
  hostsSeen,
  join,
  leave,
  linesSince,
  Network,
  SLOT_PRICE,
  type Player,
  REQUEST_TAG,
  reconnect,
  runAs,
  START_COINS,
} from "./support/fakeRoom.ts";

const BUILD: BuildStamp = { id: "a1b2c3d", builtAt: 1_799_000_000_000, compatibility: 1, version: "1.0.0" };
const SETTLE_MS = 6000;

// two-digit ids, so the room sorts its players in the order they are made
const playerOf = (index: number): Player => ({ uid: `uid-${10 + index}`, name: `Player ${index}` });
const [HOST, ASKER, THIRD] = [0, 1, 2].map(playerOf) as [Player, Player, Player];

async function roomOf(count: number): Promise<Network> {
  const network = new Network(BUILD);
  await join(network, playerOf(0), BUILD);
  await advance(SETTLE_MS);
  for (let index = 1; index < count; index++) await join(network, playerOf(index), BUILD);
  await advance(SETTLE_MS);
  return network;
}

const press = (page: FakePage, slot: string, level = 1): Promise<void> => runAs(page, () => page.requests.send({ slot, level }));

const servedTimes = (network: Network, slot: string, level = 1): number =>
  network.served.filter((entry) => entry.endsWith(`:${slot}:${level}`)).length;

const requestsFrom = (page: FakePage) => (delivery: Delivery) => delivery.from === page && delivery.message.tag === REQUEST_TAG;

afterEach(closeRooms);

describe("requests to a steady host", () => {
  it("sends a press that was lost again, and it is served once", async () => {
    const network = await roomOf(2);
    const asker = network.page(ASKER.uid);
    const lost = requestsFrom(asker);
    let dropsLeft = 1;
    network.drops = (delivery) => lost(delivery) && dropsLeft-- > 0;
    const from = elapsed();
    await press(asker, "a1");
    await advance(4000);
    assert.equal(servedTimes(network, "a1"), 1);
    assert.equal(linesSince(from, "hasn't appeared within 2 s").length, 1);
  });

  it("turns down the resend of a press whose answer was slow, as it names a state already reached", async () => {
    const network = await roomOf(2);
    const [host, asker] = [network.page(HOST.uid), network.page(ASKER.uid)];
    network.stateDelays = (page, path) => (page === asker && path.startsWith("game.slots") ? 3000 : 0);
    await press(asker, "a1");
    await advance(6000);
    assert.equal(servedTimes(network, "a1"), 1);
    assert.equal(host.board.turnedDown, 1);
  });

  it("asks a host that keeps turning a press down only twice more", async () => {
    const network = await roomOf(2);
    const [host, asker] = [network.page(HOST.uid), network.page(ASKER.uid)];
    await press(asker, "a1", 5);
    await advance(10_000);
    assert.equal(host.board.turnedDown, 3);
  });
});

describe("requests while nobody hosts", () => {
  it("wait for a host and go to them once chosen", async () => {
    const network = await roomOf(2);
    const asker = network.page(ASKER.uid);
    asker.game.host = null;
    await press(asker, "a1");
    await advance(2000);
    assert.equal(servedTimes(network, "a1"), 0);
    asker.game.host = HOST.uid;
    await advance(2000);
    assert.equal(servedTimes(network, "a1"), 1);
  });

  it("made while the host is silent reach the next host exactly once", async () => {
    const network = await roomOf(3);
    const host = network.page(HOST.uid);
    cutOff(host);
    await advance(1000);
    await press(network.page(THIRD.uid), "a1");
    await advance(15_000);
    reconnect(network, host);
    await advance(10_000);
    assert.equal(servedTimes(network, "a1"), 1);
    assert.ok(
      hostsSeen(network).every((uid) => uid === ASKER.uid),
      `hosts ${hostsSeen(network)}`,
    );
  });

  it("are never sent from a page that only watches", async () => {
    const network = await roomOf(2);
    const asker = network.page(ASKER.uid);
    asker.game.watchOnly = true;
    const from = elapsed();
    await press(asker, "a1");
    await advance(5000);
    assert.equal(servedTimes(network, "a1"), 0);
    assert.equal(linesSince(from, "this page only watches").length, 1);
  });
});

describe("a crowded room", () => {
  it("serves 20 players pressing at once, each exactly once, within every cap", async () => {
    const network = await roomOf(20);
    const from = elapsed();
    await Promise.all(network.livePages().map((page, index) => press(page, `slot${index}`)));
    await advance(5000);
    for (let index = 0; index < 20; index++) assert.equal(servedTimes(network, `slot${index}`), 1);
    assert.equal(linesSince(from, "presses a second").length, 0);
  });
});

describe("a troll", () => {
  it("bypassing the queue is capped at 8 presses a second and named once", async () => {
    const network = await roomOf(2);
    const troll = network.page(ASKER.uid);
    const from = elapsed();
    for (let index = 0; index < 20; index++) {
      await runAs(troll, () => troll.scene.OneShot({ tag: REQUEST_TAG, slot: `weed${index}`, level: 1 }));
      await advance(25);
    }
    await advance(2000);
    const served = network.served.filter((entry) => entry.includes(":weed")).length;
    assert.ok(served <= 8, `served ${served}`);
    assert.equal(linesSince(from, "sending more than 8 presses a second").length, 1);
  });

  it("reusing one press id for many presses gets no more through", async () => {
    const network = await roomOf(2);
    const troll = network.page(ASKER.uid);
    for (let index = 0; index < 20; index++) {
      await runAs(troll, () => troll.scene.OneShot({ tag: REQUEST_TAG, pressId: "fixed", slot: `weed${index}`, level: 1 }));
    }
    await advance(2000);
    assert.ok(network.served.length <= 8, `served ${network.served.length}`);
  });
});

describe("the host's own press", () => {
  const soleHost = async (owner: Player): Promise<FakePage> => {
    const network = new Network(BUILD);
    network.owner = owner.uid;
    await join(network, HOST, BUILD);
    await advance(SETTLE_MS);
    return network.page(HOST.uid);
  };

  type HostChannel = { needsAdmin?: boolean; ownership?: Promise<boolean> };

  // a channel wired on the host's page after the room settles, with its press made there at once
  const hostPressOn = async (host: FakePage, opted: HostChannel): Promise<(boolean | null)[]> => {
    const scene = host.scene as unknown as BS.Scene;
    const channel = { tag: "host-press-test", read: () => null, answered: () => false, ...opted };
    const requests = await runAs(host, () => wireRequests(scene, host.game, channel));
    const served: (boolean | null)[] = [];
    requests.serve((_request, _by, fromAdmin) => served.push(fromAdmin));
    await runAs(host, () => requests.send({ want: "press" }));
    return served;
  };

  it("carries a null fromAdmin at once on a channel that asks for no ownership, even when the host owns the world", async () => {
    const host = await soleHost(HOST);
    let served: boolean | null | undefined;
    host.requests.serve((_request, _by, fromAdmin) => {
      served = fromAdmin;
    });
    await press(host, "a1");
    assert.equal(served, null);
  });

  it("carries the app's answer on a needsAdmin channel when the host owns the world", async () => {
    const served = await hostPressOn(await soleHost(HOST), { needsAdmin: true });
    await advance(1000);
    assert.deepEqual(served, [true]);
  });

  it("carries the app's answer on a needsAdmin channel when the host does not own the world", async () => {
    const served = await hostPressOn(await soleHost(ASKER), { needsAdmin: true });
    await advance(1000);
    assert.deepEqual(served, [false]);
  });

  it("carries the ownership its channel passes once that resolves", async () => {
    const served = await hostPressOn(await soleHost(ASKER), { ownership: Promise.resolve(true) });
    await advance(1000);
    assert.deepEqual(served, [true]);
  });

  // a channel wired on the host's page while the app's room info fails, so the token lookup asks again for a minute
  const hostWithSlowLookup = async (opted: HostChannel): Promise<(boolean | null)[]> => {
    const host = await soleHost(HOST);
    (host.scene as unknown as BS.Scene).GetRoomInfo = () => Promise.resolve({ ok: false, error: "timeout" });
    return hostPressOn(host, opted);
  };

  it("is served at once with a null fromAdmin on an ordinary channel while the ownership lookup keeps failing", async () => {
    const served = await hostWithSlowLookup({});
    await advance(100);
    assert.deepEqual(served, [null]);
  });

  it("is refused as a non-owner's on an owner-only channel once the lookup outlasts the press, with one warning", async () => {
    const from = elapsed();
    const served = await hostWithSlowLookup({ needsAdmin: true });
    await advance(PRESS_KEPT_MS / 2);
    assert.deepEqual(served, [], "held while the press still lives");
    await advance(PRESS_KEPT_MS);
    assert.deepEqual(served, [false]);
    assert.equal(linesSince(from, "hasn't said within 30 s whether this page owns the world").length, 1);
  });
});

describe("a page that becomes host", () => {
  it("does not serve a press the old host turned down when ownership resolves before the next check", async () => {
    const network = await roomOf(2);
    const asker = network.page(ASKER.uid);
    const scene = asker.scene as unknown as BS.Scene;
    let settle: (owns: boolean) => void = () => {};
    const ownership = new Promise<boolean>((resolve) => {
      settle = resolve;
    });
    const channel = { tag: "takeover-test", read: () => null, answered: () => false, needsAdmin: true, ownership };
    const requests = await runAs(asker, () => wireRequests(scene, asker.game, channel));
    const served: (boolean | null)[] = [];
    requests.serve((_request, _by, fromAdmin) => served.push(fromAdmin));
    await runAs(asker, () => requests.send({ want: "press" }));
    await advance(10_000);
    asker.game.host = ASKER.uid;
    await runAs(asker, () => settle(true));
    assert.deepEqual(served, []);
  });
});

describe("a rough network", () => {
  // a press lost on all three sends is gone by design and a woken host serves its backlog, so the room is judged by what it holds
  it("with delay, loss and reordering settles on one game through a join, a leave and a silent host", async () => {
    const network = await roomOf(3);
    const random = seededRandom(42);
    network.drops = () => random() < 0.2;
    network.delays = () => random() * 400;
    for (let index = 0; index < 5; index++) await press(network.page(THIRD.uid), `early${index}`);
    await join(network, playerOf(3), BUILD);
    await advance(4000);
    await leave(network, HOST.uid);
    await advance(2000);
    for (let index = 0; index < 5; index++) await press(network.page(playerOf(3).uid), `late${index}`);
    const host = network.livePages().find((page) => page.game.isHost())!;
    host.stalled = true;
    await advance(1000);
    await press(network.page(THIRD.uid), "quiet");
    await advance(15_000);
    host.stalled = false;
    await advance(15_000);
    assert.equal(new Set(hostsSeen(network)).size, 1, `hosts ${hostsSeen(network)}`);
    const boards = network.livePages().map(({ board }) => JSON.stringify([Object.entries(board.slots).sort(), board.coins]));
    assert.equal(new Set(boards).size, 1, boards.join(" | "));
    const { slots, coins } = network.livePages()[0]!.board;
    const grown = Object.keys(slots);
    assert.equal(coins, START_COINS - SLOT_PRICE * grown.length);
    assert.deepEqual(
      [...network.reachedHost].filter((slot) => !grown.includes(slot)),
      [],
    );
    assert.ok(grown.includes("quiet"));
  });

  it("rides out lag spikes of 1 to 3 s with no new host and every press served once", async () => {
    const network = await roomOf(3);
    network.roundOn = true;
    const random = seededRandom(7);
    const spikes = [
      { from: elapsed() + 1000, seconds: 1 },
      { from: elapsed() + 6000, seconds: 2 },
      { from: elapsed() + 12_000, seconds: 3 },
    ];
    network.delays = () => {
      const spike = spikes.find(({ from, seconds }) => elapsed() >= from && elapsed() < from + seconds * 1000);
      return spike ? spike.from + spike.seconds * 1000 - elapsed() + random() * 200 : 0;
    };
    const from = elapsed();
    for (let index = 0; index < 6; index++) {
      await press(network.page(ASKER.uid), `spike${index}`);
      await advance(3000);
    }
    await advance(8000);
    assert.ok(
      hostsSeen(network).every((uid) => uid === HOST.uid),
      `hosts ${hostsSeen(network)}`,
    );
    assert.equal(linesSince(from, "nothing heard from").length, 0);
    for (let index = 0; index < 6; index++) assert.equal(servedTimes(network, `spike${index}`), 1);
  });

  it("serves a press once even when the asking page crashes right after pressing", async () => {
    const network = await roomOf(3);
    await press(network.page(THIRD.uid), "a1");
    crash(network, THIRD.uid);
    await advance(5000);
    assert.equal(servedTimes(network, "a1"), 1);
  });
});

describe("a request handler", () => {
  it("takes null for fromAdmin, as a world's own fake queue passes it, and reads it as not the owner's", () => {
    type Press = { want: string };
    const held: { handler?: Parameters<Requests<Press>["serve"]>[0] } = {};
    const fakeQueue: Requests<Press> = {
      dispose() {},
      send() {},
      serve(handler) {
        held.handler = handler;
      },
    };
    const owners: boolean[] = [];
    fakeQueue.serve((_request, _by, fromAdmin) => owners.push(fromAdmin === true));
    held.handler?.({ want: "press" }, HOST.uid, null);
    assert.deepEqual(owners, [false]);
  });
});
