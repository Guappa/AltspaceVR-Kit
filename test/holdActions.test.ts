import assert from "node:assert/strict";
import fs from "node:fs";
import { afterEach, beforeEach, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { HOLD_MESSAGES, type HoldActionOptions, type HoldActions, wireHoldActions } from "../src/features/index.ts";
import { arcadeRoom, playerOf } from "./support/arcadeRoom.ts";
import { advance, asScene, closeRooms, type FakePage, type Network, runAs } from "./support/fakeRoom.ts";
import { fakeZone } from "./support/fakeZone.ts";
import { type GraphMessage, recordGraphMessages } from "./support/graphMessages.ts";

const GRAPH = "hold";
const TAG = "yard-hold";
const KEYS = { E: 101, G: 103, H: 104, W: 119 };
const SECONDS = { flag: 5, generator: 3 };
type Name = keyof typeof SECONDS;

const previousSdk = Reflect.get(globalThis, "BS");
beforeEach(() => Reflect.set(globalThis, "BS", { KeyCode: KEYS }));
afterEach(() => {
  closeRooms();
  Reflect.set(globalThis, "BS", previousSdk);
});

interface Worker {
  page: FakePage;
  holds: HoldActions<Name>;
  zones: Record<Name, ReturnType<typeof fakeZone>>;
  sent: GraphMessage[];
  offers: (Name | null)[];
  graphSays(message: string): Promise<void>;
  key(event: "key-press" | "key-release", key: number): Promise<void>;
}

interface Yard {
  network: Network;
  workers: Worker[];
  todo: Set<Name>;
  done: string[];
}

async function wire(yard: Yard, page: FakePage, extra: Partial<HoldActionOptions<Name>>): Promise<Worker> {
  const sent: GraphMessage[] = [];
  const offers: (Name | null)[] = [];
  const zones = { flag: fakeZone("flag"), generator: fakeZone("generator") };
  let hear: (event: { detail: string }) => void = () => undefined;
  const holder = {
    On: (_event: string, handler: typeof hear) => {
      hear = handler;
    },
    Off: () => undefined,
  } as unknown as BS.GameObject;
  Object.assign(page.scene, { SendToVisualScripting: recordGraphMessages(sent) });
  const holds = await runAs(page, () =>
    wireHoldActions<Name>(asScene(page.scene), page.game, {
      tag: TAG,
      graph: GRAPH,
      holder,
      actions: {
        flag: { zone: zones.flag.zone, seconds: SECONDS.flag },
        generator: { zone: zones.generator.zone, seconds: SECONDS.generator },
      },
      offered: (name) => yard.todo.has(name),
      onDone: (name, uid) => {
        yard.done.push(`${uid} ${name}`);
        yard.todo.delete(name);
      },
      onOffer: (name) => offers.push(name),
      ...extra,
    }),
  );
  return {
    page,
    holds,
    zones,
    sent,
    offers,
    graphSays: (message) => runAs(page, () => hear({ detail: message })),
    key: (event, key) => runAs(page, () => page.scene.emit(event, { key })),
  };
}

async function yardOf(count: number, extra: Partial<HoldActionOptions<Name>> = {}): Promise<Yard> {
  const network = await arcadeRoom(count);
  const yard: Yard = { network, workers: [], todo: new Set<Name>(["flag", "generator"]), done: [] };
  for (let index = 0; index < count; index++) yard.workers.push(await wire(yard, network.page(playerOf(index).uid), extra));
  await advance(500);
  return yard;
}

const enter = (worker: Worker, name: Name): Promise<void> => runAs(worker.page, () => worker.zones[name].enter());
const exit = (worker: Worker, name: Name): Promise<void> => runAs(worker.page, () => worker.zones[name].leave());
const lastSent = ({ sent }: Worker, message: string): unknown =>
  sent.filter(({ id }) => id === `${GRAPH}:${message}`).at(-1)?.data;
const countSent = ({ sent }: Worker, message: string): number => sent.filter(({ id }) => id === `${GRAPH}:${message}`).length;

async function hold(worker: Worker, seconds: number): Promise<void> {
  await worker.graphSays(HOLD_MESSAGES.begun);
  await advance(seconds * 1000);
  await worker.graphSays(HOLD_MESSAGES.held);
  await advance(500);
}

describe("holding to complete an action", () => {
  it("offers the graph the place entered last, and the other again on the way out", async () => {
    const yard = await yardOf(1);
    const [worker] = yard.workers as [Worker];
    await enter(worker, "flag");
    assert.equal(lastSent(worker, HOLD_MESSAGES.offer), SECONDS.flag);
    await enter(worker, "generator");
    assert.equal(lastSent(worker, HOLD_MESSAGES.offer), SECONDS.generator);
    await exit(worker, "generator");
    await exit(worker, "flag");
    assert.deepEqual(worker.offers, ["flag", "generator", "flag", null]);
    assert.equal(lastSent(worker, HOLD_MESSAGES.offer), 0);
  });

  it("has the host carry a full hold out once, and offers it no more once done", async () => {
    const yard = await yardOf(3);
    const worker = yard.workers[1]!;
    await enter(worker, "flag");
    await hold(worker, SECONDS.flag);
    assert.deepEqual(yard.done, [`${worker.page.uid} flag`]);
    await advance(20_000);
    assert.equal(yard.done.length, 1);
    assert.equal(worker.offers.at(-1), null);
  });

  it("works for the host's own player too, and again when the world offers it again", async () => {
    const yard = await yardOf(1, {
      onDone: (_name, uid) => {
        yard.done.push(uid);
      },
    });
    const [worker] = yard.workers as [Worker];
    await enter(worker, "generator");
    await hold(worker, SECONDS.generator);
    await hold(worker, SECONDS.generator);
    assert.equal(yard.done.length, 2);
  });

  it("turns down a hold shorter than the action takes", async () => {
    const yard = await yardOf(2);
    const worker = yard.workers[1]!;
    await enter(worker, "flag");
    await hold(worker, 1);
    await advance(5000);
    assert.deepEqual(yard.done, []);
    assert.equal(lastSent(worker, HOLD_MESSAGES.offer), SECONDS.flag, "and offers it again");
  });

  it("carries out a finished hold whose first request was lost", async () => {
    const yard = await yardOf(2);
    const worker = yard.workers[1]!;
    await enter(worker, "flag");
    let isLost = true;
    yard.network.drops = ({ message }) => isLost && message.tag === `${TAG}:done`;
    await hold(worker, SECONDS.flag);
    isLost = false;
    await advance(6000);
    assert.equal(yard.done.length, 1);
  });

  it("shows everyone who is working and how far, and clears someone who vanishes", async () => {
    const heard: string[] = [];
    const yard = await yardOf(3, { onWorkers: (name, workers) => heard.push(`${name} ${workers.length}`) });
    const [watcher, first, second] = yard.workers as [Worker, Worker, Worker];
    await enter(first, "flag");
    await enter(second, "flag");
    await first.graphSays(HOLD_MESSAGES.begun);
    await second.graphSays(HOLD_MESSAGES.begun);
    await advance(2500);
    const seen = await runAs(watcher.page, () => watcher.holds.workers("flag"));
    assert.equal(seen.length, 2);
    assert.ok(seen.every(({ progress }) => progress > 0.4 && progress < 0.6));
    first.page.dead = true;
    await second.graphSays(HOLD_MESSAGES.ended);
    await advance(3500);
    assert.deepEqual(watcher.holds.workers("flag"), []);
    assert.ok(heard.includes("flag 2"));
  });

  it("carries out a long hold the network went quiet in the middle of", async () => {
    const yard = await yardOf(2);
    const worker = yard.workers[1]!;
    await enter(worker, "flag");
    await worker.graphSays(HOLD_MESSAGES.begun);
    await advance(1000);
    yard.network.drops = ({ message }) => message.tag === `${TAG}:work`;
    await advance(3000);
    yard.network.drops = () => false;
    await advance(1000);
    await worker.graphSays(HOLD_MESSAGES.held);
    await advance(500);
    assert.equal(yard.done.length, 1);
  });

  it("stops the graph when the world interrupts", async () => {
    const yard = await yardOf(1);
    const [worker] = yard.workers as [Worker];
    await runAs(worker.page, () => worker.holds.interrupt());
    assert.equal(countSent(worker, HOLD_MESSAGES.letGo), 1);
  });
});

describe("holding with a keyboard", () => {
  it("passes a grab key's press and release on, and no other key", async () => {
    const yard = await yardOf(1);
    const [worker] = yard.workers as [Worker];
    await worker.key("key-press", KEYS.E);
    assert.equal(countSent(worker, HOLD_MESSAGES.press), 0, "nothing is offered yet");
    await enter(worker, "flag");
    await worker.key("key-press", KEYS.W);
    assert.equal(countSent(worker, HOLD_MESSAGES.press), 0);
    await worker.key("key-press", KEYS.E);
    assert.equal(countSent(worker, HOLD_MESSAGES.press), 1);
    await worker.graphSays(HOLD_MESSAGES.begun);
    await worker.key("key-release", KEYS.E);
    assert.equal(countSent(worker, HOLD_MESSAGES.letGo), 1);
  });

  it("passes on the release of a tap too short for the graph to have answered", async () => {
    const yard = await yardOf(1);
    const [worker] = yard.workers as [Worker];
    await enter(worker, "flag");
    await worker.key("key-press", KEYS.E);
    await worker.key("key-release", KEYS.E);
    assert.equal(countSent(worker, HOLD_MESSAGES.letGo), 1);
  });

  it("starts with one press and stops with the next for a player who can't hold", async () => {
    const yard = await yardOf(1, { tapInstead: () => true });
    const [worker] = yard.workers as [Worker];
    assert.equal(lastSent(worker, HOLD_MESSAGES.tap), true);
    await enter(worker, "flag");
    await worker.key("key-press", KEYS.G);
    await worker.graphSays(HOLD_MESSAGES.begun);
    await worker.key("key-release", KEYS.G);
    await worker.key("key-press", KEYS.G);
    assert.equal(countSent(worker, HOLD_MESSAGES.letGo), 0, "the same press as the app sees it");
    await advance(1000);
    await worker.key("key-press", KEYS.G);
    assert.equal(countSent(worker, HOLD_MESSAGES.letGo), 1);
  });
});

describe("the words the hold graph shares", () => {
  const graphSide = fs.readFileSync(fileURLToPath(new URL("../unity/Editor/HoldGraph.cs", import.meta.url)), "utf8");
  for (const [name, word] of Object.entries(HOLD_MESSAGES))
    it(`has "${word}" on both sides`, () => {
      const constant = `${name[0]!.toUpperCase()}${name.slice(1)}Message`;
      assert.equal(new RegExp(`${constant} = "([^"]*)";`).exec(graphSide)?.[1], word);
    });
});
