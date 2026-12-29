import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { wireAreaScenery } from "../src/features/index.ts";
import { fakeZone } from "./support/fakeZone.ts";

const nextTurn = (): Promise<void> => new Promise((done) => setImmediate(done));

function fakeRoot(name: string) {
  const root = {
    name,
    isOn: true,
    switches: 0,
    failure: null as string | null,
    isSlow: false,
    finish: (): void => {},
    SetActive(on: boolean): Promise<void> {
      if (root.failure) return Promise.reject({ code: root.failure });
      root.isOn = on;
      root.switches += 1;
      return root.isSlow ? new Promise((done) => (root.finish = done)) : Promise.resolve();
    },
  };
  return root;
}
const asObject = (root: ReturnType<typeof fakeRoot>): BS.GameObject => root as unknown as BS.GameObject;

function lodgeAndLake() {
  const scene = { objects: {} };
  const zones = { lodge: fakeZone("lodge"), lake: fakeZone("lake"), path: fakeZone("path") };
  const roots = { lodge: fakeRoot("Lodge"), lake: fakeRoot("Lake") };
  const areas = {
    lodge: { zone: zones.lodge.zone, scenery: asObject(roots.lodge) },
    lake: { zone: zones.lake.zone, scenery: asObject(roots.lake) },
    path: { zone: zones.path.zone },
  };
  return {
    scene,
    zones,
    roots,
    areas,
    on: () => ({ lodge: roots.lodge.isOn, lake: roots.lake.isOn }),
  };
}

async function warningsOf(run: () => Promise<void>): Promise<string[]> {
  const { warn } = console;
  const lines: string[] = [];
  console.warn = (line: string) => lines.push(line);
  try {
    await run();
  } finally {
    console.warn = warn;
  }
  return lines;
}

describe("area scenery", () => {
  it("leaves everything on until a zone reports the player, then only where they stand", () => {
    const { scene, zones, areas, on } = lodgeAndLake();
    const scenery = wireAreaScenery(scene, areas);
    assert.deepEqual(on(), { lodge: true, lake: true });
    zones.lodge.enter();
    assert.equal(scenery.standing(), "lodge");
    assert.deepEqual(on(), { lodge: true, lake: false });
  });

  it("starts from the zone a player already stands in", () => {
    const { scene, zones, areas, on } = lodgeAndLake();
    zones.lake.enter();
    wireAreaScenery(scene, areas);
    assert.deepEqual(on(), { lodge: false, lake: true });
  });

  it("keeps the area just left on while the player is between areas", () => {
    const { scene, zones, areas, on } = lodgeAndLake();
    const scenery = wireAreaScenery(scene, areas);
    zones.lodge.enter();
    zones.lodge.leave();
    assert.equal(scenery.standing(), null);
    assert.deepEqual(on(), { lodge: true, lake: false });
    zones.lake.enter();
    assert.deepEqual(on(), { lodge: false, lake: true });
    zones.lake.leave();
    zones.path.enter();
    assert.deepEqual(on(), { lodge: false, lake: false });
  });

  it("keeps the respawn area on wherever the player stands", () => {
    const { scene, zones, areas, on } = lodgeAndLake();
    const scenery = wireAreaScenery(scene, areas);
    zones.lodge.enter();
    scenery.setRespawnArea("lake");
    assert.deepEqual(on(), { lodge: true, lake: true });
    scenery.setRespawnArea("lodge");
    assert.deepEqual(on(), { lodge: true, lake: false });
  });

  it("is ready only once the area is on, stays on through the jump, and goes off once the player is somewhere else", async () => {
    const { scene, zones, roots, areas, on } = lodgeAndLake();
    const scenery = wireAreaScenery(scene, areas);
    zones.lodge.enter();
    roots.lake.isSlow = true;
    let isReady = false;
    const waiting = scenery.ready("lake").then(() => {
      isReady = true;
    });
    assert.deepEqual(on(), { lodge: true, lake: true });
    await nextTurn();
    assert.equal(isReady, false);
    roots.lake.finish();
    await waiting;
    assert.equal(isReady, true);
    zones.lodge.leave();
    assert.deepEqual(on(), { lodge: true, lake: true });
    zones.lodge.enter();
    scenery.setRespawnArea("lodge");
    assert.deepEqual(on(), { lodge: true, lake: true });
    zones.path.enter();
    assert.deepEqual(on(), { lodge: true, lake: false });
    await scenery.ready("path");
  });

  it("says so when an area won't switch, fails a move that waits for it, and tries again", async () => {
    const { scene, zones, roots, areas, on } = lodgeAndLake();
    const scenery = wireAreaScenery(scene, areas);
    zones.lodge.enter();
    roots.lake.failure = "NOT_FOUND";
    const warned = await warningsOf(async () => {
      await assert.rejects(scenery.ready("lake"));
    });
    assert.equal(warned.length, 1);
    assert.match(warned[0]!, /lake didn't switch on.*NOT_FOUND/);
    roots.lake.failure = null;
    await scenery.ready("lake");
    assert.deepEqual(on(), { lodge: true, lake: true });
  });

  it("sends one switch per change and never turns off a root two areas share", () => {
    const { scene, zones, roots, areas, on } = lodgeAndLake();
    wireAreaScenery(scene, { ...areas, path: { zone: zones.path.zone, scenery: asObject(roots.lodge) } });
    zones.lodge.enter();
    const { switches } = roots.lodge;
    zones.path.enter();
    zones.lodge.enter();
    assert.equal(roots.lodge.switches, switches);
    assert.deepEqual(on(), { lodge: true, lake: false });
  });

  it("leaves everything on once disposed", () => {
    const { scene, zones, areas, on } = lodgeAndLake();
    const scenery = wireAreaScenery(scene, areas);
    zones.lodge.enter();
    scenery.dispose();
    scenery.setRespawnArea("lodge");
    zones.lake.enter();
    assert.deepEqual(on(), { lodge: true, lake: true });
  });

  it("switches an area back on for a player who steps back out of an overlapping zone", () => {
    const { scene, zones, areas, on } = lodgeAndLake();
    const scenery = wireAreaScenery(scene, areas);
    zones.lodge.enter();
    zones.lake.enter();
    assert.deepEqual(on(), { lodge: false, lake: true });
    zones.lake.leave();
    assert.equal(scenery.standing(), "lodge");
    assert.deepEqual(on(), { lodge: true, lake: false });
  });

  it("refuses scenery inside another area's", () => {
    const { scene, roots, areas } = lodgeAndLake();
    Object.assign(roots.lake, { parent: "7" });
    assert.throws(
      () => wireAreaScenery({ ...scene, objects: { 7: asObject(roots.lodge) } }, areas),
      /lake's scenery sits inside another area's/,
    );
  });

  it("refuses a zone inside scenery that gets switched off", () => {
    const { scene, zones, roots, areas } = lodgeAndLake();
    Object.assign(zones.lake.zone, { parent: "7" });
    assert.throws(
      () => wireAreaScenery({ ...scene, objects: { 7: asObject(roots.lodge) } }, areas),
      /lake's zone sits inside scenery/,
    );
  });

  describe("with an area loaded on demand", () => {
    function fakePart() {
      const part = {
        asked: [] as boolean[],
        settle: (_problem?: Error): void => {},
        switchTo(on: boolean): Promise<void> {
          part.asked.push(on);
          if (!on) return Promise.resolve();
          return new Promise((done, fail) => (part.settle = (problem) => (problem ? fail(problem) : done())));
        },
      };
      return part;
    }
    function lodgeAndCave() {
      const { scene, zones, roots, areas, on } = lodgeAndLake();
      const cave = fakePart();
      const caveZone = fakeZone("cave");
      const scenery = wireAreaScenery(scene, { ...areas, cave: { zone: caveZone.zone, onDemand: cave } });
      return { scenery, zones, roots, on, cave, caveZone };
    }

    it("loads it only when asked, and takes it out once the player has arrived elsewhere", async () => {
      const { scenery, zones, on, cave, caveZone } = lodgeAndCave();
      assert.deepEqual(cave.asked, []);
      zones.lodge.enter();
      let isReady = false;
      const waiting = scenery.ready("cave").then(() => {
        isReady = true;
      });
      await nextTurn();
      assert.equal(isReady, false);
      cave.settle();
      await waiting;
      zones.lodge.leave();
      caveZone.enter();
      assert.deepEqual(on(), { lodge: false, lake: false });
      caveZone.leave();
      assert.deepEqual(cave.asked, [true]);
      zones.lodge.enter();
      assert.deepEqual(cave.asked, [true, false]);
    });

    it("keeps an area asked for before any zone reported the player", async () => {
      const { scenery, zones, cave } = lodgeAndCave();
      const waiting = scenery.ready("cave");
      zones.lodge.enter();
      cave.settle();
      await waiting;
      assert.deepEqual(cave.asked, [true]);
    });

    it("keeps the newer of two spawn moves to one area when the older is cancelled late", async () => {
      const { scenery, zones, cave } = lodgeAndCave();
      zones.lodge.enter();
      const older = scenery.readyRespawn("cave");
      const cancelOlder = cave.settle;
      scenery.setRespawnArea("lodge");
      const newer = scenery.readyRespawn("cave");
      cancelOlder(new Error("cancelled"));
      await assert.rejects(older, /cancelled/);
      zones.lake.enter();
      cave.settle();
      await newer;
      assert.deepEqual(cave.asked, [true, false, true]);
    });

    it("leaves alone what it didn't bring in", () => {
      const { zones, cave } = lodgeAndCave();
      zones.lodge.enter();
      zones.lake.enter();
      assert.deepEqual(cave.asked, []);
    });

    it("says why a load failed and tries again when asked", async () => {
      const { scenery, zones, cave } = lodgeAndCave();
      zones.lodge.enter();
      const warned = await warningsOf(async () => {
        const waiting = scenery.ready("cave");
        cave.settle(new Error("no floor"));
        await assert.rejects(waiting, /no floor/);
      });
      assert.match(warned.join(), /cave didn't load \(no floor\)/);
      const again = scenery.ready("cave");
      cave.settle();
      await again;
      assert.deepEqual(cave.asked, [true, true]);
    });

    it("cancels a load quietly when the player goes somewhere else, unless the spawn point is moving there", async () => {
      const { scenery, zones, cave } = lodgeAndCave();
      zones.lodge.enter();
      const warned = await warningsOf(async () => {
        const waiting = scenery.ready("cave");
        zones.lake.enter();
        cave.settle(new Error("cancelled"));
        await assert.rejects(waiting, /cancelled/);
      });
      assert.deepEqual(warned, []);
      assert.deepEqual(cave.asked, [true, false]);
      const respawning = scenery.readyRespawn("cave");
      zones.lodge.enter();
      cave.settle();
      await respawning;
      scenery.setRespawnArea("cave");
      zones.lake.enter();
      assert.deepEqual(cave.asked, [true, false, true]);
      scenery.setRespawnArea("lodge");
      assert.deepEqual(cave.asked, [true, false, true, false]);
    });

    it("leaves it as it is once disposed", () => {
      const { scenery, zones, cave } = lodgeAndCave();
      zones.lodge.enter();
      scenery.dispose();
      assert.deepEqual(cave.asked, []);
    });
  });
});
