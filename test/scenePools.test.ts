import assert from "node:assert/strict";
import { afterEach, beforeEach, it, mock } from "node:test";
import type { Vec3 } from "../src/math/geometry.ts";
import { effectPool, soundPool } from "../src/sdk/scenePools.ts";

class FakeQuery {
  readonly added: unknown[] = [];
  Add(component: unknown): FakeQuery {
    this.added.push(component);
    return this;
  }
}

function useSdk(withBatches: boolean): void {
  Object.assign(globalThis, {
    BS: {
      Vector3: class {
        constructor(x: number, y: number, z: number) {
          Object.assign(this, { x, y, z });
        }
      },
      PN: { position: "position" },
      CT: { Transform: "Transform" },
      ComponentQuery: withBatches ? FakeQuery : undefined,
    },
  });
}

const settle = (): Promise<void> => new Promise((resolve) => setImmediate(resolve));

function fakeObject(name: string, log: string[]) {
  const transform = { position: { x: 0, y: 0, z: 0 } };
  return {
    transform,
    object: {
      name,
      SetActive: async (on: boolean) => {
        log.push(`${name} ${on ? "on" : "off"}`);
      },
      SetPosition: (point: Vec3) => {
        log.push(`${name} at ${point.x}`);
      },
      GetComponent: () => transform,
    } as unknown as BS.GameObject,
  };
}

beforeEach(() => mock.timers.enable({ apis: ["setTimeout", "Date"], now: 0 }));
afterEach(() => mock.timers.reset());

it("bursts from a free effect, then the one that has played longest, and switches each off after its time", async () => {
  useSdk(true);
  const log: string[] = [];
  const pool = effectPool(
    ["Sparks0", "Sparks1"].map((name) => fakeObject(name, log).object),
    1000,
  );
  pool.burstAt({ x: 1, y: 0, z: 0 });
  await settle();
  mock.timers.tick(100);
  pool.burstAt({ x: 2, y: 0, z: 0 });
  await settle();
  mock.timers.tick(100);
  pool.burstAt({ x: 3, y: 0, z: 0 });
  await settle();
  assert.deepEqual(log, [
    "Sparks0 at 1",
    "Sparks0 on",
    "Sparks1 at 2",
    "Sparks1 on",
    "Sparks0 off",
    "Sparks0 at 3",
    "Sparks0 on",
  ]);
  log.length = 0;
  mock.timers.tick(900);
  assert.deepEqual(log, ["Sparks1 off"]);
  mock.timers.tick(200);
  assert.deepEqual(log, ["Sparks1 off", "Sparks0 off"]);
});

function fakeSources(count: number) {
  const played: string[] = [];
  const log: string[] = [];
  const sources = [...Array(count).keys()].map((index) => {
    const { object, transform } = fakeObject(`Voice${index}`, log);
    return {
      transform,
      pooled: { object, audio: { PlayOneShot: (clip: number) => played.push(`${index}:${clip}@${transform.position.x}`) } },
    };
  });
  const batches: number[] = [];
  const scene = {
    SetComponents: async (query: FakeQuery) => {
      batches.push(query.added.length);
    },
  };
  return { played, log, batches, scene, sources: sources.map(({ pooled }) => pooled as unknown as never) };
}

it("places a turn's sounds in one message, plays a clip once where two ask for it side by side, and never more than the pool holds", async () => {
  useSdk(true);
  const { played, batches, scene, sources } = fakeSources(3);
  const sounds = soundPool(scene as unknown as BS.Scene, sources, { clipMs: 500 });
  sounds.playAt(4, { x: 1, y: 0, z: 0 });
  sounds.playAt(4, { x: 1.2, y: 0, z: 0 });
  sounds.playAt(7, { x: 1, y: 0, z: 0 });
  sounds.playAt(4, { x: 9, y: 0, z: 0 });
  sounds.playAt(2, { x: 5, y: 0, z: 0 });
  await settle();
  assert.deepEqual(batches, [3]);
  assert.deepEqual(played, ["0:4@1", "1:7@1", "2:4@9"]);
});

it("places each source on its own where the app has no batched writes", async () => {
  useSdk(false);
  const { played, log, batches, scene, sources } = fakeSources(2);
  const sounds = soundPool(scene as unknown as BS.Scene, sources, { clipMs: 500 });
  sounds.playAt(1, { x: 3, y: 0, z: 0 });
  await settle();
  assert.deepEqual([batches, log, played], [[], ["Voice0 at 3"], ["0:1@0"]]);
});
