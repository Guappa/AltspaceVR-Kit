import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { drawn, seededDraw } from "../src/math/index.ts";

const EVENTS = ["fog", "market day", "double points", "meteor shower"];
const CHESTS = [...Array(24).keys()].map((index) => ({ name: `chest ${index}`, area: `area ${index % 4}`, east: index * 3 }));

describe("draws from a set", () => {
  it("come out the same on every page that has the seed, and differ from seed to seed", () => {
    assert.deepEqual(drawn(77, "chests", CHESTS, 6), drawn(77, "chests", CHESTS, 6));
    const firsts = new Set([...Array(40).keys()].map((seed) => drawn(seed, "event", EVENTS, 1)[0]));
    assert.deepEqual([...firsts].sort(), [...EVENTS].sort());
  });

  it("keep their results when another draw is added beside them", () => {
    const alone = drawn(5, "event", EVENTS, 2);
    drawn(5, "chests", CHESTS, 6);
    assert.deepEqual(drawn(5, "event", EVENTS, 2), alone);
    assert.notDeepEqual(drawn(5, "first draw", CHESTS), drawn(5, "second draw", CHESTS));
  });

  it("never pick the same thing twice, and give all there is when asked for more", () => {
    const all = drawn(9, "event", EVENTS, 10);
    assert.equal(all.length, EVENTS.length);
    assert.equal(new Set(all).size, EVENTS.length);
    assert.deepEqual(drawn(9, "event", [], 3), []);
  });

  it("hold to a limit for each area and a distance between picks", () => {
    for (let seed = 0; seed < 50; seed++) {
      const oneEach = drawn(seed, "loot", CHESTS, 4, (chest, taken) => taken.every(({ area }) => area !== chest.area));
      assert.equal(new Set(oneEach.map(({ area }) => area)).size, 4);
      const apart = drawn(seed, "spawns", CHESTS, 5, (chest, taken) =>
        taken.every(({ east }) => Math.abs(east - chest.east) >= 6),
      );
      const easts = apart.map(({ east }) => east).sort((first, second) => first - second);
      assert.ok(easts.slice(1).every((east, index) => east - easts[index]! >= 6));
    }
  });

  it("give whole numbers below the bound", () => {
    const below = seededDraw(3, "dice");
    const rolls = [...Array(300)].map(() => below(6));
    assert.deepEqual([...new Set(rolls)].sort(), [0, 1, 2, 3, 4, 5]);
  });
});
