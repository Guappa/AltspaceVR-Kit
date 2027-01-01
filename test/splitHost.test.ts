import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import {
  advance,
  closeRooms,
  comeBack,
  crash,
  cutOff,
  dropOut,
  elapsed,
  type FakePage,
  hang,
  hostsSeen,
  join,
  linesSince,
  Network,
  PATHS,
  reconnect,
  runAs,
  SNAPSHOT_TAG,
  slipOut,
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

const handsOver = (page: FakePage): Promise<void> =>
  runAs(page, () => {
    void page.handover.handOver();
  });

const keepsCoins = (page: FakePage, coins: number): Promise<void> =>
  runAs(page, () => {
    page.board.coins = coins;
    void page.owned.write(page.coinsKey, coins);
  });

function slowToCountAsSent(page: FakePage, ms: number): void {
  const sendNow = page.scene.OneShot.bind(page.scene);
  page.scene.OneShot = (message) => {
    void sendNow(message);
    return new Promise((resolve) => setTimeout(resolve, ms));
  };
}

// the handover reaches the others, but the page closes before its write of the host key goes out
async function leaveBeforeTheKeyIsWritten({ network, host }: { network: Network; host: FakePage }): Promise<void> {
  network.writeDelay = (page, path) => (page === host && path === PATHS.host ? 500 : 0);
  await runAs(host, () => host.scene.emit("user-leaving", { isLastUser: false, waitUntil: () => 0 }));
  crash(network, host.uid);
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

describe("a host the room loses for a moment without its page noticing", () => {
  const room = async (hostUid: string, nextUid: string) => {
    const network = new Network(BUILD);
    const host = await join(network, { uid: hostUid, name: hostUid }, BUILD);
    await advance(6000);
    const next = await join(network, { uid: nextUid, name: nextUid }, BUILD);
    const watcher = await join(network, { uid: "watcher", name: "Watcher" }, BUILD);
    await advance(6000);
    return { network, host, next, watcher };
  };

  const assertOneGame = (network: Network): void => {
    const [hosting, ...others] = new Set(hostsSeen(network));
    assert.deepEqual(others, []);
    assert.equal(network.valueAt(PATHS.host), hosting);
    const coins = network.page(hosting!).board.coins;
    assert.deepEqual(
      new Set([network.valueAt(PATHS.coins), ...network.livePages().map((page) => page.board.coins)]),
      new Set([coins]),
    );
  };

  for (const [hostUid, nextUid] of [
    ["first", "second"],
    ["second", "first"],
  ] as const)
    for (const stillConnected of [false, true])
      for (const awayMs of [500, 3000, 4000, 15_000])
        it(`ends on one game when ${hostUid} is away ${awayMs} ms, ${stillConnected ? "missing from the list" : "cut off"}`, async () => {
          const { network, host, next } = await room(hostUid, nextUid);
          const slipping = slipOut(network, host, awayMs, { stillConnected });
          setTimeout(() => void keepsCoins(next, 7), 300);
          await slipping;
          await advance(1000);
          assert.deepEqual([host.game.isHost(), next.game.isHost()], [true, true], "neither page knows of the other's game");
          await advance(15_000);
          assertOneGame(network);
        });

  for (const [hostUid, nextUid] of [
    ["first", "second"],
    ["second", "first"],
  ] as const)
    for (const awayMs of [3000, 6000, 15_000])
      it(`ends on one game within moments when ${hostUid} is handed the room afresh after ${awayMs} ms`, async () => {
        const { network, host, next } = await room(hostUid, nextUid);
        const slipping = slipOut(network, host, awayMs, { writesWait: true, freshCopy: true });
        setTimeout(() => void keepsCoins(next, 7), 1000);
        await slipping;
        await advance(2500);
        assert.deepEqual([host.game.isHost(), next.game.isHost()], [false, true]);
        await advance(15_000);
        assertOneGame(network);
      });

  for (const awayMs of [3000, 8000, 14_000])
    it(`ends on one game when a player away ${awayMs} ms takes over from a host the room has already replaced`, async () => {
      const { network, next: away, watcher } = await room("host", "first");
      const slipping = slipOut(network, away, awayMs);
      crash(network, "host");
      setTimeout(() => void keepsCoins(watcher, 7), 1000);
      await slipping;
      await advance(8000);
      assert.deepEqual([away.game.isHost(), watcher.game.isHost()], [true, true], "both took the game from the same host");
      await advance(20_000);
      assertOneGame(network);
    });

  it("gives way when that happens to its successor right after", async () => {
    const { network, host, next } = await room("first", "second");
    await slipOut(network, host, 3000);
    await slipOut(network, next, 3000);
    await advance(45_000);
    assertOneGame(network);
  });

  it("keeps the game from a former host that came back quietly and beats only later", async () => {
    const { network, host, next } = await room("first", "second");
    crash(network, host.uid);
    await advance(3000);
    const back = await join(network, { uid: host.uid, name: host.uid }, BUILD);
    await advance(20_000);
    for (let second = 0; second < 30; second++) {
      await runAs(back, () => back.link.beat({ id: "break", elapsedSeconds: 1 }));
      await advance(1000);
      assert.equal(next.game.isHost(), true);
    }
  });
});

describe("two pages that each follow the other", () => {
  for (const apartMs of [0, 40, 80, 100, 120, 160, 200])
    it(`end on one host when they check ${apartMs} ms apart`, async () => {
      const network = new Network(BUILD);
      const host = await join(network, { uid: "host", name: "Host" }, BUILD);
      await advance(6000 + apartMs);
      const guest = await join(network, { uid: "guest", name: "Guest" }, BUILD);
      await advance(6500);
      host.game.host = guest.uid;
      guest.game.host = host.uid;
      await advance(45_000);
      const [hosting, ...others] = new Set(hostsSeen(network));
      assert.deepEqual(others, []);
      assert.equal(network.valueAt(PATHS.host), hosting);
    });
});

describe("a host that leaves and comes back", () => {
  const NEWER = { ...BUILD, id: "second", builtAt: 2 };
  const rejoin = (network: Network, build = BUILD) => join(network, { uid: "host", name: "Host" }, build);

  for (const seconds of [0.2, 3, 15])
    it(`finds the successor's name in the room after ${seconds} s away`, async () => {
      const room = await hostedRoom();
      const { network, guest } = room;
      await leaveBeforeTheKeyIsWritten(room);
      await advance(seconds * 1000);
      assert.equal(network.valueAt(PATHS.host), guest.uid);
      const back = await rejoin(network);
      assert.deepEqual([guest.game.host, back.game.host], [guest.uid, guest.uid]);
      await advance(20_000);
      assert.deepEqual(hostsSeen(network), [guest.uid, guest.uid]);
    });

  async function leaveAnOldKey(awayMs = 3000) {
    const room = await hostedRoom();
    const { network, guest } = room;
    network.stateError = (page, path) => (page === guest && path === PATHS.host ? "rate_limited" : null);
    await leaveBeforeTheKeyIsWritten(room);
    await advance(awayMs);
    return room;
  }

  async function returnToAnOldKey(build = BUILD) {
    const { network, guest } = await leaveAnOldKey();
    const back = await rejoin(network, build);
    assert.deepEqual([guest.game.isHost(), back.game.isHost()], [true, true], "the old key makes the returning page host too");
    return { network, guest, back };
  }

  it("gives way at the successor's first beat when the key still names it", async () => {
    const { network, guest } = await returnToAnOldKey();
    await advance(1500);
    assert.deepEqual(hostsSeen(network), [guest.uid, guest.uid]);
    assert.equal(network.valueAt(PATHS.host), guest.uid);
  });

  it("gives way as soon as it hears the successor, however long its connection hung after it came back", async () => {
    const { network, guest, back } = await returnToAnOldKey();
    hang(back, 30_000);
    await advance(29_000);
    assert.equal(back.game.isHost(), true);
    await advance(4000);
    assert.deepEqual(hostsSeen(network), [guest.uid, guest.uid]);
    assert.equal(network.valueAt(PATHS.host), guest.uid);
  });

  it("still takes the role for a newer build after giving way", async () => {
    const { network, back } = await returnToAnOldKey(NEWER);
    network.stateError = () => null;
    network.liveBuild = NEWER;
    await advance(90_000);
    assert.deepEqual(hostsSeen(network), [back.uid, back.uid]);
    assert.equal(network.valueAt(PATHS.host), back.uid);
  });

  it("gives way when the old key only arrives after a failed first read", async () => {
    const { network, guest } = await leaveAnOldKey();
    network.readError = (path) => (path === PATHS.host ? "timeout" : null);
    network.joining = true;
    const back = await rejoin(network);
    network.readError = () => null;
    network.joining = false;
    assert.equal(back.game.host, null);
    await advance(20_000);
    assert.deepEqual(hostsSeen(network), [guest.uid, guest.uid]);
  });

  it("gives way when the app names its player only after the page has read the old key", async () => {
    const { network, guest } = await leaveAnOldKey(200);
    network.namesPlayersAfterMs = 2000;
    const back = await rejoin(network);
    assert.equal(back.game.me(), undefined);
    await advance(30_000);
    assert.deepEqual(hostsSeen(network), [guest.uid, guest.uid]);
  });

  it("still takes the role for a newer build after giving way late to a host not next in line", async () => {
    const { network, guest } = await leaveAnOldKey(200);
    const another = await join(network, { uid: "another", name: "Another" }, BUILD);
    await advance(1000);
    network.liveBuild = NEWER;
    const heardFrom = elapsed() + 8000;
    network.delays = ({ from, to }) => (from === guest && to.uid === "host" && elapsed() < heardFrom ? heardFrom - elapsed() : 0);
    const back = await rejoin(network, NEWER);
    await advance(1000);
    assert.equal(back.builds.hostLine().filter((uid) => uid !== back.uid)[0], another.uid);
    await advance(150_000);
    assert.deepEqual(hostsSeen(network), Array(3).fill(back.uid));
  });

  it("does not ask for the game back when its give-way never went out and it hosted on", async () => {
    const { network, guest, back } = await returnToAnOldKey(NEWER);
    network.liveBuild = NEWER;
    const { OneShot } = back.scene;
    back.scene.OneShot = () => Promise.reject({ code: "rate_limited" });
    await advance(1500);
    crash(network, guest.uid);
    back.scene.OneShot = OneShot;
    network.stateError = () => null;
    await advance(60_000);
    assert.equal(back.game.isHost(), true);
    const next = await join(network, { uid: "guest", name: "Guest" }, BUILD);
    await advance(10_000);
    await handsOver(back);
    await advance(60_000);
    assert.deepEqual(hostsSeen(network), [next.uid, next.uid]);
  });

  it("does not ask for the game back when the successor's beat comes before its handover counts as sent", async () => {
    const { network, host, guest } = await hostedRoom();
    crash(network, host.uid);
    network.liveBuild = NEWER;
    const back = await rejoin(network, NEWER);
    await advance(4000);
    slowToCountAsSent(back, 1500);
    await handsOver(back);
    await advance(60_000);
    assert.deepEqual(hostsSeen(network), [guest.uid, guest.uid]);
  });

  it("keeps the role when a player who isn't next in line sends a stray beat", async () => {
    const { network, host } = await hostedRoom();
    const watcher = await join(network, { uid: "watcher", name: "Watcher" }, BUILD);
    await advance(6000);
    crash(network, host.uid);
    const back = await rejoin(network);
    await runAs(watcher, () => watcher.scene.OneShot({ tag: SNAPSHOT_TAG, beat: 1, phase: "break", elapsed: 0 }));
    await advance(20_000);
    assert.equal(back.game.isHost(), true);
    assert.equal(network.valueAt(PATHS.host), back.uid);
  });

  it("does not take the game back after handing it over, even on a newer build", async () => {
    const { network, host, guest } = await hostedRoom();
    crash(network, host.uid);
    network.liveBuild = NEWER;
    const back = await rejoin(network, NEWER);
    await advance(100_000);
    assert.equal(back.game.isHost(), true);
    await runAs(back, () => back.handover.handOver());
    await advance(20_000);
    assert.deepEqual(hostsSeen(network), [guest.uid, guest.uid]);
  });

  it("keeps the role when it is back before anyone took over", async () => {
    const { network, host } = await hostedRoom();
    crash(network, host.uid);
    await rejoin(network);
    await advance(20_000);
    assert.deepEqual(hostsSeen(network), [host.uid, host.uid]);
    assert.equal(network.valueAt(PATHS.host), host.uid);
  });
});

describe("handovers that arrive late", () => {
  const assertOneHost = (network: Network): void => {
    const [hosting, ...others] = new Set(hostsSeen(network));
    assert.deepEqual(others, []);
    assert.equal(network.valueAt(PATHS.host), hosting);
  };

  for (const [host, guest] of [
    ["host", "guest"],
    ["guest", "host"],
  ] as const)
    it(`ends on one host when ${host} came back and hosted on before its handover arrived`, async () => {
      const network = new Network(BUILD);
      const giver = await join(network, { uid: host, name: host }, BUILD);
      await advance(6000);
      const taker = await join(network, { uid: guest, name: guest }, BUILD);
      await advance(6000);
      // an earlier round trip between the two must not be taken for the handover that is late
      await handsOver(giver);
      await advance(6000);
      await handsOver(taker);
      await advance(60_000);
      hang(taker, 25_000);
      await leaveBeforeTheKeyIsWritten({ network, host: giver });
      await advance(1000);
      const back = await join(network, { uid: host, name: host }, BUILD);
      await advance(24_500);
      assert.deepEqual([taker.game.isHost(), back.game.isHost()], [true, true], "the late handover makes a second host");
      await advance(25_000);
      assertOneHost(network);
    });

  it("ends on one host when two cross on a hung connection", async () => {
    const { network, host, guest } = await hostedRoom();
    hang(host, 12_000);
    await handsOver(host);
    await untilHosting(guest);
    await handsOver(guest);
    await advance(25_000);
    assertOneHost(network);
  });
});

describe("a player who handed the game over", () => {
  it("does not get it back by beats alone", async () => {
    const { network, host, guest } = await hostedRoom();
    await handsOver(host);
    await advance(6000);
    await handsOver(guest);
    await advance(6000);
    await handsOver(host);
    await advance(6000);
    await handsOver(guest);
    await advance(60_000);
    for (let second = 0; second < 20; second++) {
      await runAs(guest, () => guest.link.beat({ id: "break", elapsedSeconds: 1 }));
      await advance(1000);
      assert.equal(host.game.isHost(), true);
    }
    assert.equal(network.valueAt(PATHS.host), host.uid);
  });

  it("keeps it when handed straight back while the other's own write is still on its way", async () => {
    const { network, host, guest } = await hostedRoom();
    const writeMs = new Map([
      [host, 1500],
      [guest, 300],
    ]);
    network.writeDelay = (page, path) => (path === PATHS.host ? (writeMs.get(page) ?? 0) : 0);
    await handsOver(host);
    await advance(200);
    await handsOver(guest);
    for (let step = 0; step < 100; step++) {
      await advance(100);
      assert.equal(host.game.isHost(), true, `at step ${step}`);
    }
    assert.deepEqual(hostsSeen(network), [host.uid, host.uid]);
  });
});

describe("a handover whose message fails to send", () => {
  it("leaves the host refusing a later claim in that player's name", async () => {
    const { network, host, guest } = await hostedRoom();
    const watcher = await join(network, { uid: "watcher", name: "Watcher" }, BUILD);
    await advance(6000);
    const { OneShot } = host.scene;
    host.scene.OneShot = () => Promise.reject({ code: "rate_limited" });
    await handsOver(host);
    host.scene.OneShot = OneShot;
    await advance(60_000);
    await runAs(watcher, () => watcher.scene.SpaceStateSet(PATHS.host, guest.uid));
    await advance(3000);
    assert.deepEqual(hostsSeen(network), Array(3).fill(host.uid));
    assert.equal(network.valueAt(PATHS.host), host.uid);
  });
});

describe("a handover whose message is slow to count as sent", () => {
  it("lets the successor's own write stand and calls nobody a cheat", async () => {
    const { network, host, guest } = await hostedRoom();
    const from = elapsed();
    slowToCountAsSent(host, 1000);
    await handsOver(host);
    await advance(5000);
    assert.deepEqual(hostsSeen(network), [guest.uid, guest.uid]);
    const written = network.writes.filter((write) => write.at >= from && write.path === PATHS.host);
    assert.deepEqual([...new Set(written.map((write) => write.value))], [guest.uid]);
    assert.deepEqual(linesSince(from, "was refused"), []);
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

  for (const secondsAway of [2, 3, 15, 40])
    it(`leaves the game with the player who took over when the old host's page is back after ${secondsAway} s`, async () => {
      const { network, host, guest } = await hostedRoom();
      await dropOut(network, host, { writesWait: secondsAway === 2 });
      await advance(secondsAway * 1000);
      assert.equal(guest.game.isHost(), true);
      const back = elapsed();
      await comeBack(network, host);
      await advance(1000);
      assert.deepEqual(hostsSeen(network), [guest.uid, guest.uid]);
      await advance(20_000);
      assert.deepEqual(hostsSeen(network), [guest.uid, guest.uid]);
      assert.equal(network.valueAt(PATHS.host), guest.uid);
      assert.deepEqual(linesSince(back, "Host: this player ("), []);
    });

  for (const secondsAway of [2, 3, 15, 45])
    it(`shows the room's game, not its own, once the old host's page is back after ${secondsAway} s of refused writes`, async () => {
      const { network, host, guest } = await hostedRoom();
      await keepsCoins(host, 50);
      await advance(1000);
      network.stateError = (page) => (page.group === "main" ? null : "rate_limited");
      await dropOut(network, host);
      await keepsCoins(host, 7);
      await advance(secondsAway * 1000);
      await comeBack(network, host);
      await advance(1000);
      assert.deepEqual(hostsSeen(network), [guest.uid, guest.uid]);
      assert.equal(network.valueAt(PATHS.coins), 50);
      assert.equal(host.board.coins, 50);
    });

  it("settles at once when the host who is back runs a newer build than the player who took over", async () => {
    const newer = { ...BUILD, id: "second", builtAt: 2 };
    const network = new Network(newer);
    const host = await join(network, { uid: "host", name: "Host" }, newer);
    await advance(6000);
    await join(network, { uid: "guest", name: "Guest" }, BUILD);
    await advance(6000);
    await dropOut(network, host, { writesWait: true });
    await advance(2000);
    await comeBack(network, host);
    await advance(1000);
    const settledAt = elapsed();
    assert.deepEqual(hostsSeen(network), ["host", "host"]);
    await advance(20_000);
    assertNoHostClaims(network, settledAt);
  });

  it("keeps the game after a short hiccup, whatever the next in line sends", async () => {
    const network = new Network(BUILD);
    const host = await join(network, { uid: "host", name: "Host" }, BUILD);
    await join(network, { uid: "visitor", name: "Visitor" }, BUILD);
    await advance(6000);
    crash(network, "visitor");
    await advance(20_000);
    const guest = await join(network, { uid: "guest", name: "Guest" }, BUILD);
    await advance(3000);
    cutOff(host);
    await advance(300);
    reconnect(network, host);
    for (let beat = 0; beat < 15; beat++) {
      await runAs(guest, () => guest.scene.OneShot({ tag: SNAPSHOT_TAG, beat: 1, phase: "break", elapsed: 0 }));
      await advance(1000);
    }
    assert.deepEqual(hostsSeen(network), [host.uid, host.uid]);
  });

  it("takes over from a host who leaves as fast after many handovers as after none", async () => {
    const { network, host, guest } = await hostedRoom();
    for (let round = 0; round < 6; round++)
      for (const giver of [host, guest]) {
        await handsOver(giver);
        await advance(1000);
      }
    assert.equal(host.game.isHost(), true);
    await advance(5000);
    crash(network, host.uid);
    await advance(1000);
    assert.equal(guest.game.isHost(), true);
  });

  it("takes over within a claim window when the host leaves just after this page reconnected", async () => {
    const { network, host, guest } = await hostedRoom();
    await dropOut(network, guest);
    await advance(1000);
    await comeBack(network, guest);
    await advance(500);
    crash(network, host.uid);
    await advance(3500);
    assert.equal(guest.game.isHost(), true);
  });

  it("finds a host when three play and the new host leaves right after a handover", async () => {
    const { network, host, guest } = await hostedRoom();
    const zed = await join(network, { uid: "zed", name: "Zed" }, BUILD);
    await advance(6000);
    await handsOver(host);
    await advance(700);
    crash(network, guest.uid);
    await advance(4000);
    assert.deepEqual(hostsSeen(network), [host.uid, host.uid]);
    assert.equal(zed.game.isHost(), false);
  });

  it("notices it was away when the app lists a player for a moment after they left", async () => {
    // the page checks who is here once a second, so only some moments show the fault
    for (let offset = 0; offset < 2000; offset += 100) {
      const { network, host, guest } = await hostedRoom();
      await advance(offset);
      const stillListed = host.view;
      await dropOut(network, host, { writesWait: true });
      const alone = host.view;
      host.view = stillListed;
      await advance(150);
      host.view = alone;
      await advance(450);
      await comeBack(network, host);
      await advance(3000);
      assert.deepEqual(hostsSeen(network), [guest.uid, guest.uid], `left ${offset} ms later`);
      closeRooms();
    }
  });

  it("still drops the build of a player who left for good", async () => {
    const { network, guest } = await hostedRoom();
    crash(network, guest.uid);
    await advance(63_000);
    assert.equal(network.valueAt(`${PATHS.builds}.${guest.uid}`), undefined);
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
