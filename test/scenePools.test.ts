import assert from "node:assert/strict";
import { afterEach, beforeEach, it, mock } from "node:test";
import type { Vec3 } from "../src/math/geometry.ts";
import { effectPool, soundPool } from "../src/sdk/scenePools.ts";

Object.assign(globalThis, {
  BS: {
    Vector3: class {
      constructor(x: number, y: number, z: number) {
        Object.assign(this, { x, y, z });
      }
    },
  },
});

const settle = (): Promise<void> => new Promise((resolve) => setImmediate(resolve));

// as the app's own: SetActive and SetPosition each resolve once Unity has the change
function fakeObject(name: string, log: string[], refuseMoves = false) {
  const placed = { x: 0 };
  return {
    placed,
    object: {
      name,
      SetActive: async (on: boolean) => {
        log.push(`${name} ${on ? "on" : "off"}`);
      },
      SetPosition: async (point: Vec3) => {
        if (refuseMoves) throw new Error("object_missing");
        placed.x = point.x;
        log.push(`${name} at ${point.x}`);
      },
    } as unknown as BS.GameObject,
  };
}

beforeEach(() => mock.timers.enable({ apis: ["setTimeout", "Date"], now: 0 }));
afterEach(() => {
  mock.timers.reset();
  mock.restoreAll();
});

it("bursts from a free effect, then the one that has played longest, and switches each off after its time", async () => {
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

it("restarts an effect still on when the clock has passed its time before its off timer ran", async () => {
  const log: string[] = [];
  let now = 0;
  const pool = effectPool([fakeObject("Sparks0", log).object], 1000, () => now);
  pool.burstAt({ x: 1, y: 0, z: 0 });
  await settle();
  now = 1001;
  pool.burstAt({ x: 2, y: 0, z: 0 });
  await settle();
  assert.deepEqual(log, ["Sparks0 at 1", "Sparks0 on", "Sparks0 off", "Sparks0 at 2", "Sparks0 on"]);
});

it("switches off every effect still on and fires no timer after a dispose", async () => {
  const log: string[] = [];
  const pool = effectPool(
    ["Sparks0", "Sparks1"].map((name) => fakeObject(name, log).object),
    1000,
  );
  pool.burstAt({ x: 1, y: 0, z: 0 });
  await settle();
  log.length = 0;
  pool.dispose();
  mock.timers.tick(2000);
  await settle();
  assert.deepEqual(log, ["Sparks0 off"]);
});

function fakeSources(count: number, refuseMoves = false) {
  const played: string[] = [];
  const log: string[] = [];
  const sources = [...Array(count).keys()].map((index) => {
    const { object, placed } = fakeObject(`Voice${index}`, log, refuseMoves);
    const audio = { PlayOneShot: (clip: number) => played.push(`${index}:${clip}@${placed.x}`) };
    return { object, audio } as unknown as never;
  });
  return { played, log, sources };
}

it("moves each source before it plays, plays a clip once where two ask for it side by side, and never more than the pool holds", async () => {
  const { played, log, sources } = fakeSources(3);
  const sounds = soundPool(sources, { clipMs: 500 });
  sounds.playAt(4, { x: 1, y: 0, z: 0 });
  sounds.playAt(4, { x: 1.2, y: 0, z: 0 });
  sounds.playAt(7, { x: 1, y: 0, z: 0 });
  sounds.playAt(4, { x: 9, y: 0, z: 0 });
  sounds.playAt(2, { x: 5, y: 0, z: 0 });
  await settle();
  assert.deepEqual(log, ["Voice0 at 1", "Voice1 at 1", "Voice2 at 9"]);
  assert.deepEqual(played, ["0:4@1", "1:7@1", "2:4@9"]);
});

it("says why in the log and plays nothing from a source the app won't move", async () => {
  const warned: string[] = [];
  mock.method(console, "warn", (line: string) => warned.push(line));
  const { played, sources } = fakeSources(1, true);
  soundPool(sources, { clipMs: 500 }).playAt(1, { x: 3, y: 0, z: 0 });
  await settle();
  assert.deepEqual(played, []);
  assert.match(warned[0]!, /Sound Voice0: .*object_missing/);
});
