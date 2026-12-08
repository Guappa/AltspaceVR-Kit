import assert from "node:assert/strict";
import { describe, it, type TestContext } from "node:test";
import { createStore, type StateScene } from "../src/sdk/index.ts";

function deferred() {
  let resolve!: () => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<void>((complete, fail) => {
    resolve = complete;
    reject = fail;
  });
  return { promise, resolve, reject };
}

function limitedStore(context: TestContext, refusals: number) {
  context.mock.timers.enable({ apis: ["setTimeout", "Date"], now: 0 });
  const warned = context.mock.method(console, "warn", () => {});
  const attempts: { at: number; value: unknown }[] = [];
  const held = new Map<string, unknown>();
  const scene: StateScene = {
    On() {},
    SpaceStateGet: async (path) => held.get(path),
    async SpaceStateSet(path, value) {
      attempts.push({ at: Date.now(), value });
      if (attempts.length <= refusals) throw { code: "rate_limited" };
      held.set(path, value);
    },
  };
  const store = createStore(scene);
  store.shared = true;
  const tick = async (ms: number): Promise<void> => {
    context.mock.timers.tick(ms);
    await new Promise<void>((resolve) => setImmediate(resolve));
  };
  return { store, scene, attempts, held, warned, tick };
}

describe("rate-limited state writes", () => {
  it("backs off from half a second to four seconds, keeping only the latest value and logging once per burst", async (context) => {
    const { store, attempts, held, warned, tick } = limitedStore(context, 5);
    const first = store.share("score", 1, "Score");
    await tick(0);
    const second = store.share("score", 2, "Score");
    const latest = store.share("score", 3, "Score");
    assert.equal(await first, false);
    assert.equal(await second, false);
    assert.equal(store.writing(), true);
    for (const delay of [500, 1000, 2000, 4000, 4000]) await tick(delay);
    assert.equal(await latest, true);
    assert.equal(held.get("score"), 3);
    assert.deepEqual(
      attempts.map(({ at }) => at),
      [0, 500, 1500, 3500, 7500, 11500],
    );
    assert.deepEqual(
      attempts.map(({ value }) => value),
      [1, 3, 3, 3, 3, 3],
    );
    assert.equal(warned.mock.calls.length, 1);
    assert.equal(store.writing(), false);
  });

  it("waits for an in-flight write before sending a newer value for that key", async (context) => {
    const { store, scene, held, tick } = limitedStore(context, 0);
    const finish = deferred();
    const sent: unknown[] = [];
    scene.SpaceStateSet = async (path, value) => {
      sent.push(value);
      if (value === 1) await finish.promise;
      held.set(path, value);
    };
    const older = store.share("score", 1, "Score");
    const newer = store.share("score", 2, "Score");
    await tick(0);
    assert.deepEqual(sent, [1]);
    finish.resolve();
    assert.deepEqual(await Promise.all([older, newer]), [true, true]);
    assert.deepEqual(sent, [1, 2]);
    assert.equal(held.get("score"), 2);
  });

  it("cancels the queued write when its owner loses the key", async (context) => {
    const { store, attempts, held, tick } = limitedStore(context, 3);
    let owns = true;
    const write = store.share("score", 1, "Score", () => owns);
    await tick(0);
    owns = false;
    await tick(500);
    assert.equal(await write, false);
    assert.equal(attempts.length, 1);
    assert.equal(held.has("score"), false);
    assert.equal(store.writing(), false);
  });

  it("does not keep a superseded failed write locally", async (context) => {
    const { store, scene, held } = limitedStore(context, 0);
    const refused = deferred();
    scene.SpaceStateSet = async (path, value) => {
      if (value === 1) await refused.promise;
      held.set(path, value);
    };
    const older = store.share("score", 1, "Score");
    const newer = store.share("score", 2, "Score");
    refused.reject({ code: "not_authorized" });
    assert.deepEqual(await Promise.all([older, newer]), [false, true]);
    assert.equal(await store.read("score", "Score"), 2);
  });

  it("retries a write the connection dropped instead of showing it as shared", async (context) => {
    const { store, scene, held, tick } = limitedStore(context, 0);
    let calls = 0;
    scene.SpaceStateSet = async (path, value) => {
      calls += 1;
      if (calls === 1) throw { code: "not_connected" };
      if (calls === 2) throw { code: "session_not_found" };
      held.set(path, value);
    };
    const shared = store.share("host", "uid-a", "Host");
    for (let step = 0; step < 4; step++) await tick(1000);
    assert.equal(await shared, true);
    assert.equal(held.get("host"), "uid-a");
  });

  it("keeps a refused write off this page's copy of shared state", async (context) => {
    const { store, scene, held } = limitedStore(context, 0);
    scene.SpaceStateSet = async () => {
      throw { code: "not_authorized" };
    };
    assert.equal(await store.share("host", "uid-a", "Host"), false);
    assert.equal(held.has("host"), false);
    assert.equal(await store.read("host", "Host"), undefined);
  });

  it("runs on its own copy when the app holds no shared state", async (context) => {
    const { store, scene } = limitedStore(context, 0);
    scene.SpaceStateSet = async () => {
      throw { code: "app_unavailable" };
    };
    assert.equal(await store.share("score", 3, "Score"), false);
    assert.equal(await store.read("score", "Score"), 3);
  });
});
