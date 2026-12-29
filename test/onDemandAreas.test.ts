import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { type AreaLoad, onDemandAreas } from "../src/features/index.ts";

const HOLDER_ID = 1;
const MARKER_ID = 2;
const FLOOR_ID = 3;
const LONG_AFTER_MS = 120_000;

interface FakeObject {
  name: string;
  unityId: number;
  parent: string;
}

class FakeVector {
  readonly at: readonly number[];
  constructor(...at: number[]) {
    this.at = at;
  }
}

const LAYERS = {
  Default: 0,
  TransparentFX: 1,
  IgnoreRaycast: 2,
  UserLayer1: 3,
  Water: 4,
  UserLayer2: 6,
  UserLayer3: 7,
  UserLayer4: 8,
  UserLayer5: 9,
  UserLayer6: 10,
  UserLayer7: 11,
  Grabbable: 20,
  CharacterColliders: 23,
};
const FLOOR_LAYER = LAYERS.UserLayer2;

const previousSdk = Reflect.get(globalThis, "BS");
beforeEach(() => {
  const CT = { AssetBundle: "AssetBundle", KitItem: "KitItem" };
  Reflect.set(globalThis, "BS", { Vector3: FakeVector, CT, L: LAYERS });
});
afterEach(() => {
  Reflect.set(globalThis, "BS", previousSdk);
});

// the app as an area sees it: elements that hold an object, a table of objects, and one ray's answer
function fakeApp() {
  const objects: Record<string, FakeObject | undefined> = {};
  const elements: ReturnType<typeof makeElement>[] = [];
  const app = {
    hitId: FLOOR_ID,
    hitHeight: 0,
    // what lies on the landing, above the floor
    onLanding: null as number | null,
    asset: "https://example.com/town.bee",
    isStuck: false,
    clock: 0,
    onTick: (): void => {},
  };

  function makeElement() {
    const attributes: Record<string, string> = {};
    const kitItem = { isLoaded: false };
    let onProgress = (_event: { detail: { progress: number } }): void => {};
    const element = {
      attributes,
      kitItem,
      gameObject: null as unknown,
      isRemoved: false,
      isOn: true,
      setAttribute: (name: string, value: string) => (attributes[name] = value),
      getAttribute: (name: string) => attributes[name] ?? null,
      progress: (share: number) => onProgress({ detail: { progress: share } }),
      appear(): void {
        const bundle = { On: (_name: string, handler: typeof onProgress) => (onProgress = handler) };
        const holder = {
          name: "snippet",
          unityId: HOLDER_ID,
          parent: "0",
          SetActive: async (isOn: boolean) => {
            element.isOn = isOn;
          },
          GetComponent: (type: string) => (type === "KitItem" ? kitItem : bundle),
        };
        objects[HOLDER_ID] = holder;
        element.gameObject = holder;
      },
      fill(): void {
        objects[MARKER_ID] = { name: "Marker", unityId: MARKER_ID, parent: String(HOLDER_ID) };
        objects[FLOOR_ID] = { name: "Floor", unityId: FLOOR_ID, parent: String(HOLDER_ID) };
      },
      remove(): void {
        element.isRemoved = true;
        element.gameObject = null;
        if (app.isStuck) return;
        for (const id of [HOLDER_ID, MARKER_ID, FLOOR_ID]) delete objects[id];
      },
    };
    return element;
  }

  const scene = {
    objects,
    Raycast: (_from: unknown, _towards: unknown, _reach: number, mask: number) => {
      const sees = (layer: number): boolean => (mask & (1 << layer)) !== 0;
      if (app.onLanding !== null && sees(app.onLanding)) return Promise.resolve("cast¶77¶0¶0.5¶0¶0¶1¶0");
      return Promise.resolve(sees(FLOOR_LAYER) ? `cast¶${app.hitId}¶0¶${app.hitHeight}¶0¶0¶1¶0` : null);
    },
  };
  const page = {
    createElement: makeElement,
    body: { append: (element: ReturnType<typeof makeElement>) => elements.push(element) },
  };
  const changes: AreaLoad["state"][] = [];
  const areas = onDemandAreas(scene as never, {
    areas: {
      town: {
        title: "Town",
        asset: () => app.asset,
        position: { x: 5, y: 0, z: 0 },
        marker: "Marker",
        floor: "Floor",
        landing: [{ x: 5, y: 0, z: 0 }],
      },
    },
    page: page as never,
    onChange: () => changes.push(areas.view("town").state),
    timing: {
      now: () => app.clock,
      wait: (ms) => {
        app.clock += ms;
        app.onTick();
        return new Promise((done) => setImmediate(done));
      },
    },
  });
  return { app, areas, elements, changes };
}

const failure = (view: AreaLoad): string => (view.state === "failed" ? view.reason : `not failed but ${view.state}`);

describe("areas on demand", () => {
  it("is ready once the prefab is there and its floor stands", async () => {
    const { app, areas, elements } = fakeApp();
    const loading = areas.load("town");
    await Promise.resolve();
    assert.equal(elements[0]!.attributes.asset, "https://example.com/town.bee");
    assert.equal(elements[0]!.attributes.position, "5 0 0");
    elements[0]!.appear();
    app.onTick = () => {
      if (app.clock === 500) elements[0]!.progress(0.5);
      if (app.clock === 500) assert.deepEqual(areas.view("town"), { state: "loading", progress: 0.5 });
      if (app.clock === 1000) elements[0]!.fill();
    };
    assert.equal(await loading, true);
    assert.deepEqual(areas.view("town"), { state: "ready", loadMs: 1000, isWaiting: false });
  });

  it("asks for one area once however often it is pressed", async () => {
    const { app, areas, elements } = fakeApp();
    app.onTick = () => {
      elements[0]!.appear();
      elements[0]!.fill();
    };
    assert.deepEqual(await Promise.all([areas.load("town"), areas.load("town")]), [true, true]);
    assert.equal(elements.length, 1);
  });

  it("never trusts the loaded signal of a bundle that brought nothing", async () => {
    const { app, areas, elements } = fakeApp();
    app.onTick = () => {
      elements[0]!.appear();
      elements[0]!.kitItem.isLoaded = true;
    };
    assert.equal(await areas.load("town"), false);
    assert.match(failure(areas.view("town")), /nothing usable came from https:\/\/example\.com\/town\.bee/);
    assert.equal(elements[0]!.isRemoved, true);
  });

  it("stays shut when another floor lies under the landing, or its own lies too low", async () => {
    for (const wrong of [{ hitId: 99 }, { hitHeight: -0.8 }]) {
      const { app, areas, elements } = fakeApp();
      Object.assign(app, wrong);
      app.onTick = () => {
        elements[0]!.appear();
        elements[0]!.fill();
      };
      assert.equal(await areas.load("town"), false);
      assert.match(failure(areas.view("town")), /1 of 1 landing points/);
    }
  });

  it("gives up on a stalled download and on one the app refuses", async () => {
    const stalled = fakeApp();
    stalled.app.onTick = () => assert.ok(stalled.app.clock < LONG_AFTER_MS);
    assert.equal(await stalled.areas.load("town"), false);
    assert.match(failure(stalled.areas.view("town")), /stopped moving/);
    const refused = fakeApp();
    refused.app.onTick = () => refused.elements[0]!.setAttribute("data-bs-state", "failed");
    assert.equal(await refused.areas.load("town"), false);
    assert.match(failure(refused.areas.view("town")), /refused/);
  });

  it("brings a fresh copy after a removal and drops the answer of a cancelled one", async () => {
    const { app, areas, elements, changes } = fakeApp();
    const first = areas.load("town");
    await Promise.resolve();
    const removal = areas.remove("town");
    const second = areas.load("town");
    app.onTick = () => {
      elements.at(-1)!.appear();
      elements.at(-1)!.fill();
    };
    assert.equal(await removal, true);
    assert.deepEqual(await Promise.all([first, second]), [false, true]);
    assert.equal(elements.length, 2);
    assert.equal(elements[0]!.isRemoved, true);
    assert.deepEqual(changes.slice(0, 3), ["loading", "removing", "absent"]);
    assert.equal(changes.at(-1), "ready");
  });

  it("says so when the app keeps an area's objects after its removal", async () => {
    const { app, areas, elements } = fakeApp();
    app.onTick = () => {
      if (elements[0]!.isRemoved) return;
      elements[0]!.appear();
      elements[0]!.fill();
    };
    await areas.load("town");
    app.isStuck = true;
    assert.equal(await areas.remove("town"), false);
    assert.match(failure(areas.view("town")), /still holds/);
  });

  it("finds the floor under another player or a dropped prop on the landing", async () => {
    for (const layer of [LAYERS.CharacterColliders, LAYERS.Grabbable]) {
      const { app, areas, elements } = fakeApp();
      app.onLanding = layer;
      app.onTick = () => {
        elements[0]!.appear();
        elements[0]!.fill();
      };
      assert.equal(await areas.load("town"), true);
    }
  });

  it("refuses another version while one still stands, and brings it once that one is out", async () => {
    const { app, areas, elements } = fakeApp();
    app.onTick = () => {
      elements.at(-1)!.appear();
      elements.at(-1)!.fill();
    };
    await areas.load("town");
    app.asset = "https://example.com/town-winter.bee";
    const { warn } = console;
    const warned: string[] = [];
    console.warn = (line: string) => warned.push(line);
    try {
      assert.equal(await areas.load("town"), false);
    } finally {
      console.warn = warn;
    }
    assert.match(warned[0]!, /another version of town is still in the world/);
    assert.equal(areas.view("town").state, "ready");
    assert.equal(elements.length, 1);
    app.onTick = () => {};
    await areas.remove("town");
    app.onTick = () => {
      elements.at(-1)!.appear();
      elements.at(-1)!.fill();
    };
    assert.equal(await areas.load("town"), true);
    assert.equal(elements[1]!.attributes.asset, "https://example.com/town-winter.bee");
  });

  it("stays out when it is asked back and sent away again while its last copy is leaving", async () => {
    const { app, areas, elements } = fakeApp();
    app.onTick = () => {
      if (elements[0]!.isRemoved) return;
      elements[0]!.appear();
      elements[0]!.fill();
    };
    await areas.load("town");
    const leaving = areas.remove("town");
    const back = areas.load("town");
    const away = areas.remove("town");
    assert.deepEqual(await Promise.all([leaving, back, away]), [true, false, true]);
    assert.equal(elements.length, 1);
    assert.deepEqual(areas.view("town"), { state: "absent" });
  });

  it("switches as an area's part, with the reason when it can't", async () => {
    const { app, areas, elements } = fakeApp();
    const part = areas.part("town");
    app.onTick = () => {
      elements[0]!.appear();
      elements[0]!.fill();
    };
    await part.switchTo(true);
    assert.equal(areas.view("town").state, "ready");
    app.onTick = () => {};
    await part.switchTo(false);
    assert.equal(areas.view("town").state, "absent");
    app.onTick = () => elements[1]!.setAttribute("data-bs-state", "failed");
    await assert.rejects(part.switchTo(true), /refused/);
  });

  it("won't bring a second copy while the app still holds the last one", async () => {
    const { app, areas, elements } = fakeApp();
    app.onTick = () => {
      if (elements[0]!.isRemoved) return;
      elements[0]!.appear();
      elements[0]!.fill();
    };
    await areas.load("town");
    app.isStuck = true;
    const leaving = areas.remove("town");
    assert.deepEqual(await Promise.all([leaving, areas.load("town")]), [false, false]);
    assert.equal(await areas.load("town"), false);
    assert.match(failure(areas.view("town")), /still holds/);
    assert.equal(elements.length, 1);
  });

  it("gives one part per area, so zones that share an area share it", () => {
    const { areas } = fakeApp();
    assert.equal(areas.part("town"), areas.part("town"));
  });

  async function loadedTown() {
    const town = fakeApp();
    const { app, areas, elements } = town;
    app.onTick = () => {
      elements[0]!.appear();
      elements[0]!.fill();
    };
    await areas.load("town");
    app.onTick = () => {};
    return { ...town, element: elements[0]! };
  }
  const isWaiting = (view: AreaLoad): boolean => view.state === "ready" && view.isWaiting;

  it("switches a ready area off while it waits and proves its floor again on waking", async () => {
    const { app, areas, element } = await loadedTown();
    assert.equal(await areas.standBy("town"), true);
    assert.deepEqual([element.isOn, isWaiting(areas.view("town"))], [false, true]);
    assert.equal(await areas.wake("town"), true);
    assert.deepEqual([element.isOn, isWaiting(areas.view("town"))], [true, false]);
    await areas.standBy("town");
    app.hitId = 0;
    assert.equal(await areas.wake("town"), false);
    assert.deepEqual([element.isOn, isWaiting(areas.view("town"))], [false, true]);
  });

  it("ends up as last asked when it is woken and sent to wait at once", async () => {
    const { areas, element } = await loadedTown();
    await Promise.all([areas.standBy("town"), areas.wake("town"), areas.standBy("town")]);
    assert.deepEqual([element.isOn, isWaiting(areas.view("town"))], [false, true]);
  });

  it("wakes a waiting area for whoever loads it or switches its part on", async () => {
    const { areas, element, elements } = await loadedTown();
    for (const ask of [() => areas.load("town"), () => areas.part("town").switchTo(true)]) {
      await areas.standBy("town");
      await ask();
      assert.deepEqual([element.isOn, isWaiting(areas.view("town")), elements.length], [true, false, 1]);
    }
  });

  it("neither switches off nor wakes an area that isn't loaded, and removes one that waits", async () => {
    const { areas } = await loadedTown();
    await areas.standBy("town");
    assert.equal(await areas.remove("town"), true);
    assert.deepEqual([await areas.standBy("town"), await areas.wake("town")], [false, false]);
  });

  it("won't take an area whose floor could never be checked", () => {
    const town = {
      title: "Town",
      asset: () => "",
      position: { x: 0, y: 0, z: 0 },
      marker: "Marker",
      floor: "Floor",
      landing: [],
    };
    assert.throws(
      () =>
        onDemandAreas({} as never, {
          areas: { town, cave: { ...town, landing: [{ x: Number.NaN, y: 0, z: 0 }] } },
          page: {} as never,
        }),
      /town has no landing points.*cave has a position or landing point/s,
    );
  });
});
