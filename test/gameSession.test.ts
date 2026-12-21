import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import type { DropAndMergeState } from "../src/features/index.ts";
import { type GameSession, wireSessions } from "../src/net/index.ts";
import { collectChunks, splitForWire } from "../src/net/session/chunks.ts";
import type { DeterministicGame } from "../src/net/session/game.ts";
import { MOST_SNAPSHOT_PARTS, packSessionMessage, readSessionMessage } from "../src/net/session/messages.ts";
import { timeline } from "../src/net/session/timeline.ts";
import { ONE_SHOT_BYTES, oneShotBytes } from "../src/sdk/index.ts";
import { GAME, RULES, scriptedDrops, stateAt, TICK_MS } from "./support/arcade.ts";
import { arcadeRoom, BUILD, playerOf } from "./support/arcadeRoom.ts";
import { advance, closeRooms, type Delivery, type FakePage, join, type Network, runAs } from "./support/fakeRoom.ts";

const SEED = "a run";
const PACING = { checkpointEvery: 10, checkpointsKept: 30, beatEvery: 30, beatsKept: 12 };
const TAG = "jar";
type Session = GameSession<DropAndMergeState, number>;

afterEach(closeRooms);

describe("a run's timeline", () => {
  it("rolls back for an input that arrives after its tick, even out of order, and ends where the player's run did", () => {
    const drops = scriptedDrops(3, 40, 20);
    const copy = timeline(GAME, GAME.newGame(SEED), PACING);
    const [early, late] = [drops[4]!, drops[5]!];
    drops.forEach(([tick, x], seq) => {
      if (seq === 4 || seq === 5) return;
      copy.advanceTo(tick + 15, Number.POSITIVE_INFINITY);
      copy.receive(seq, [[tick, x]]);
      if (seq !== 6) return;
      assert.equal(copy.receive(5, [late]), "stored", "a later input waits while an earlier one is missing");
      assert.equal(copy.receive(4, [early]), "rolled-back");
    });
    const end = drops.at(-1)![0] + 100;
    copy.advanceTo(end, Number.POSITIVE_INFINITY);
    assert.equal(GAME.hash(copy.state()!), GAME.hash(stateAt(SEED, drops, end)));
    assert.equal(copy.receive(4, [early]), "duplicate");
  });

  it("refuses an input whose tick runs backward from its neighbours and needs a snapshot for one older than it kept", () => {
    const copy = timeline(GAME, GAME.newGame(SEED), PACING);
    copy.receive(0, [[50, 100]]);
    copy.receive(2, [[70, 100]]);
    assert.equal(copy.receive(1, [[80, 100]]), "refused");
    copy.advanceTo(1000, Number.POSITIVE_INFINITY);
    assert.equal(copy.receive(1, [[60, 100]]), "too-late");
  });
});

// the game, counting every step it takes, so a test sees how much a rollback replays
function countingSteps(): { game: DeterministicGame<DropAndMergeState, number>; steps: () => number } {
  let steps = 0;
  const game = {
    ...GAME,
    step(state: DropAndMergeState) {
      steps += 1;
      GAME.step(state);
    },
  };
  return { game, steps: () => steps };
}

describe("a run's timeline, as the playing page keeps it", () => {
  it("records no input the rules refuse, so none is sent", () => {
    const copy = timeline(GAME, GAME.newGame(SEED), PACING);
    copy.advanceTo(5, Number.POSITIVE_INFINITY);
    assert.deepEqual(copy.record(60), { seq: 0, tick: 5 });
    assert.equal(copy.record(120), null, "a second drop in the same tick comes inside the wait between drops");
    copy.advanceTo(5 + RULES.dropEveryTicks - 1, Number.POSITIVE_INFINITY);
    assert.equal(copy.record(120), null, "a drop a tick before the wait is over");
    copy.advanceTo(5 + RULES.dropEveryTicks, Number.POSITIVE_INFINITY);
    assert.deepEqual(copy.record(120), { seq: 1, tick: 5 + RULES.dropEveryTicks });
    assert.deepEqual(copy.timedInputs(), [
      [5, 60],
      [5 + RULES.dropEveryTicks, 120],
    ]);
    copy.advanceTo(10_000, Number.POSITIVE_INFINITY);
    assert.equal(GAME.hash(copy.state()!), GAME.hash(stateAt(SEED, copy.timedInputs(), copy.state()!.tick)));
  });

  it("ends the run at the game's tick cap and takes no input there", () => {
    const capped = { ...GAME, mostTicks: 300 };
    const copy = timeline(capped, capped.newGame(SEED), PACING);
    copy.advanceTo(1000, Number.POSITIVE_INFINITY);
    assert.equal(copy.state()!.tick, 300);
    assert.equal(copy.record(60), null);
  });

  it("goes back once for a batch of late inputs, to the earliest tick any of them missed", () => {
    const { game, steps } = countingSteps();
    const drops = scriptedDrops(5, 10, 21, 200);
    const copy = timeline(game, game.newGame(SEED), PACING);
    copy.advanceTo(450, Number.POSITIVE_INFINITY);
    const before = steps();
    assert.equal(copy.receive(0, drops), "rolled-back");
    const replayed = steps() - before;
    assert.ok(replayed <= 450 - 200 + PACING.checkpointEvery, `replayed ${replayed} ticks`);
    assert.equal(GAME.hash(copy.state()!), GAME.hash(stateAt(SEED, drops, 450)));
  });
});

describe("session messages from another page", () => {
  const part = (parts: number, data: string) =>
    readSessionMessage(
      packSessionMessage({ kind: "snapshot", session: "0:1", id: 1, part: 0, parts, tick: 10, applied: 0, data }),
    );

  it("take a snapshot of up to the most parts, each no longer than a one-shot", () => {
    assert.ok(part(MOST_SNAPSHOT_PARTS, "[1]"));
    assert.equal(part(MOST_SNAPSHOT_PARTS + 1, "[1]"), null);
    assert.equal(part(1_000_000_000, "[1]"), null);
    assert.equal(part(2, "1".repeat(ONE_SHOT_BYTES + 1)), null);
  });
});

describe("snapshot parts", () => {
  it("splits text into parts whose wire form fits, never inside a character, and joins them back in any order", () => {
    const text = `${"ä".repeat(40)}"quoted"\\${"ü".repeat(40)}🙂`.repeat(20);
    const parts = splitForWire(text, 100);
    assert.ok(parts.length > 1);
    for (const part of parts) assert.ok(oneShotBytes({ part }) - oneShotBytes({ part: "" }) <= 100);
    const collector = collectChunks();
    const order = [...parts.keys()].reverse();
    const joined = order.map((index) => collector.add(7, index, parts.length, parts[index]!));
    assert.equal(joined.at(-1), text);
    assert.equal(joined.slice(0, -1).filter((whole) => whole !== null).length, 0);
  });

  it("drops a half-gathered snapshot once a newer one starts", () => {
    const collector = collectChunks();
    collector.add(1, 0, 2, "old-");
    assert.equal(collector.add(2, 0, 1, "new"), "new");
    assert.equal(collector.add(1, 1, 2, "rest"), null);
  });
});

interface Copy {
  page: FakePage;
  session: Session;
}

// opens the run on a page and plays it on at the game's tick rate, as a station does
async function openOn(page: FakePage, owner: string, fresh: boolean): Promise<Copy> {
  const session = await runAs(page, () => {
    const sessions = wireSessions(page.scene as unknown as BS.Scene, page.game, { tag: TAG, game: GAME, tickMs: TICK_MS });
    const opened = sessions.open("0:1", SEED, owner, fresh);
    setInterval(() => opened.advance(Date.now()), TICK_MS);
    return opened;
  });
  return { page, session };
}

// the player drops at the script's spots, each when its own run reaches the script's tick
async function playScript(player: Copy, drops: readonly (readonly [number, number])[]): Promise<void> {
  await runAs(player.page, () => {
    let next = 0;
    setInterval(() => {
      const state = player.session.state()!;
      if (next < drops.length && state.tick >= drops[next]![0]) player.session.input(drops[next++]![1]);
    }, TICK_MS);
  });
}

function assertFollows(watcher: Copy, player: Copy): void {
  const state = watcher.session.state();
  assert.ok(state, `${watcher.page.label} has no copy of the run`);
  const expected = stateAt(SEED, player.session.inputs(), state.tick);
  assert.equal(GAME.hash(state), GAME.hash(expected), `${watcher.page.label}'s copy differs at tick ${state.tick}`);
  assert.deepEqual(watcher.session.inputs(), player.session.inputs().slice(-watcher.session.inputs().length || 0));
}

async function runWith(network: Network, count: number): Promise<Copy[]> {
  const owner = network.page(playerOf(0).uid);
  const copies = [await openOn(owner, owner.uid, true)];
  for (let index = 1; index < count; index++) copies.push(await openOn(network.page(playerOf(index).uid), owner.uid, true));
  return copies;
}

const inputsTo = (page: FakePage) => (delivery: Delivery) => delivery.to === page && delivery.message.k === "in";

describe("a deterministic session in a room", () => {
  it("replays the player's run on every other page a little behind, ending on its state", async () => {
    const network = await arcadeRoom(3);
    const [player, ...watchers] = await runWith(network, 3);
    await playScript(player!, scriptedDrops(9, 60, 22));
    await advance(30_000);
    for (const watcher of watchers) {
      assertFollows(watcher, player!);
      const behind = player!.session.state()!.tick - watcher.session.state()!.tick;
      assert.ok(behind >= 10 && behind <= 40, `${watcher.page.label} runs ${behind} ticks behind`);
      assert.deepEqual(watcher.session.counts(), { rollbacks: 0, resyncs: 0 });
    }
  });

  it("rolls back for inputs that arrive late and out of order, and ends on the player's state", async () => {
    const network = await arcadeRoom(2);
    const [player, watcher] = await runWith(network, 2);
    const late = inputsTo(watcher!.page);
    // every other input is held past the replay delay, so it lands after its tick and after the one sent behind it
    network.delays = (delivery) => (late(delivery) && Number(delivery.message.n) % 2 === 1 ? 700 : 0);
    await playScript(player!, scriptedDrops(4, 40, 25));
    await advance(25_000);
    assertFollows(watcher!, player!);
    assert.ok(watcher!.session.counts().rollbacks >= 10, `rolled back ${watcher!.session.counts().rollbacks} times`);
  });

  it("asks the player's page again for an input it lost", async () => {
    const network = await arcadeRoom(2);
    const [player, watcher] = await runWith(network, 2);
    const lost = inputsTo(watcher!.page);
    network.drops = (delivery) => lost(delivery) && [3, 4, 11].includes(Number(delivery.message.n));
    await playScript(player!, scriptedDrops(6, 30, 25));
    await advance(20_000);
    assertFollows(watcher!, player!);
  });

  it("still asks for the snapshot it needs while also asking for inputs it missed", async () => {
    const network = await arcadeRoom(2);
    const [player, watcher] = await runWith(network, 2);
    await playScript(player!, scriptedDrops(9, 30, 100));
    await advance(8000);
    network.drops = (delivery) => delivery.to === watcher!.page && delivery.message.tag === TAG;
    await advance(7000);
    network.drops = () => false;
    await advance(12_000);
    assertFollows(watcher!, player!);
    assert.equal(watcher!.session.counts().resyncs, 1);
  });

  it("gives a page that joins mid-run a snapshot in parts that each fit a one-shot, then the inputs since", async () => {
    const network = await arcadeRoom(2);
    const [player] = await runWith(network, 2);
    await playScript(player!, scriptedDrops(8, 80, 22));
    await advance(12_000);
    const sizes: number[] = [];
    network.delays = (delivery) => {
      sizes.push(oneShotBytes(delivery.message));
      return 0;
    };
    const joiner = await join(network, playerOf(2), BUILD);
    const late = await openOn(joiner, player!.page.uid, false);
    assert.equal(late.session.state(), null, "it waits for the player's state rather than starting from the seed");
    await advance(15_000);
    assertFollows(late, player!);
    assert.equal(late.session.counts().resyncs, 1);
    assert.ok(Math.max(...sizes) <= ONE_SHOT_BYTES);
  });

  it("finds a copy that drifted by the beat's hash and loads the player's snapshot", async () => {
    const network = await arcadeRoom(2);
    const [player, watcher] = await runWith(network, 2);
    await playScript(player!, scriptedDrops(2, 60, 22));
    await advance(8000);
    const drifted = watcher!.session.state()!;
    drifted.world.bodies[0]!.x += 4096;
    drifted.score += 1;
    await advance(10_000);
    assertFollows(watcher!, player!);
    assert.equal(watcher!.session.counts().resyncs, 1);
  });

  it("follows a player's page that stalled for a second back, then plays on with no more rollbacks or snapshots", async () => {
    const network = await arcadeRoom(3);
    const [player, ...watchers] = await runWith(network, 3);
    await playScript(player!, scriptedDrops(9, 200, 22));
    await advance(5000);
    player!.page.stalled = true;
    await advance(1000);
    player!.page.stalled = false;
    await advance(5000);
    const settled = watchers.map((watcher) => watcher.session.counts());
    await advance(15_000);
    for (const [index, watcher] of watchers.entries()) {
      assertFollows(watcher, player!);
      assert.deepEqual(watcher.session.counts(), settled[index], `${watcher.page.label} still rolls back or resyncs`);
      assert.ok(
        watcher.session.counts().resyncs <= 1,
        `${watcher.page.label} loaded ${watcher.session.counts().resyncs} snapshots`,
      );
    }
  });

  it("sends one snapshot every few seconds however often a page asks, and pages in step ignore it", async () => {
    const network = await arcadeRoom(3);
    const [player, watcher, asker] = await runWith(network, 3);
    await playScript(player!, scriptedDrops(3, 100, 22));
    await advance(3000);
    const parts = (): number => network.oneShots.filter((sent) => sent.from === player!.page.uid && sent.tag === TAG).length;
    const askFull = packSessionMessage({ kind: "need", session: "0:1", known: 0, full: true });
    await runAs(asker!.page, () => setInterval(() => void asker!.page.scene.OneShot({ ...askFull, tag: TAG }), 100));
    const snapshotsBefore = network.oneShots.length;
    await advance(6000);
    const snapshotParts = network.oneShots
      .slice(snapshotsBefore)
      .filter((sent) => sent.from === player!.page.uid && sent.tag === TAG).length;
    assert.ok(parts() > 0);
    assert.ok(snapshotParts < 60, `the player's page sent ${snapshotParts} messages in six seconds of asking`);
    assert.equal(watcher!.session.counts().resyncs, 0, "a page in step loads no snapshot it didn't ask for");
    assertFollows(watcher!, player!);
  });

  it("answers one page's asks for missed inputs no more than twice a second however often it sends them", async () => {
    const network = await arcadeRoom(2);
    const [player, asker] = await runWith(network, 2);
    await playScript(player!, scriptedDrops(3, 100, 22));
    await advance(3000);
    const askInputs = packSessionMessage({ kind: "need", session: "0:1", known: 0, full: false });
    await runAs(asker!.page, () => setInterval(() => void asker!.page.scene.OneShot({ ...askInputs, tag: TAG }), 20));
    const before = network.oneShots.length;
    await advance(5000);
    const resends = network.oneShots.slice(before).filter((sent) => sent.from === player!.page.uid && sent.tag === TAG).length;
    // its own inputs and beats go out besides, a few a second
    assert.ok(resends < 40, `the player's page sent ${resends} messages in five seconds of asking`);
  });

  it("sends none of the player's own inputs that the game can't read", async () => {
    const network = await arcadeRoom(2);
    const [player, watcher] = await runWith(network, 2);
    await advance(1000);
    const refused = await runAs(player!.page, () => [-1, 3.5, RULES.width + 1].map((across) => player!.session.input(across)));
    assert.deepEqual(refused, [false, false, false]);
    assert.ok(await runAs(player!.page, () => player!.session.input(100)));
    await advance(2000);
    assert.deepEqual(
      player!.session.inputs().map(([, across]) => across),
      [100],
    );
    assertFollows(watcher!, player!);
  });

  it("stops its timer and listener once disposed", async () => {
    const network = await arcadeRoom(2);
    const owner = network.page(playerOf(0).uid);
    const sessions = await runAs(owner, () =>
      wireSessions(owner.scene as unknown as BS.Scene, owner.game, { tag: TAG, game: GAME, tickMs: TICK_MS }),
    );
    const session = await runAs(owner, () => sessions.open("0:1", SEED, owner.uid, true));
    await advance(500);
    await runAs(owner, () => session.advance(Date.now()));
    assert.ok(session.state()!.tick > 0, "the run has a checkpoint to send");
    await runAs(owner, () => sessions.dispose());
    const tagged = (): number => network.oneShots.filter((sent) => sent.tag === TAG).length;
    const sent = tagged();
    const watcherPage = network.page(playerOf(1).uid);
    const askFull = packSessionMessage({ kind: "need", session: "0:1", known: 0, full: true });
    await runAs(watcherPage, () => watcherPage.scene.OneShot({ ...askFull, tag: TAG }));
    await advance(3000);
    assert.equal(tagged(), sent + 1, "the disposed page answers nothing");
  });

  it("stops hearing a player whose page went quiet, so the station above it can let the machine go", async () => {
    const network = await arcadeRoom(2);
    const [player, watcher] = await runWith(network, 2);
    await advance(3000);
    const heard = watcher!.session.heardAt(Date.now());
    assert.ok(Date.now() - heard < 1000);
    player!.page.stalled = true;
    await advance(10_000);
    assert.ok(Date.now() - watcher!.session.heardAt(Date.now()) >= 9000);
  });
});
