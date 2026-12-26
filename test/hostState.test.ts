import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { type BuildStamp, guardOwned, phaseElapsed } from "../src/net/index.ts";
import { ONE_SHOT_BYTES, oneShotBytes } from "../src/sdk/index.ts";
import {
  advance,
  closeRooms,
  crash,
  elapsed,
  type FakePage,
  join,
  linesSince,
  Network,
  PATHS,
  type Player,
  runAs,
  SNAPSHOT_TAG,
} from "./support/fakeRoom.ts";

const BUILD: BuildStamp = { id: "a1b2c3d", builtAt: 1_799_000_000_000, compatibility: 1, version: "1.0.0" };
const HOST: Player = { uid: "uid-anna", name: "Anna" };
const GUEST: Player = { uid: "uid-ben", name: "Ben" };
const TROLL: Player = { uid: "uid-troll", name: "Troll" };
const SETTLE_MS = 6000;

async function roomWith(guests: readonly Player[]): Promise<{ network: Network; host: FakePage; pages: FakePage[] }> {
  const network = new Network(BUILD);
  const host = await join(network, HOST, BUILD);
  await advance(SETTLE_MS);
  const pages = [];
  for (const guest of guests) pages.push(await join(network, guest, BUILD));
  await advance(SETTLE_MS);
  return { network, host, pages };
}

const read = (page: FakePage, work: () => number | null): Promise<number | null> => runAs(page, work);

function trackedPlots(host: FakePage): { seen: unknown[]; write(value: Record<string, number>): Promise<void> } {
  const key = { path: PATHS.slots, feature: "Slots", current: () => host.board.slots };
  const owned = guardOwned(host.store, host.game, [key]);
  const seen: unknown[] = [];
  host.store.watch(key.path, (value) => seen.push(value));
  return {
    seen,
    write(value) {
      host.board.slots = value;
      return owned.write(key, value);
    },
  };
}

afterEach(closeRooms);

describe("keys the host owns", () => {
  it("puts back a sold slot when its already-echoed bought record is replayed within three seconds", async () => {
    const { network, host, pages } = await roomWith([GUEST]);
    const guest = pages[0]!;
    const slots = trackedPlots(host);
    const bought = { a1: 1 };
    await runAs(host, () => slots.write(bought));
    await advance(200);
    await runAs(host, () => slots.write({}));
    await advance(200);
    await runAs(guest, () => guest.scene.SpaceStateSet(PATHS.slots, bought));
    await advance(500);
    assert.deepEqual(host.board.slots, {});
    assert.equal(network.valueAt(PATHS.slots), undefined);
    assert.deepEqual(slots.seen, [bought, undefined, undefined]);
  });

  it("accepts two quick host writes whose echoes arrive in order", async () => {
    const { network, host } = await roomWith([]);
    const slots = trackedPlots(host);
    const from = elapsed();
    let deliveries = 0;
    network.stateDelays = (page, path) => (page === host && path === PATHS.slots ? ++deliveries * 200 : 0);
    await runAs(host, async () => {
      await slots.write({ a1: 1 });
      await slots.write({ a1: 2 });
    });
    await advance(700);
    assert.deepEqual(slots.seen, [{ a1: 1 }, { a1: 2 }]);
    assert.equal(linesSince(from, "changed by someone other").length, 0);
    assert.equal(network.writes.filter((write) => write.path === PATHS.slots && write.at >= from).length, 2);
  });

  it("puts back an older echo arriving after the newest one even when the newest matches the current value", async () => {
    const { network, host } = await roomWith([]);
    const slots = trackedPlots(host);
    const from = elapsed();
    let deliveries = 0;
    network.stateDelays = (page, path) => (page === host && path === PATHS.slots && ++deliveries === 1 ? 400 : 0);
    await runAs(host, async () => {
      await slots.write({ a1: 1 });
      await slots.write({ a1: 2 });
    });
    await advance(800);
    assert.deepEqual(slots.seen, [{ a1: 2 }, { a1: 2 }]);
    assert.deepEqual(network.valueAt(PATHS.slots), { a1: 2 });
    assert.equal(linesSince(from, "changed by someone other").length, 1);
  });

  it("are put back when anyone else writes them, logged once, and the host's game never acts on the stranger's value", async () => {
    const { network, host, pages } = await roomWith([GUEST, TROLL]);
    const [guest, troll] = pages as [FakePage, FakePage];
    const from = elapsed();
    for (let index = 1; index <= 4; index++) {
      await runAs(guest, () => guest.requests.send({ slot: `a1${index}`, level: 1 }));
      await advance(30);
    }
    await advance(3000);
    assert.equal(linesSince(from, "changed by someone other").length, 0);
    const coinsAfterPresses = host.board.coins;
    for (const forged of [99_999, 5000]) {
      await runAs(troll, () => troll.scene.SpaceStateSet(PATHS.coins, forged));
      await advance(3000);
    }
    assert.equal(host.board.coins, coinsAfterPresses);
    assert.equal(network.valueAt(PATHS.coins), coinsAfterPresses);
    assert.ok(network.livePages().every((page) => page.board.coins === coinsAfterPresses));
    assert.equal(linesSince(from, "changed by someone other").length, 1);
  });

  it("still puts back a stranger's later write when the echo of the host's earlier restore arrives after it", async () => {
    const { network, host, pages } = await roomWith([GUEST, TROLL]);
    const [guest, troll] = pages as [FakePage, FakePage];
    const kept = host.board.coins;
    network.stateDelays = (page, path) => (page === host && path === PATHS.coins && network.valueAt(path) === kept ? 500 : 0);
    for (let forged = 0; forged < 2; forged++) {
      await runAs(troll, () => troll.scene.SpaceStateSet(PATHS.coins, 222));
      await advance(300);
    }
    await advance(3000);
    assert.equal(host.board.coins, kept);
    assert.equal(network.valueAt(PATHS.coins), kept);
    assert.equal(guest.board.coins, kept);
  });

  it("are no longer put back, nor written, once the guard is disposed", async () => {
    const { network, host, pages } = await roomWith([GUEST]);
    const guest = pages[0]!;
    const key = { path: PATHS.slots, feature: "Slots", current: () => ({ a1: 1 }) };
    const owned = guardOwned(host.store, host.game, [key]);
    await runAs(host, () => owned.write(key, { a1: 1 }));
    await advance(500);
    owned.dispose();
    await runAs(guest, () => guest.scene.SpaceStateSet(PATHS.slots, { b2: 2 }));
    await advance(500);
    assert.deepEqual(network.valueAt(PATHS.slots), { b2: 2 });
    await runAs(host, () => owned.write(key, { a1: 3 }));
    await advance(500);
    assert.deepEqual(network.valueAt(PATHS.slots), { b2: 2 });
  });

  it("say through writeLanded whether a write reached the room, while write resolves with nothing", async () => {
    const { network, host, pages } = await roomWith([GUEST]);
    const key = { path: PATHS.slots, feature: "Slots", current: () => ({ a1: 1 }) };
    const owned = guardOwned(host.store, host.game, [key]);
    const shareGold = (): Promise<void> => owned.write(key, { a1: 1 });
    assert.equal(await runAs(host, shareGold), undefined);
    assert.equal(await runAs(host, () => owned.writeLanded(key, { a1: 2 })), true);
    assert.deepEqual(network.valueAt(PATHS.slots), { a1: 2 });
    assert.equal(
      await runAs(pages[0]!, () => guardOwned(pages[0]!.store, pages[0]!.game, [key]).writeLanded(key, { b2: 2 })),
      false,
    );
  });
});

describe("the snapshot link", () => {
  it("passes on the host's snapshots and never anyone else's", async () => {
    const { network, pages } = await roomWith([GUEST, TROLL]);
    const [guest, troll] = pages as [FakePage, FakePage];
    network.roundOn = true;
    await advance(2000);
    const heard = guest.board.snapshotsHeard;
    assert.ok(heard >= 3, `heard ${heard}`);
    network.roundOn = false;
    await advance(1000);
    const before = guest.board.snapshotsHeard;
    await runAs(troll, () => troll.scene.OneShot({ tag: SNAPSHOT_TAG, snapshot: 1, t: 0 }));
    await advance(1000);
    assert.equal(guest.board.snapshotsHeard, before);
  });

  it("keeps back a snapshot the app's one-shot limit would drop, and says so", async () => {
    const { host, pages } = await roomWith([GUEST]);
    const [guest] = pages as [FakePage];
    const before = guest.board.snapshotsHeard;
    const from = elapsed();
    await runAs(host, () => host.link.send({ snapshot: 1, t: 0, padding: "x".repeat(ONE_SHOT_BYTES) }));
    await advance(500);
    assert.equal(guest.board.snapshotsHeard, before);
    assert.equal(linesSince(from, "over the app's 4089-byte limit").length, 1);
    assert.equal(oneShotBytes({ text: "é" }), '{"text":"é"}'.length + 1);
  });

  it("lets a page whose clock is 30 s off read the host's break as the host counts it", async () => {
    const { pages } = await roomWith([{ ...GUEST, skew: 30_000 }]);
    const [guest] = pages as [FakePage];
    await advance(12_300);
    const hostCount = elapsed() / 1000;
    const guestCount = await read(guest, () => phaseElapsed(guest.link.heardPhase(), "break", Date.now()));
    assert.ok(guestCount !== null && Math.abs(guestCount - hostCount) < 0.2, `host ${hostCount}, guest ${guestCount}`);
    assert.equal(await read(guest, () => phaseElapsed(guest.link.heardPhase(), "round", Date.now())), null);
  });

  it("says a page has caught up only once it has heard the current host's game", async () => {
    const { network, host, pages } = await roomWith([GUEST]);
    const [guest] = pages as [FakePage];
    assert.equal(guest.link.caughtUp(), true);
    assert.equal(host.link.caughtUp(), false);
    network.drops = () => true;
    await advance(3000);
    assert.equal(guest.link.caughtUp(), false);
  });
});

describe("a page that starts after the app handed the room over", () => {
  it("keeps the game of a player who was alone and comes straight back", async () => {
    const network = new Network(BUILD);
    network.pagesStartLate = true;
    await join(network, HOST, BUILD);
    await advance(8000);
    const resets = network.resets;
    crash(network, HOST.uid);
    await advance(2000);
    await join(network, HOST, BUILD);
    await advance(8000);
    assert.equal(network.resets, resets);
  });
});
