import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import {
  advance,
  closeRooms,
  crash,
  elapsed,
  hang,
  hostsSeen,
  join,
  linesSince,
  Network,
  PATHS,
  runAs,
  SNAPSHOT_TAG,
} from "./support/fakeRoom.ts";

const BUILD = { id: "first", builtAt: 1, compatibility: 1, version: "1.0.0" };

async function hostedRoom() {
  const network = new Network(BUILD);
  const host = await join(network, { uid: "host", name: "Host" }, BUILD);
  await advance(6000);
  const guest = await join(network, { uid: "guest", name: "Guest" }, BUILD);
  await advance(6000);
  return { network, host, guest };
}

function assertNoHostClaims(network: Network, from: number): void {
  assert.deepEqual(
    network.writes.filter((write) => write.at >= from && write.path === PATHS.host),
    [],
  );
}

async function untilHosting(page: { game: { isHost(): boolean } }): Promise<void> {
  for (let step = 0; step < 80 && !page.game.isHost(); step++) await advance(100);
  assert.equal(page.game.isHost(), true);
}

afterEach(closeRooms);

describe("two builds that both host after the live check failed", () => {
  it("ends on one host once the older build's page reads the live build again", async () => {
    const network = new Network(BUILD);
    const newer = { ...BUILD, id: "second", builtAt: 2 };
    const answerLive = globalThis.fetch;
    let reachable = false;
    globalThis.fetch = async (...request) => {
      if (!reachable) throw new TypeError("Failed to fetch");
      return answerLive(...request);
    };
    const host = await join(network, { uid: "host", name: "Host" }, BUILD);
    await advance(6000);
    const older = await join(network, { uid: "older", name: "Older" }, BUILD);
    await advance(6000);
    network.liveBuild = newer;
    const latest = await join(network, { uid: "latest", name: "Latest" }, newer);
    await advance(20_000);
    crash(network, host.uid);
    await advance(60_000);
    assert.deepEqual(
      [older.game.isHost(), latest.game.isHost()],
      [true, true],
      "each build elects its own while neither is vouched for",
    );
    reachable = true;
    await advance(120_000);
    assert.deepEqual([older.game.host, latest.game.host], [latest.uid, latest.uid]);
    assert.equal(network.valueAt(PATHS.host), latest.uid);
  });
});

describe("a connection that hangs through a takeover", () => {
  const pageBeats = (page: Awaited<ReturnType<typeof join>>) =>
    runAs(page, () => page.link.beat({ id: "break", elapsedSeconds: 1 }));

  it("ends on the one host everyone else followed, with the cut-off page showing that host's game", async () => {
    const { network, host, guest } = await hostedRoom();
    const watcher = await join(network, { uid: "watcher", name: "Watcher" }, BUILD);
    await advance(6000);
    hang(host, 12_000);
    await untilHosting(guest);
    await runAs(watcher, () => watcher.requests.send({ slot: "a1", level: 1 }));
    await runAs(host, () => host.requests.send({ slot: "b1", level: 1 }));
    await runAs(host, () => host.requests.send({ slot: "b1", level: 2 }));
    await advance(6000);
    assert.equal(host.game.isHost() && guest.game.isHost(), true, "each page runs the room while the connection hangs");
    await advance(16_000);
    assert.deepEqual(hostsSeen(network), [guest.uid, guest.uid, guest.uid]);
    assert.equal(network.valueAt(PATHS.host), guest.uid);
    assert.equal(guest.board.slots.a1, 1, "a press served by the new host stands");
    assert.deepEqual([host.board.coins, watcher.board.coins, network.valueAt(PATHS.coins)], Array(3).fill(guest.board.coins));
    assert.equal(linesSince(0, "have both been running the game").length, 1);
  });

  for (const seconds of [4, 8, 16, 45])
    it(`leaves one host after a ${seconds} s hang of the host, then of its successor`, async () => {
      const { network, host, guest } = await hostedRoom();
      await join(network, { uid: "watcher", name: "Watcher" }, BUILD);
      await advance(6000);
      for (const page of [host, guest]) {
        hang(page, seconds * 1000);
        await advance(seconds * 1000 + 25_000);
        const hosts = new Set(hostsSeen(network));
        assert.equal(hosts.size, 1, `hosts ${[...hosts]}`);
        assert.ok(hosts.has(network.valueAt(PATHS.host) as string));
      }
    });

  it("hands the game back to the host it replaced when that page never gives way", async () => {
    const { network, host, guest } = await hostedRoom();
    network.delays = ({ to }) => (to === guest ? 20_000 : 0);
    network.stateDelays = (page, path) =>
      page === guest && path === PATHS.host && network.valueAt(path) === host.uid ? 20_000 : 0;
    await untilHosting(guest);
    await advance(7000);
    network.delays = () => 0;
    await advance(8000);
    assert.equal(host.game.isHost() && guest.game.isHost(), true);
    await advance(20_000);
    assert.deepEqual(hostsSeen(network), [host.uid, host.uid]);
    assert.equal(network.valueAt(PATHS.host), host.uid);
  });

  it("never gives a healthy host's game to a page that only claims it and beats", async () => {
    const { network, host, guest } = await hostedRoom();
    for (let second = 0; second < 40; second++) {
      await runAs(guest, () => guest.scene.SpaceStateSet(PATHS.host, guest.uid));
      await runAs(guest, () => guest.scene.SpaceStateSet(PATHS.alive, { uid: guest.uid, at: Date.now() }));
      await pageBeats(guest);
      await advance(1000);
      assert.equal(host.game.host, host.uid);
    }
    assert.equal(network.valueAt(PATHS.host), host.uid);
  });
});

describe("a reset during a slow connection", () => {
  it("withdraws a racing claim when the sitting host refuses it and drops every later owned write", async () => {
    const { network, host, guest } = await hostedRoom();
    network.delays = ({ to, message }) => (to === guest && message.tag === SNAPSHOT_TAG ? 15_000 : 0);
    network.stateDelays = (page, path) => (page === host && path === PATHS.host ? 500 : 0);
    await untilHosting(guest);
    guest.board.coins = 9;
    await runAs(guest, () => guest.owned.write(guest.coinsKey, 9));
    await advance(1500);
    assert.equal(guest.game.isHost(), false);
    assert.equal(guest.game.host, host.uid);
    const from = elapsed();
    await runAs(guest, () => guest.owned.write(guest.coinsKey, 1));
    await advance(2000);
    assert.deepEqual(
      network.writes.filter((write) => write.at >= from && write.by === guest.uid),
      [],
    );
    assert.equal(network.valueAt(PATHS.coins), host.board.coins);
    await runAs(guest, () => guest.requests.send({ slot: "a1", level: 1 }));
    await advance(500);
    assert.equal(host.board.slots.a1, 1);
  });

  it("does not claim while forty own writes queue and the host's beats wait behind the burst", async () => {
    const { network, host, guest } = await hostedRoom();
    const from = elapsed();
    network.writeDelay = (page) => (page === guest ? 9000 : 0);
    network.delays = ({ to }) => (to === guest ? 9000 : 0);
    await runAs(guest, () => {
      for (let index = 0; index < 40; index++) void guest.store.write(`reset.${index}`, index, "Reset");
    });
    await advance(15_000);
    assert.equal(guest.game.host, host.uid);
    assertNoHostClaims(network, from);
  });

  it("does not claim while its own writes are rate limited", async () => {
    const { network, host, guest } = await hostedRoom();
    const from = elapsed();
    network.stateError = (page) => (page === guest && elapsed() - from < 9000 ? "rate_limited" : null);
    network.delays = ({ to }) => (to === guest ? 9000 : 0);
    await runAs(guest, () => {
      void guest.store.write("reset.ready", true, "Reset");
    });
    await advance(16_000);
    assert.equal(guest.game.host, host.uid);
    assertNoHostClaims(network, from);
    assert.equal(network.valueAt("reset.ready"), true);
  });

  it("gives a frozen page a fresh grace even when state callbacks run before its silence timer", async () => {
    const { network, host, guest } = await hostedRoom();
    const from = elapsed();
    guest.stalled = true;
    await advance(8000);
    guest.stalled = false;
    await runAs(guest, () =>
      guest.scene.emit("space-state", {
        full: false,
        changes: [{ path: PATHS.host, value: guest.uid, deleted: false }],
      }),
    );
    await advance(4000);
    assert.equal(guest.game.host, host.uid);
    assertNoHostClaims(network, from);
  });

  it("withdraws on a delayed beat even after its own claim echo and before the refusal arrives", async () => {
    const { network, host, guest } = await hostedRoom();
    network.delays = ({ to }) => (to === guest ? 6500 : 0);
    network.stateDelays = (page, path) =>
      page === guest && path === PATHS.host && network.valueAt(path) === host.uid ? 20_000 : 0;
    for (let step = 0; step < 70 && !guest.game.isHost(); step++) await advance(100);
    assert.equal(guest.game.isHost(), true);
    await advance(2500);
    assert.equal(guest.game.host, host.uid);
    assert.equal(guest.game.isHost(), false);
    assert.equal(network.valueAt(PATHS.host), host.uid);
  });

  it("cancels a rate-limited claim before its echo when a delayed beat arrives", async () => {
    const { network, host, guest } = await hostedRoom();
    const from = elapsed();
    network.delays = ({ to }) => (to === guest ? 6500 : 0);
    network.stateError = (page, path) =>
      page === guest && path === PATHS.host && elapsed() - from < 9000 ? "rate_limited" : null;
    await advance(14_000);
    assert.equal(guest.game.host, host.uid);
    assert.deepEqual(
      network.writes.filter((write) => write.at >= from && write.path === PATHS.host && write.value === guest.uid),
      [],
    );
  });

  it("does not withdraw for a delayed beat from a host that left", async () => {
    const { network, host, guest } = await hostedRoom();
    network.delays = ({ to }) => (to === guest ? 8000 : 0);
    await advance(1000);
    crash(network, host.uid);
    await advance(12_000);
    assert.equal(guest.game.isHost(), true);
    assert.equal(network.valueAt(PATHS.host), guest.uid);
  });

  it("keeps an authenticated handover that arrives during its silence claim despite delayed old beats", async () => {
    const { network, host, guest } = await hostedRoom();
    network.delays = ({ to, message }) => (to === guest && message.tag === SNAPSHOT_TAG ? 8000 : 0);
    network.stateDelays = (page, path) => (page === host && path === PATHS.host ? 2000 : 0);
    await untilHosting(guest);
    await runAs(host, () => host.handover.handOver());
    await advance(10_000);
    assert.equal(guest.game.isHost(), true);
    assert.equal(host.game.host, guest.uid);
    assert.equal(network.valueAt(PATHS.host), guest.uid);
  });

  it("defers silence after applying a map change even without a long frame", async () => {
    const { network, host, guest } = await hostedRoom();
    const from = elapsed();
    network.delays = ({ to }) => (to === guest ? 7000 : 0);
    await advance(4000);
    await runAs(guest, () => guest.handover.deferSilence());
    await advance(7000);
    assert.equal(guest.game.host, host.uid);
    assertNoHostClaims(network, from);
  });

  it("limits both guards to one restore per key a second during a claim episode", async () => {
    const { network, host, guest } = await hostedRoom();
    network.delays = ({ to }) => (to === guest ? 30_000 : 0);
    network.stateDelays = (page, path) =>
      page === guest && path === PATHS.host && network.valueAt(path) === host.uid ? 4000 : 0;
    await untilHosting(guest);
    assert.ok(host.game.claimEpisode);
    const from = elapsed();
    guest.board.coins = 9;
    await runAs(guest, () => guest.owned.write(guest.coinsKey, 9));
    await advance(3000);
    assert.equal(guest.game.isHost(), true);
    assert.ok(network.writes.filter((write) => write.at >= from && write.path === PATHS.coins).length <= 7);
    await advance(2000);
    assert.equal(guest.game.isHost(), false);
  });

  it("keeps restoring one key at most once a second after the claim episode expires with both pages still hosting", async () => {
    const { network, host, guest } = await hostedRoom();
    network.delays = ({ to }) => (to === guest ? 90_000 : 0);
    network.stateDelays = (page, path) =>
      page === guest && path === PATHS.host && network.valueAt(path) === host.uid ? 90_000 : 0;
    await untilHosting(guest);
    guest.board.coins = 9;
    await runAs(guest, () => guest.owned.write(guest.coinsKey, 9));
    await advance(35_000);
    assert.equal(host.game.claimEpisode, undefined);
    assert.equal(guest.game.claimEpisode, undefined);
    for (let window = 0; window < 4; window++) {
      const from = elapsed();
      await advance(5000);
      assert.equal(host.game.isHost() && guest.game.isHost(), true);
      for (const page of [host, guest]) {
        const restores = network.writes.filter(
          (write) => write.at >= from && write.by === page.uid && write.path === PATHS.coins,
        );
        assert.ok(restores.length <= 5, `${page.uid} restored ${restores.length} times in 5 seconds`);
      }
    }
  });

  it("drops an owned retry after the sitting host refuses the claim", async () => {
    const { network, host, guest } = await hostedRoom();
    network.delays = ({ to }) => (to === guest ? 30_000 : 0);
    network.stateDelays = (page, path) => (page === host && path === PATHS.host ? 500 : 0);
    for (let step = 0; step < 80 && !guest.game.isHost(); step++) await advance(100);
    network.stateError = (page, path) => (page === guest && path === PATHS.coins ? "rate_limited" : null);
    await runAs(guest, () => {
      void guest.owned.write(guest.coinsKey, 9);
    });
    await advance(2000);
    assert.equal(guest.game.isHost(), false);
    network.stateError = () => null;
    const from = elapsed();
    await advance(4000);
    assert.deepEqual(
      network.writes.filter((write) => write.at >= from && write.by === guest.uid && write.path === PATHS.coins),
      [],
    );
  });

  it("resumes ordinary owned-key guarding once the claim episode is quiet", async () => {
    const { network, host, guest } = await hostedRoom();
    await runAs(guest, () => guest.scene.SpaceStateSet(PATHS.host, guest.uid));
    await advance(500);
    assert.ok(host.game.claimEpisode);
    await advance(4000);
    assert.equal(host.game.claimEpisode, undefined);
    for (const value of [8, 9]) {
      await runAs(guest, () => guest.scene.SpaceStateSet(PATHS.coins, value));
      await advance(500);
      assert.equal(network.valueAt(PATHS.coins), host.board.coins);
      await advance(500);
    }
  });

  it("ends the claim episode on time however many forged owned writes come in", async () => {
    const { network, host } = await hostedRoom();
    const troll = await join(network, { uid: "troll", name: "Troll" }, BUILD);
    await advance(6000);
    await runAs(troll, () => troll.scene.SpaceStateSet(PATHS.host, troll.uid));
    await advance(500);
    assert.ok(host.game.claimEpisode);
    for (let step = 0; step < 10; step++) {
      await runAs(troll, () => troll.scene.SpaceStateSet(PATHS.coins, 1000 + step));
      await advance(500);
    }
    assert.equal(host.game.claimEpisode, undefined);
  });

  it("puts back every forged owned write during a long dispute, one a second at most, so followers end on the host's value", async () => {
    const { network, host, guest } = await hostedRoom();
    const troll = await join(network, { uid: "troll", name: "Troll" }, BUILD);
    await advance(6000);
    const from = elapsed();
    let startedAt = 0;
    for (let step = 0; step < 90; step++) {
      if (step % 4 === 0) await runAs(troll, () => troll.scene.SpaceStateSet(PATHS.host, troll.uid));
      await runAs(troll, () => troll.scene.SpaceStateSet(PATHS.coins, 100_000 + step));
      await advance(500);
      startedAt = host.game.claimEpisode?.startedAt ?? startedAt;
    }
    assert.ok(Date.now() - startedAt < 30_000, "the dispute starts over rather than lasting forever");
    await advance(3000);
    assert.equal(host.game.host, host.uid);
    assert.equal(network.valueAt(PATHS.coins), host.board.coins);
    assert.equal(guest.board.coins, host.board.coins);
    const restores = network.writes.filter((write) => write.at >= from && write.by === host.uid && write.path === PATHS.coins);
    assert.ok(restores.length <= 50, `${restores.length} restores in 45 seconds`);
  });

  it("ends the dispute a claim window after a won silence claim, so a late beat or a stranger's write changes nothing", async () => {
    const { network, host, guest } = await hostedRoom();
    host.stalled = true;
    for (let step = 0; step < 100 && !guest.game.isHost(); step++) await advance(100);
    assert.equal(guest.game.isHost(), true);
    await advance(7000);
    assert.equal(guest.game.claimEpisode, undefined);
    for (const value of [8, 9]) {
      await runAs(host, () => host.scene.SpaceStateSet(PATHS.coins, value));
      await advance(500);
      assert.equal(network.valueAt(PATHS.coins), guest.board.coins);
      await advance(500);
    }
    await runAs(host, () => host.link.beat({ id: "break", elapsedSeconds: 1 }));
    await advance(500);
    assert.equal(guest.game.isHost(), true);
    assert.equal(network.valueAt(PATHS.host), guest.uid);
  });

  it("never admits an unsent superseded value as an owned echo", async () => {
    const { network, host, guest } = await hostedRoom();
    const seen: unknown[] = [];
    host.store.watch(PATHS.coins, (value) => seen.push(value));
    network.stateError = (page, path) => (page === host && path === PATHS.coins ? "rate_limited" : null);
    await runAs(host, () => {
      host.board.coins = 1;
      void host.owned.write(host.coinsKey, 1);
    });
    await runAs(host, () => {
      host.board.coins = 2;
      void host.owned.write(host.coinsKey, 2);
    });
    await runAs(guest, () => guest.scene.SpaceStateSet(PATHS.coins, 1));
    await advance(200);
    assert.deepEqual(seen, []);
    network.stateError = () => null;
    await advance(1000);
    assert.deepEqual(seen, [2]);
    assert.equal(network.valueAt(PATHS.coins), 2);
  });
});
