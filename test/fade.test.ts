import assert from "node:assert/strict";
import { it } from "node:test";
import { cycleBlend, cyclePhase, heldFade, normalise, retargetFade, stepFade, vec } from "../src/math/index.ts";

const pace = { tick: 0.25, maxStep: 0.5 };

it("eases to its target over the duration and holds there", () => {
  const fade = heldFade(0, 2);
  retargetFade(fade, 2);
  const values = Array.from({ length: 10 }, () => stepFade(fade, 1, 0.25, pace));
  assert.ok(values.every((value, at) => at === 0 || value >= values[at - 1]!));
  assert.equal(values.at(-1), 1);
});

it("turns round from where it got to when the target changes", () => {
  const fade = heldFade(0, 2);
  retargetFade(fade, 2);
  for (let step = 0; step < 4; step++) stepFade(fade, 1, 0.25, pace);
  const turned = fade.value;
  retargetFade(fade, 2);
  assert.ok(stepFade(fade, 0, 0.25, pace) < turned);
  assert.ok(fade.value > 0);
});

it("takes at most one tick after a pause and never moves faster than its cap", () => {
  const fade = heldFade(0, 0.1);
  retargetFade(fade, 0.1);
  assert.equal(stepFade(fade, 1, 30, pace), 0.5);
});

it("puts every page sharing an epoch at the same point of a cycle, before the epoch too", () => {
  assert.equal(cyclePhase(1500, 1000, 1000), 0.5);
  assert.equal(cyclePhase(500, 1000, 1000), 0.5);
  assert.equal(cyclePhase(1000, 1000, 1000, 0.25), 0.25);
});

it("blends round a loop of stops, reaching each one and closing back to the first", () => {
  const stops = [
    [1, 0, 0],
    [0, 1, 0],
  ];
  const near = (actual: number[], expected: number[]): void =>
    assert.ok(
      actual.every((value, at) => Math.abs(value - expected[at]!) < 1e-9),
      `${actual} is not ${expected}`,
    );
  near(cycleBlend(stops, 0), [1, 0, 0]);
  near(cycleBlend(stops, 0.5), [0, 1, 0]);
  near(cycleBlend(stops, 0.25), [0.5, 0.5, 0]);
  near(cycleBlend(stops, 1), [1, 0, 0]);
});

it("stays finite on a zero tick, a zero period, no stops and a zero vector", () => {
  const fade = heldFade(0, 1);
  retargetFade(fade, 1);
  assert.equal(stepFade(fade, 1, 0.5, { tick: 0, maxStep: 0.5 }), 0);
  assert.equal(cyclePhase(5000, 0, 0, 0.25), 0.25);
  assert.deepEqual(cycleBlend([], 0.5), []);
  assert.deepEqual(normalise(vec(0, 0, 0)), vec(0, 0, 0));
});
