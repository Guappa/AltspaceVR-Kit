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
  Network,
  PATHS,
  reconnect,
  runAs,
  slipOut,
} from "./support/fakeRoom.ts";
import { hostByObject } from "./support/ownedObject.ts";

const BUILD = { id: "first", builtAt: 1, compatibility: 1, version: "1.0.0" };
const PLAYERS = ["first", "second", "third", "fourth"];
// more rooms than these take minutes: RANDOM_ROOMS=500 node --test test/randomRooms.test.ts
const ROOMS = Number(process.env.RANDOM_ROOMS ?? 24);
const FIRST_SEED = Number(process.env.RANDOM_ROOMS_FROM ?? 1);
const STEPS = 8;
const LONGEST_TROUBLE_MS = 15_000;
const SETTLED_AFTER_MS = 45_000;

type Random = () => number;

// the same seed plays the same room again
function randomFrom(seed: number): Random {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32;
  };
}

const enter = (network: Network, uid: string): Promise<FakePage> => join(network, { uid, name: uid }, BUILD);

async function rejoins(network: Network, page: FakePage, random: Random): Promise<void> {
  const keyGoesOut = random() < 0.5;
  network.writeDelay = (writer, path) => (writer === page && path === PATHS.host && !keyGoesOut ? LONGEST_TROUBLE_MS : 0);
  if (random() < 0.75) {
    const leaving = { isLastUser: false, waitUntil: () => {} };
    await runAs(page, () => page.scene.emit("user-leaving", leaving));
    await advance(random() * 200);
  }
  crash(network, page.uid);
  // most players who rejoin are back within seconds
  await advance(200 + random() ** 2 * LONGEST_TROUBLE_MS);
  await enter(network, page.uid);
}

async function dropsOut(network: Network, page: FakePage, random: Random): Promise<void> {
  cutOff(page);
  await advance(random() * LONGEST_TROUBLE_MS);
  reconnect(network, page);
}

async function leavesAndComesBack(network: Network, page: FakePage, random: Random): Promise<void> {
  await dropOut(network, page, { writesWait: random() < 0.5 });
  // a page back within seconds may not notice that it was away
  await advance(200 + random() ** 2 * LONGEST_TROUBLE_MS);
  await comeBack(network, page);
}

async function slipsOut(network: Network, page: FakePage, random: Random): Promise<void> {
  const awayMs = 200 + random() * LONGEST_TROUBLE_MS;
  const stillConnected = random() < 0.5;
  const freshCopy = !stillConnected && random() < 0.5;
  await slipOut(network, page, awayMs, { stillConnected, freshCopy, writesWait: freshCopy && random() < 0.5 });
}

async function freezes(_network: Network, page: FakePage, random: Random): Promise<void> {
  page.stalled = true;
  await advance(random() * LONGEST_TROUBLE_MS);
  page.stalled = false;
}

async function hangs(_network: Network, page: FakePage, random: Random): Promise<void> {
  hang(page, random() * LONGEST_TROUBLE_MS);
}

async function handsOver(_network: Network, page: FakePage): Promise<void> {
  await runAs(page, () => {
    void page.handover.handOver();
  });
}

const TROUBLES = [rejoins, rejoins, dropsOut, leavesAndComesBack, slipsOut, freezes, hangs, handsOver];
// how the app treats an owner whose connection hangs isn't known, and it hands the object over by itself
const OBJECT_TROUBLES = [rejoins, rejoins, dropsOut, leavesAndComesBack, freezes];

async function playRoom(
  seed: number,
  troubles: readonly (typeof TROUBLES)[number][],
  setUp: (network: Network) => void = () => {},
): Promise<{ network: Network; story: string[] }> {
  const random = randomFrom(seed);
  const pick = <Item>(items: readonly Item[]): Item => items[Math.floor(random() * items.length)]!;
  const network = new Network(BUILD);
  setUp(network);
  const story: string[] = [];
  for (const uid of PLAYERS) {
    await enter(network, uid);
    await advance(random() * 6000);
  }
  await advance(6000);
  for (let step = 0; step < STEPS; step++) {
    const host = network.livePages().find((page) => page.game.isHost());
    const page = host && random() < 0.6 ? host : pick(network.livePages());
    const trouble = pick(troubles);
    story.push(`${Math.round(elapsed())} ms: ${page.uid} ${trouble.name}`);
    await trouble(network, page, random);
    await advance(random() * 10_000);
  }
  await advance(SETTLED_AFTER_MS);
  return { network, story };
}

afterEach(closeRooms);

describe("players who rejoin, drop out, freeze, hang and hand over in random order", () => {
  for (let seed = FIRST_SEED; seed < FIRST_SEED + ROOMS; seed++)
    it(`never leaves two hosts in room ${seed}`, async () => {
      const { network, story } = await playRoom(seed, TROUBLES);
      const hosts = network.livePages().filter((page) => page.game.isHost());
      assert.ok(hosts.length <= 1, `hosts seen: ${hostsSeen(network)}\n${story.join("\n")}`);
    });
});

describe("the same rooms with pages that start after the app handed the room over", () => {
  const startLate = (network: Network): void => {
    network.pagesStartLate = true;
  };
  for (let seed = FIRST_SEED; seed < FIRST_SEED + ROOMS; seed++)
    it(`ends with one host every page follows in room ${seed}`, async () => {
      const { network, story } = await playRoom(seed, TROUBLES, startLate);
      const hosts = network.livePages().filter((page) => page.game.isHost());
      assert.equal(hosts.length, 1, `hosts seen: ${hostsSeen(network)}\n${story.join("\n")}`);
      assert.equal(new Set(hostsSeen(network)).size, 1, `hosts seen: ${hostsSeen(network)}\n${story.join("\n")}`);
    });
});

describe("the same rooms with a hidden object's owner as host", () => {
  for (let seed = FIRST_SEED; seed < FIRST_SEED + ROOMS; seed++)
    it(`ends with one host every page follows in room ${seed}`, async () => {
      const { network, story } = await playRoom(seed, OBJECT_TROUBLES, hostByObject);
      const hosts = network.livePages().filter((page) => page.game.isHost());
      assert.equal(hosts.length, 1, `hosts seen: ${hostsSeen(network)}\n${story.join("\n")}`);
      assert.equal(new Set(hostsSeen(network)).size, 1, `hosts seen: ${hostsSeen(network)}\n${story.join("\n")}`);
    });
});
