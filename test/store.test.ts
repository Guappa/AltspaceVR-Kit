import assert from "node:assert/strict";
import { describe, it, type TestContext } from "node:test";
import { createStore, sameStoredValue, type StateScene } from "../src/sdk/index.ts";

type Change = { path: string; value?: unknown; deleted: boolean };

// space state as the app hands it to a page: a write arrives one leaf per event, and SpaceStateSet can be refused
function stateScene(refuse = false) {
  let deliver: (detail: { full: boolean; changes: Change[] }) => void = () => {};
  const written: [string, unknown][] = [];
  const scene: StateScene = {
    On: (_event, handler) => {
      deliver = (detail) => handler({ detail });
    },
    SpaceStateGet: async (path) => (path === "game.remote" ? 7 : undefined),
    SpaceStateSet: async (path, value) => {
      if (refuse) throw { code: "rate-limited" };
      written.push([path, value]);
    },
  };
  return { scene, written, leaves: (changes: Change[], full = false) => deliver({ full, changes }) };
}

const leaf = (path: string, value: unknown): Change => ({ path, value, deleted: false });

function watchedStore(context: TestContext, refuse = false) {
  context.mock.timers.enable({ apis: ["setTimeout"] });
  const state = stateScene(refuse);
  const store = createStore(state.scene);
  const seen: [unknown, boolean][] = [];
  store.watch("game.slots", (value, live) => seen.push([value, live]));
  return { ...state, store, seen, settle: () => context.mock.timers.tick(100) };
}

describe("the space-state store", () => {
  it("waits for a write's burst of leaves to end and hands its watchers the whole value once", (context) => {
    const { leaves, seen, settle } = watchedStore(context);
    leaves([{ path: "game.slots", deleted: true }]);
    leaves([leaf("game.slots.a1", 2)]);
    leaves([leaf("game.slots.b2", 1)]);
    settle();
    assert.deepEqual(seen, [[{ a1: 2, b2: 1 }, true]]);
  });

  it("hands a joining page's catch-up over as not live", (context) => {
    const { leaves, seen, settle } = watchedStore(context);
    leaves([leaf("game.slots.a1", 2)], true);
    settle();
    assert.deepEqual(seen, [[{ a1: 2 }, false]]);
  });

  it("keeps a change its screen turns away from every watcher", (context) => {
    const { store, leaves, seen, settle } = watchedStore(context);
    store.screen("game.slots", (value) => (value as Record<string, number>).a1 !== 99);
    leaves([leaf("game.slots.a1", 99)]);
    settle();
    assert.deepEqual(seen, []);
  });

  it("keeps a write on this client alone while state isn't shared, and says it stayed", async (context) => {
    const { store, written, seen, settle } = watchedStore(context);
    assert.equal(await store.share("game.slots", { a1: 1 }, "Slots"), false);
    settle();
    assert.deepEqual(written, []);
    assert.deepEqual(seen, [[{ a1: 1 }, true]]);
  });

  it("leaves a refused write unshown and warns once with the app's code", async (context) => {
    const warned = context.mock.method(console, "warn", () => {});
    const { store, settle, seen } = watchedStore(context, true);
    store.shared = true;
    assert.equal(await store.share("game.slots", { a1: 1 }, "Slots"), false);
    settle();
    assert.deepEqual(seen, []);
    assert.equal(warned.mock.callCount(), 1);
    assert.match(String(warned.mock.calls[0]?.arguments[0]), /rate-limited/);
  });

  it("drops a leaf a player writes under a prototype's name, so no page's objects pick it up", (context) => {
    const { leaves, seen, settle } = watchedStore(context);
    leaves([leaf("game.slots.__proto__.isSpaceAdmin", true), leaf("game.slots.constructor.prototype.isOwner", true)]);
    leaves([
      { path: "game.slots", value: JSON.parse('{"__proto__":{"isHost":true}}'), deleted: false },
      leaf("game.slots.a1", 2),
    ]);
    settle();
    const probe: Record<string, unknown> = {};
    assert.deepEqual([probe.isSpaceAdmin, probe.isOwner, probe.isHost], [undefined, undefined, undefined]);
    assert.deepEqual(seen, [[{ a1: 2 }, true]]);
  });

  it("reads what it holds, then asks the app for what it doesn't", async (context) => {
    const { store, leaves } = watchedStore(context);
    leaves([leaf("game.gold", 5)]);
    store.shared = true;
    assert.equal(await store.read("game.gold", "Gold"), 5);
    assert.equal(await store.read("game.remote", "Remote"), 7);
  });
});

describe("two stored values", () => {
  it("are the same whatever order their members came in, and with empty members dropped", () => {
    assert.equal(sameStoredValue({ a1: 1, b2: { level: 2 } }, { b2: { level: 2 }, a1: 1 }), true);
    assert.equal(sameStoredValue({ a1: 1, weed: undefined, bed: {} }, { a1: 1 }), true);
    assert.equal(sameStoredValue({ a1: 1 }, { a1: 2 }), false);
    assert.equal(sameStoredValue([1, 2], { 0: 1, 1: 2 }), false);
  });
});
