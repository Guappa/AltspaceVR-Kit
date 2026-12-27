import assert from "node:assert/strict";
import { describe, it, type TestContext } from "node:test";
import { createStore, roomJoined, sameStoredValue, type StateScene } from "../src/sdk/index.ts";

type Change = { path: string; value?: unknown; deleted: boolean };

// space state as the app hands it to a page: a write arrives one leaf per event, and SpaceStateSet can be refused
function stateScene(refuse = false) {
  let deliver: (detail: { full: boolean; changes: Change[] }) => void = () => {};
  const written: [string, unknown][] = [];
  const scene: StateScene = {
    On: (event, handler) => {
      if (event !== "space-state") return;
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

  it("tells a watcher added after the room was handed over what it holds, once", (context) => {
    const { store, leaves, settle } = watchedStore(context);
    leaves([leaf("game.round", 3)], true);
    settle();
    const heard: unknown[] = [];
    store.watch("game.round", (value, live) => heard.push([value, live]));
    settle();
    settle();
    assert.deepEqual(heard, [[3, false]]);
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

describe("a store made after the app handed the room over", () => {
  const lateStore = (context: TestContext) => {
    context.mock.timers.enable({ apis: ["setTimeout"] });
    const { scene, leaves } = stateScene();
    scene.spaceStateJson = { public: { "game.slots.a1": 2, "game.slots.b2": 1 }, protected: { "game.owner": "anna" } };
    const store = createStore(scene);
    store.shared = true;
    return { store, leaves, settle: () => context.mock.timers.tick(100) };
  };

  it("reads what the room holds, objects and protected values included", async (context) => {
    const { store } = lateStore(context);
    assert.deepEqual(await store.read("game.slots", "Slots"), { a1: 2, b2: 1 });
    assert.equal(await store.read("game.owner", "Owner"), "anna");
  });

  it("hands each watcher the held value as not live, and none where the room holds nothing", (context) => {
    const { store, settle } = lateStore(context);
    const seen: unknown[] = [];
    store.watch("game.slots", (value, live) => seen.push([value, live]));
    store.watch("game.round", (value, live) => seen.push([value, live]));
    settle();
    assert.deepEqual(seen, [[{ a1: 2, b2: 1 }, false]]);
  });

  it("tells a second watcher of a key without telling the first again", (context) => {
    const { store, settle } = lateStore(context);
    const heard: string[] = [];
    store.watch("game.slots", () => heard.push("first"));
    settle();
    store.watch("game.slots", () => heard.push("second"));
    settle();
    assert.deepEqual(heard, ["first", "second"]);
  });

  it("drops what a later snapshot no longer holds", async (context) => {
    const { store, leaves } = lateStore(context);
    leaves([leaf("game.slots.a1", 3)], true);
    assert.deepEqual(await store.read("game.slots", "Slots"), { a1: 3 });
  });
});

describe("waiting for the room", () => {
  const ANNA = { uid: "uid-anna", id: "session-anna", name: "Anna", isLocal: true };

  function joiningScene(context: TestContext) {
    context.mock.timers.enable({ apis: ["setTimeout", "setInterval"] });
    const { scene: state, leaves } = stateScene();
    let loaded: () => void = () => {};
    const scene = Object.assign(state, {
      Off: () => {},
      localUser: undefined as unknown,
      users: {} as Record<string, unknown>,
      spaceStateJson: { public: {} as Record<string, unknown>, protected: {} },
      WaitForUnityLoaded: () =>
        new Promise<void>((resolve) => {
          loaded = resolve;
        }),
    });
    let joined: boolean | undefined;
    const wait = (): void => {
      void roomJoined(scene as unknown as BS.Scene).then((answer) => {
        joined = answer;
      });
    };
    const flushed = async (): Promise<boolean | undefined> => {
      await new Promise<void>((resolve) => setImmediate(resolve));
      return joined;
    };
    return { scene, leaves, wait, flushed, load: () => loaded() };
  }

  it("ends when the app hands the room over, though it holds nothing", async (context) => {
    const { scene, leaves, wait, flushed } = joiningScene(context);
    wait();
    leaves([leaf("game.round", 1)]);
    assert.equal(await flushed(), undefined);
    leaves([], true);
    assert.equal(await flushed(), undefined, "a snapshot of nothing before the player is in the room says nothing about it");
    scene.users.anna = ANNA;
    leaves([], true);
    context.mock.timers.tick(80);
    assert.equal(await flushed(), true);
  });

  it("ends at once for a page that finds the room's values already there", async (context) => {
    const { scene, wait, flushed } = joiningScene(context);
    scene.spaceStateJson.public["game.round"] = 1;
    wait();
    assert.equal(await flushed(), true);
  });

  it("ends a moment after the player has their place in a loaded world, when an empty room was handed over unheard", async (context) => {
    const { scene, wait, flushed, load } = joiningScene(context);
    wait();
    scene.localUser = { ...ANNA, id: "local" };
    load();
    await flushed();
    context.mock.timers.tick(5000);
    assert.equal(await flushed(), undefined, "the placeholder the app gives before joining is no place in the room");
    scene.users.anna = ANNA;
    context.mock.timers.tick(500);
    assert.equal(await flushed(), undefined);
    context.mock.timers.tick(1000);
    assert.equal(await flushed(), true);
  });

  it("counts values heard just before the time is up", async (context) => {
    const warned = context.mock.method(console, "warn", () => {});
    const { leaves, wait, flushed, load } = joiningScene(context);
    wait();
    load();
    await flushed();
    context.mock.timers.tick(19_950);
    leaves([leaf("game.round", 1)], true);
    context.mock.timers.tick(50);
    assert.equal(await flushed(), undefined);
    context.mock.timers.tick(30);
    assert.equal(await flushed(), true);
    assert.equal(warned.mock.callCount(), 0);
  });

  it("says so when the world itself doesn't load", async (context) => {
    const warned = context.mock.method(console, "warn", () => {});
    const { scene, wait, flushed } = joiningScene(context);
    scene.WaitForUnityLoaded = () => Promise.reject(new Error("the scene did not load"));
    wait();
    assert.equal(await flushed(), false);
    assert.equal(warned.mock.callCount(), 1);
  });

  it("says so, once, when the room is never joined", async (context) => {
    const warned = context.mock.method(console, "warn", () => {});
    const { wait, flushed, load } = joiningScene(context);
    wait();
    load();
    await flushed();
    context.mock.timers.tick(19_000);
    assert.equal(await flushed(), undefined);
    context.mock.timers.tick(1000);
    assert.equal(await flushed(), false);
    assert.equal(warned.mock.callCount(), 1);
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
