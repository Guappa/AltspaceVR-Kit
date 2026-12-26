import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import type { BuildStamp } from "../src/net/index.ts";
import {
  advance,
  crash,
  closeRooms,
  cutOff,
  elapsed,
  hostsSeen,
  join,
  linesSince,
  Network,
  PATHS,
  runAs,
  SNAPSHOT_TAG,
} from "./support/fakeRoom.ts";

const BUILD: BuildStamp = { id: "first", builtAt: 1, compatibility: 1, version: "1.0.0" };
const HOST = { uid: "host", name: "Host" };
const GUEST = { uid: "guest", name: "Guest" };
const WATCHER = { uid: "watcher", name: "Watcher" };
const HANDOVER_TAG = `${PATHS.host}:handover`;

async function hostedRoom(handoverTag?: string): Promise<Network> {
  const network = new Network(BUILD);
  network.handoverTag = handoverTag;
  await join(network, HOST, BUILD);
  await advance(6000);
  await join(network, GUEST, BUILD);
  await join(network, WATCHER, BUILD);
  await advance(6000);
  return network;
}

afterEach(closeRooms);

describe("the host key", () => {
  it("refuses an eligible player's repeated claims on every honest page and restores the key, logging the name once", async () => {
    const network = await hostedRoom();
    const guest = network.page(GUEST.uid);
    assert.ok(guest.builds.hostLine().includes(GUEST.uid));
    const from = elapsed();
    for (let attempt = 0; attempt < 3; attempt++) {
      await runAs(guest, () => guest.scene.SpaceStateSet(PATHS.host, GUEST.uid));
      await advance(160);
      assert.ok(hostsSeen(network).every((host) => host === HOST.uid));
      await advance(160);
      assert.equal(network.valueAt(PATHS.host), HOST.uid);
    }
    const refused = linesSince(from, "claim naming Guest (", ") was refused");
    assert.equal(refused.length, 1);
    assert.match(refused[0]!.line, /cheat or a broken page/);
  });

  it("also restores claims outside the line and attempts to clear the host", async () => {
    const network = await hostedRoom();
    const guest = network.page(GUEST.uid);
    for (const value of ["absent", null, { invalid: true }]) {
      await runAs(guest, () => guest.scene.SpaceStateSet(PATHS.host, value));
      await advance(500);
      assert.ok(hostsSeen(network).every((host) => host === HOST.uid));
      assert.equal(network.valueAt(PATHS.host), HOST.uid);
    }
  });

  it("forgets a refused attempt to clear the host once someone leaves, as it does a claimant who left", async () => {
    const network = await hostedRoom();
    const guest = network.page(GUEST.uid);
    const from = elapsed();
    await runAs(guest, () => guest.scene.SpaceStateSet(PATHS.host, null));
    await advance(500);
    crash(network, WATCHER.uid);
    await advance(3000);
    await runAs(guest, () => guest.scene.SpaceStateSet(PATHS.host, null));
    await advance(500);
    assert.equal(linesSince(from, "claim naming no host (null) was refused").length, 2);
    assert.equal(network.valueAt(PATHS.host), HOST.uid);
  });

  it("ignores a forged alive stamp and handover from a sender other than the current host", async () => {
    const network = await hostedRoom();
    const guest = network.page(GUEST.uid);
    await runAs(guest, async () => {
      await guest.scene.SpaceStateSet(PATHS.alive, { uid: GUEST.uid, at: Date.now() });
      await guest.scene.OneShot({ tag: HANDOVER_TAG, host: GUEST.uid, fromId: network.page(HOST.uid).sessionId });
      await guest.scene.OneShot({ tag: HANDOVER_TAG, request: true, host: HOST.uid });
      await guest.scene.SpaceStateSet(PATHS.host, GUEST.uid);
    });
    await advance(1000);
    assert.ok(hostsSeen(network).every((host) => host === HOST.uid));
    assert.equal(network.valueAt(PATHS.host), HOST.uid);
  });

  it("lets only the line's next player take over from a host that's gone, so a console claim can't jump in", async () => {
    const network = await hostedRoom();
    const [next, other] = network
      .page(GUEST.uid)
      .builds.hostLine()
      .filter((uid) => uid !== HOST.uid);
    assert.ok(next && other);
    const jumper = network.page(other);
    const honest = network.livePages().filter((page) => page !== jumper && page.uid !== HOST.uid);
    const claim = runAs(jumper, () => jumper.scene.SpaceStateSet(PATHS.host, other));
    crash(network, HOST.uid);
    await claim;
    for (let step = 0; step < 160; step++) {
      if (step % 8 === 0) await runAs(jumper, () => jumper.scene.SpaceStateSet(PATHS.host, other));
      await advance(50);
      assert.ok(honest.every((page) => page.game.host !== other));
    }
    assert.ok(honest.every((page) => page.game.host === next));
  });

  it("hands over while the old host is still present, using a custom channel", async () => {
    const tag = "custom-handover";
    const network = await hostedRoom(tag);
    const host = network.page(HOST.uid);
    await runAs(host, () => host.handover.handOver());
    await advance(500);
    assert.ok(hostsSeen(network).every((uid) => uid === GUEST.uid));
    assert.ok(network.members.some((member) => member.uid === HOST.uid));
    assert.ok(network.oneShots.some((shot) => shot.from === HOST.uid && shot.tag === tag));
  });

  it("waits for the authenticated handover when the key arrives first", async () => {
    const network = await hostedRoom();
    network.delays = ({ message }) => (message.tag === HANDOVER_TAG ? 800 : 0);
    const host = network.page(HOST.uid);
    await runAs(host, () => host.handover.handOver());
    await advance(500);
    assert.equal(network.page(WATCHER.uid).game.host, HOST.uid);
    await advance(500);
    assert.ok(hostsSeen(network).every((uid) => uid === GUEST.uid));
  });

  it("recovers a lost handover from the old host's silence without claiming over the new host", async () => {
    const network = await hostedRoom();
    network.drops = ({ to, message }) => to.uid === WATCHER.uid && message.tag === HANDOVER_TAG;
    const host = network.page(HOST.uid);
    const from = elapsed();
    await runAs(host, () => host.handover.handOver());
    await advance(12_000);
    assert.ok(hostsSeen(network).every((uid) => uid === GUEST.uid));
    const written = network.writes.filter((write) => write.path === PATHS.host && write.at >= from);
    assert.deepEqual([...new Set(written.map((write) => write.value))], [GUEST.uid]);
  });

  it("takes over a silent host despite forged fresh alive stamps and beats from another sender", async () => {
    const network = await hostedRoom();
    const watcher = network.page(WATCHER.uid);
    cutOff(network.page(HOST.uid));
    for (let seconds = 0; seconds < 8; seconds++) {
      await runAs(watcher, async () => {
        await watcher.scene.SpaceStateSet(PATHS.alive, { uid: HOST.uid, at: Date.now() });
        await watcher.scene.OneShot({ tag: SNAPSHOT_TAG, beat: 1, phase: "break", elapsed: 0 });
      });
      await advance(1000);
    }
    assert.equal(network.page(GUEST.uid).game.host, GUEST.uid);
    assert.equal(watcher.game.host, GUEST.uid);
  });
});
