import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { untilInRoom } from "../src/net/arrival.ts";
import {
  advance,
  asScene,
  closeRooms,
  crash,
  elapsed,
  type FakePage,
  hostsSeen,
  join,
  leave,
  linesSince,
  Network,
  PATHS,
  runAs,
  startLoading,
} from "./support/fakeRoom.ts";

const BUILD = { id: "first", builtAt: 1, compatibility: 1, version: "1.0.0" };
const NEWCOMER = { uid: "a-newcomer", name: "Newcomer" };
const LOADS_MS = 8000;

async function runningRoom() {
  const network = new Network(BUILD);
  await join(network, { uid: "host", name: "Host" }, BUILD);
  await advance(6000);
  await join(network, { uid: "guest", name: "Guest" }, BUILD);
  await advance(6000);
  return { network, resets: network.resets };
}

const hostWrites = (network: Network, page: FakePage): number =>
  network.writes.filter(({ path, by }) => path === PATHS.host && by === page.uid).length;

afterEach(closeRooms);

describe("a page that starts in the loading screen", () => {
  for (const valuesAfterMs of [0, 500, 5000])
    it(`follows the room's host when the values come ${valuesAfterMs} ms after the player`, async () => {
      const { network, resets } = await runningRoom();
      const page = await startLoading(network, NEWCOMER, BUILD, { loadsMs: LOADS_MS, valuesAfterMs });
      await advance(LOADS_MS - 1000);
      assert.equal(page.game.host, null, "nobody hosts as far as a page outside the room knows");
      await advance(3000);
      assert.deepEqual(hostsSeen(network), ["host", "host", "host"]);
      await advance(60_000);
      assert.deepEqual(hostsSeen(network), ["host", "host", "host"]);
      assert.equal(hostWrites(network, page), 0);
      assert.equal(network.resets, resets);
    });

  it("runs an empty room within a second or so of its player getting in", async () => {
    const network = new Network(BUILD);
    const page = await startLoading(network, NEWCOMER, BUILD, { loadsMs: LOADS_MS });
    await advance(LOADS_MS + 1500);
    assert.equal(page.game.isHost(), true);
    await advance(10_000);
    assert.equal(network.resets, 1);
  });

  it("follows the room's host when the values come long before the player", async () => {
    const { network, resets } = await runningRoom();
    const page = await startLoading(network, NEWCOMER, BUILD, { loadsMs: 60_000, valuesAfterMs: -50_000 });
    await advance(120_000);
    assert.deepEqual(hostsSeen(network), ["host", "host", "host"]);
    assert.equal(hostWrites(network, page), 0);
    assert.equal(network.resets, resets);
  });

  it("waits out a download of ten minutes", async () => {
    const { network, resets } = await runningRoom();
    const page = await startLoading(network, NEWCOMER, BUILD, { loadsMs: 600_000 });
    await advance(599_000);
    assert.equal(page.game.host, null);
    await advance(3000);
    assert.equal(page.game.host, "host");
    assert.equal(network.resets, resets);
  });

  for (const [how, goes] of [
    ["leaves", leave],
    ["crashes", async (network: Network, uid: string) => crash(network, uid)],
  ] as const) {
    it(`follows the next host when the one before ${how} while it loads`, async () => {
      const { network } = await runningRoom();
      await startLoading(network, NEWCOMER, BUILD, { loadsMs: LOADS_MS });
      await advance(LOADS_MS / 2);
      await goes(network, "host");
      await advance(30_000);
      assert.deepEqual(hostsSeen(network), ["guest", "guest"]);
    });

    it(`takes the game over when the only other player ${how} between its arrival and the room's values`, async () => {
      const { network } = await runningRoom();
      crash(network, "guest");
      const page = await startLoading(network, NEWCOMER, BUILD, { loadsMs: LOADS_MS, valuesAfterMs: 3000 });
      await advance(LOADS_MS + 200);
      await goes(network, "host");
      await advance(15_000);
      assert.equal(page.game.isHost(), true);
    });
  }

  it("goes on by itself, and says so, when the room can't be joined", async () => {
    const network = new Network(BUILD);
    const page = await startLoading(network, NEWCOMER, BUILD, { loadsMs: LOADS_MS, neverJoins: true });
    await advance(LOADS_MS + 19_000);
    assert.equal(page.handover, undefined);
    const from = elapsed();
    await advance(2000);
    assert.ok(page.handover);
    const askedAt = elapsed();
    await untilInRoom(asScene(page.scene), page.store);
    assert.equal(elapsed(), askedAt, "a second feature waits no longer than the first did");
    assert.equal(linesSince(from, "WARN", "Reading the room's shared values").length, 1);
  });

  it("waits for nothing once the player is in the room, whether or not its values have come", async () => {
    const network = new Network(BUILD);
    network.joining = true;
    const from = elapsed();
    const page = await join(network, NEWCOMER, BUILD);
    assert.equal(elapsed(), from);
    assert.ok(page.handover);
    await runAs(page, () => page.handover.handOver());
  });
});
