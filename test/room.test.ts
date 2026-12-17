import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import type { BuildStamp } from "../src/net/index.ts";
import {
  advance,
  closeRooms,
  crash,
  cutOff,
  elapsed,
  type FakePage,
  hostsSeen,
  join,
  leave,
  linesSince,
  Network,
  PATHS,
  type Player,
  reconnect,
  runAs,
} from "./support/fakeRoom.ts";

const FIRST: BuildStamp = { id: "a1b2c3d", builtAt: 1_799_000_000_000, compatibility: 1, version: "1.0.0" };
const NEWER: BuildStamp = { id: "e4f5a6b", builtAt: 1_799_100_000_000, compatibility: 1, version: "1.1.0" };

const ANNA: Player = { uid: "uid-anna", name: "Anna" };
const BEN: Player = { uid: "uid-ben", name: "Ben" };
const CLEO: Player = { uid: "uid-cleo", name: "Cleo" };
const DARA: Player = { uid: "uid-dara", name: "Dara" };

// how long a room takes to settle on who is in it before it elects
const SETTLE_MS = 6000;

async function roomOf(players: readonly Player[], build = FIRST): Promise<Network> {
  const network = new Network(build);
  const [first, ...rest] = players;
  await join(network, first!, build);
  await advance(SETTLE_MS);
  for (const player of rest) await join(network, player, build);
  await advance(SETTLE_MS);
  return network;
}

const agreeOn = (network: Network, uid: string): boolean => hostsSeen(network).every((host) => host === uid);
const hostWritesSince = (network: Network, from: number): unknown[] =>
  network.writes.filter((write) => write.path === PATHS.host && write.at >= from).map((write) => write.value);
const runningPages = (network: Network): FakePage[] => network.livePages().filter((page) => page.game.isHost());

afterEach(closeRooms);

describe("host election", () => {
  it("names one host that every page agrees on", async () => {
    const network = await roomOf([ANNA, BEN, CLEO]);
    assert.ok(agreeOn(network, ANNA.uid), `hosts ${hostsSeen(network)}`);
    assert.equal(runningPages(network).length, 1);
  });

  it("hands the game to the next in line when the host leaves", async () => {
    const network = await roomOf([ANNA, BEN, CLEO]);
    const from = elapsed();
    await leave(network, ANNA.uid);
    await advance(1000);
    assert.ok(agreeOn(network, BEN.uid), `hosts ${hostsSeen(network)}`);
    const claims = hostWritesSince(network, from);
    assert.ok(claims.length > 0 && claims.every((claim) => claim === BEN.uid), `claims ${claims}`);
  });

  it("passes over a host that crashed out, once the room hears they left", async () => {
    const network = await roomOf([ANNA, BEN, CLEO]);
    crash(network, ANNA.uid);
    await advance(5000);
    assert.ok(agreeOn(network, BEN.uid), `hosts ${hostsSeen(network)}`);
  });

  it("elects while its own build announcement is still retrying", async () => {
    const network = new Network(FIRST);
    network.stateError = (_page, path) => (path.startsWith(PATHS.builds) && elapsed() < 20_000 ? "not_connected" : null);
    const anna = await join(network, ANNA, FIRST);
    await advance(1000);
    assert.equal(anna.game.isHost(), true);
    assert.equal(network.valueAt(PATHS.host), ANNA.uid);
  });
});

describe("a silent host", () => {
  async function silentFor(ms: number): Promise<{ network: Network; from: number }> {
    const network = await roomOf([ANNA, BEN, CLEO]);
    network.roundOn = true;
    await advance(2000);
    const from = elapsed();
    const anna = network.page(ANNA.uid);
    cutOff(anna);
    await advance(ms);
    reconnect(network, anna);
    await advance(20_000);
    return { network, from };
  }

  it("keeps the game through a 3 s drop, with no claim on the role", async () => {
    const { network, from } = await silentFor(3000);
    assert.ok(agreeOn(network, ANNA.uid), `hosts ${hostsSeen(network)}`);
    assert.deepEqual(hostWritesSince(network, from), []);
  });

  it("is taken over by the next in line after 5 s of silence, and never takes the role back", async () => {
    const { network, from } = await silentFor(8000);
    assert.ok(agreeOn(network, BEN.uid), `hosts ${hostsSeen(network)}`);
    assert.equal(runningPages(network).length, 1);
    const claims = hostWritesSince(network, from);
    assert.ok(claims.length >= 1 && claims.every((claim) => claim === BEN.uid || claim === ANNA.uid), `claims ${claims}`);
    assert.equal(network.valueAt(PATHS.host), BEN.uid);
    assert.equal(linesSince(from, "nothing heard from Anna").length, 1);
  });
});

describe("a split room", () => {
  it("reconciles two running hosts even when the returning host's queued claim arrives with its resync", async () => {
    const network = await roomOf([ANNA, BEN, CLEO]);
    const ben = network.page(BEN.uid);
    cutOff(ben);
    await advance(8000);
    await runAs(ben, () =>
      ben.scene.emit("space-state", {
        full: false,
        changes: [{ path: PATHS.host, value: BEN.uid, deleted: false }],
      }),
    );
    await advance(6000);
    assert.equal(runningPages(network).length, 2);
    reconnect(network, ben);
    const healedAt = elapsed();
    await advance(10_000);
    assert.ok(agreeOn(network, ANNA.uid), `hosts ${hostsSeen(network)}`);
    assert.equal(runningPages(network).length, 1);
    assert.equal(hostWritesSince(network, healedAt + 1000).length, 0);
  });

  it("heals onto the last claim written, with one host and no claims war", async () => {
    const network = await roomOf([ANNA, BEN, CLEO, DARA]);
    network.roundOn = true;
    const ben = network.page(BEN.uid);
    cutOff(ben);
    await advance(1000);
    crash(network, ANNA.uid);
    await advance(12_000);
    reconnect(network, ben);
    const healedAt = elapsed();
    await advance(10_000);
    const last = network.valueAt(PATHS.host) as string;
    assert.ok(agreeOn(network, last), `hosts ${hostsSeen(network)}, key ${last}`);
    assert.equal(runningPages(network).length, 1);
    assert.ok(hostWritesSince(network, healedAt + 1000).length <= 1);
    assert.equal(new Set(network.livePages().map((page) => page.board.coins)).size, 1);
  });
});

describe("an empty room", () => {
  // a room whose first player started its fresh game and grew a slot since; resets count from here
  async function grownRoom(): Promise<{ network: Network; resetsBefore: number }> {
    const network = await roomOf([ANNA]);
    const anna = network.page(ANNA.uid);
    await runAs(anna, () => anna.store.write(`${PATHS.slots}.a1`, 3, "Slots"));
    await advance(3000);
    return { network, resetsBefore: network.resets };
  }

  it("keeps the game for a solo player whose connection drops and comes back 6 s later", async () => {
    const { network, resetsBefore } = await grownRoom();
    crash(network, ANNA.uid);
    await advance(6000);
    await join(network, ANNA, FIRST);
    await advance(7000);
    assert.equal(network.resets, resetsBefore);
    assert.equal(network.page(ANNA.uid).board.slots.a1, 3);
  });

  it("keeps the game for someone arriving alone while its host reloads for a new version", async () => {
    const { network, resetsBefore } = await grownRoom();
    crash(network, ANNA.uid);
    await advance(30_000);
    await join(network, DARA, FIRST);
    await advance(7000);
    assert.equal(network.resets, resetsBefore);
    assert.equal(network.page(DARA.uid).board.slots.a1, 3);
  });

  it("starts fresh for someone else arriving alone in a room its host left over two minutes ago", async () => {
    const { network, resetsBefore } = await grownRoom();
    crash(network, ANNA.uid);
    await advance(121_000);
    await join(network, DARA, FIRST);
    await advance(7000);
    assert.equal(network.resets, resetsBefore + 1);
  });

  it("never starts fresh for a joiner with others present", async () => {
    const { network, resetsBefore } = await grownRoom();
    await join(network, CLEO, FIRST);
    await advance(7000);
    assert.equal(network.resets, resetsBefore);
    assert.equal(network.page(CLEO.uid).board.slots.a1, 3);
  });
});

describe("a newer build", () => {
  it("takes the role from an older host once it has heard the game, and the older page follows", async () => {
    const network = await roomOf([ANNA, BEN]);
    const from = elapsed();
    network.liveBuild = NEWER;
    await join(network, CLEO, NEWER);
    await advance(10_000);
    assert.ok(agreeOn(network, CLEO.uid), `hosts ${hostsSeen(network)}`);
    assert.ok(network.livePages().every((page) => !page.game.watchOnly));
    assert.ok(network.oneShots.some((shot) => shot.from === ANNA.uid && shot.tag === `${PATHS.host}:handover`));
    assert.ok(
      network.writes.some(
        (write) => write.at >= from && write.path === PATHS.host && write.by === ANNA.uid && write.value === CLEO.uid,
      ),
    );
  });
});
