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
    SetActive(on: boolean): Promise<void> {
      if (root.failure) return Promise.reject({ code: root.failure });
      root.isOn = on;
      root.switches += 1;
      return Promise.resolve();
    },
  };
  return root;
}
const asObject = (root: ReturnType<typeof fakeRoot>): BS.GameObject => root as unknown as BS.GameObject;

function lodgeAndLake() {
  const frames: (() => void)[] = [];
  const scene = {
    objects: {},
    WaitForEndOfFrame: (): Promise<void> => new Promise((drawn) => frames.push(drawn)),
  };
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
    draw: async (): Promise<void> => {
      await nextTurn();
      for (const drawn of frames.splice(0)) drawn();
      await nextTurn();
    },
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

  it("is ready only once the area is on and has run a frame, and keeps the area underfoot on if the player never arrives", async () => {
    const { scene, zones, areas, on, draw } = lodgeAndLake();
    const scenery = wireAreaScenery(scene, areas);
    zones.lodge.enter();
    await draw();
    let isReady = false;
    const waiting = scenery.ready("lake").then(() => {
      isReady = true;
    });
    assert.deepEqual(on(), { lodge: true, lake: true });
    await nextTurn();
    assert.equal(isReady, false);
    await draw();
    await waiting;
    assert.equal(isReady, true);
    assert.deepEqual(on(), { lodge: true, lake: true });
    await scenery.ready("path");
  });

  it("says so when an area won't switch, fails a move that waits for it, and tries again", async () => {
    const { scene, zones, roots, areas, on, draw } = lodgeAndLake();
    const scenery = wireAreaScenery(scene, areas);
    zones.lodge.enter();
    roots.lake.failure = "NOT_FOUND";
    const warned = await warningsOf(async () => {
      await assert.rejects(scenery.ready("lake"));
    });
    assert.equal(warned.length, 1);
    assert.match(warned[0]!, /lake didn't switch on.*NOT_FOUND/);
    roots.lake.failure = null;
    const waiting = scenery.ready("lake");
    await draw();
    await waiting;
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
    zones.lake.enter();
    assert.deepEqual(on(), { lodge: true, lake: true });
  });

  it("refuses a zone inside scenery that gets switched off", () => {
    const { scene, zones, roots, areas } = lodgeAndLake();
    Object.assign(zones.lake.zone, { parent: "7" });
    assert.throws(
      () => wireAreaScenery({ ...scene, objects: { 7: asObject(roots.lodge) } }, areas),
      /lake's zone sits inside scenery/,
    );
  });
});
