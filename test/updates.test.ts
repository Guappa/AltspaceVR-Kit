import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import type { BuildStamp } from "../src/net/index.ts";
import {
  advance,
  closeRooms,
  elapsed,
  type FakePage,
  join,
  linesSince,
  Network,
  PATHS,
  type Player,
  runAs,
} from "./support/fakeRoom.ts";

const FIRST: BuildStamp = { id: "a1b2c3d", builtAt: 1_799_000_000_000, compatibility: 1, version: "1.0.0" };
const COMPATIBLE: BuildStamp = { id: "e4f5a6b", builtAt: 1_799_100_000_000, compatibility: 1, version: "1.1.0" };
const INCOMPATIBLE: BuildStamp = { id: "c7d8e9f", builtAt: 1_799_200_000_000, compatibility: 2, version: "2.0.0" };
const ANNA: Player = { uid: "uid-anna", name: "Anna" };
const BEN: Player = { uid: "uid-ben", name: "Ben" };
const CLEO: Player = { uid: "uid-cleo", name: "Cleo" };
const SETTLE_MS = 6000;
// a room learns of an upload from its live script about once a minute
const CHECK_MS = 61_000;

async function roomOnFirst(): Promise<{ network: Network; pages: FakePage[] }> {
  const network = new Network(FIRST);
  const pages = [await join(network, ANNA, FIRST)];
  await advance(SETTLE_MS);
  pages.push(await join(network, BEN, FIRST));
  await advance(SETTLE_MS);
  return { network, pages };
}

const noticesOf = (pages: readonly FakePage[]): string[][] => pages.map((page) => page.notices.map((notice) => notice.kind));

afterEach(closeRooms);

describe("a compatible update", () => {
  it("reaches a room through its live script with nobody new joining, once, and the room plays on", async () => {
    const { network, pages } = await roomOnFirst();
    network.liveBuild = COMPATIBLE;
    await advance(CHECK_MS * 2);
    assert.deepEqual(noticesOf(pages), [["compatible"], ["compatible"]]);
    assert.ok(pages.every((page) => !page.game.watchOnly));
    await runAs(pages[1]!, () => pages[1]!.requests.send({ plot: "rose", level: 1 }));
    await advance(2000);
    assert.equal(network.served.length, 1);
  });

  it("reaches a room as soon as a newer player joins, and the newer build runs the game", async () => {
    const { network, pages } = await roomOnFirst();
    network.liveBuild = COMPATIBLE;
    const cleo = await join(network, CLEO, COMPATIBLE);
    await advance(10_000);
    assert.deepEqual(noticesOf(pages), [["compatible"], ["compatible"]]);
    assert.deepEqual(cleo.notices, []);
    assert.ok(network.livePages().every((page) => page.game.host === CLEO.uid));
  });
});

describe("an incompatible update", () => {
  it("leaves the older pages only watching: they press nothing, write nothing they own and never host", async () => {
    const { network, pages } = await roomOnFirst();
    network.liveBuild = INCOMPATIBLE;
    const from = elapsed();
    await advance(CHECK_MS);
    assert.deepEqual(noticesOf(pages), [["incompatible"], ["incompatible"]]);
    assert.ok(pages.every((page) => page.game.watchOnly));
    const [anna, ben] = pages as [FakePage, FakePage];
    await runAs(ben, () => ben.requests.send({ plot: "rose", level: 1 }));
    await runAs(anna, () => anna.owned.write(anna.goldKey, 1));
    await advance(3000);
    assert.equal(network.served.length, 0);
    assert.notEqual(network.valueAt(PATHS.gold), 1);
    assert.equal(linesSince(from, `leaves "garden.gold" to the room's host`).length, 1);
    assert.ok(
      pages.every((page) => page.game.host === null),
      `hosts ${pages.map((page) => page.game.host)}`,
    );
  });

  it("has a host left watching hand the game on at once, before its own announcement comes back", async () => {
    const network = new Network(FIRST);
    const anna = await join(network, ANNA, FIRST);
    await advance(SETTLE_MS);
    network.liveBuild = INCOMPATIBLE;
    network.writeDelay = (page, path) => (page === anna && path.startsWith(PATHS.builds) ? 20_000 : 0);
    await join(network, CLEO, INCOMPATIBLE);
    await advance(2000);
    assert.equal(anna.game.watchOnly, true);
    assert.ok(
      network.livePages().every((page) => page.game.host === CLEO.uid),
      `hosts ${network.livePages().map((page) => page.game.host)}`,
    );
  });
});

describe("a forged announcement", () => {
  it("sends the room to its live script, which says nothing changed, so nobody stops playing", async () => {
    const { network, pages } = await roomOnFirst();
    const troll = await join(network, CLEO, FIRST);
    await advance(SETTLE_MS);
    await runAs(troll, () => troll.scene.SpaceStateSet(`${PATHS.builds}.${CLEO.uid}`, { ...INCOMPATIBLE, compatibility: 99 }));
    troll.stalled = true;
    await advance(5000);
    assert.deepEqual(noticesOf(pages), [[], []]);
    assert.ok(pages.every((page) => !page.game.watchOnly));
    assert.ok(pages.every((page) => page.game.host === ANNA.uid));
  });

  it("neither leads the line of hosts nor is handed the game when it asks for it", async () => {
    const { network, pages } = await roomOnFirst();
    const troll = await join(network, CLEO, FIRST);
    await advance(SETTLE_MS);
    await runAs(troll, () => troll.scene.SpaceStateSet(`${PATHS.builds}.${CLEO.uid}`, { ...FIRST, builtAt: 9e15 }));
    troll.stalled = true;
    await advance(150);
    assert.ok(pages.every((page) => page.builds.hostLine()[0] !== CLEO.uid));
    await runAs(troll, () => troll.scene.OneShot({ tag: `${PATHS.host}:handover`, request: true, host: ANNA.uid }));
    await advance(10_000);
    assert.ok(pages.every((page) => page.game.host === ANNA.uid));
    assert.equal(network.valueAt(PATHS.host), ANNA.uid);
  });
});
