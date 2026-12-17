import assert from "node:assert/strict";
import { it } from "node:test";
import { cueScheduler } from "../src/features/audioCues.ts";
import { nearestOnPath, pointsAlongPath, shuffleBag, vec } from "../src/math/index.ts";

it("draws every distinct choice once and avoids a repeat across bag boundaries", () => {
  const bag = shuffleBag([1, 2, 2, 3], () => 0);
  const first = Array.from({ length: 3 }, () => bag.next());
  const second = Array.from({ length: 3 }, () => bag.next());
  assert.equal(new Set(first).size, 3);
  assert.equal(new Set(second).size, 3);
  assert.notEqual(first.at(-1), second[0]);
  bag.reset();
  assert.equal(bag.next(), first[0]);
  assert.equal(shuffleBag([]).next(), undefined);
  const singleton = shuffleBag(["one"]);
  assert.equal(singleton.next(), singleton.next());
});

it("projects onto paths including vertical and degenerate segments", () => {
  assert.equal(nearestOnPath(vec(0, 0, 0), []), null);
  assert.deepEqual(nearestOnPath(vec(3, 5, 0), [vec(0, 0, 0), vec(0, 0, 0), vec(0, 10, 0)]), vec(0, 5, 0));
  assert.deepEqual(nearestOnPath(vec(5, 0, 3), [vec(0, 0, 0), vec(4, 0, 0)]), vec(4, 0, 0));
});

it("spaces emitters by path distance over corners and closes an area without a duplicate seam", () => {
  const path = [vec(0, 0, 0), vec(3, 0, 0), vec(3, 0, 4)];
  assert.deepEqual(pointsAlongPath(path, 2), [vec(0, 0, 0), vec(2, 0, 0), vec(3, 0, 1), vec(3, 0, 3), vec(3, 0, 4)]);
  const square = [vec(0, 0, 0), vec(2, 0, 0), vec(2, 0, 2), vec(0, 0, 2)];
  assert.deepEqual(pointsAlongPath(square, 2, true), square);
  assert.deepEqual(pointsAlongPath([vec(1, 0, 1), vec(1, 0, 1)], 2), [vec(1, 0, 1)]);
  assert.throws(() => pointsAlongPath(path, 0), /spacing/);
});

it("paces one-shot decisions by duration, gap and cooldown without skipping a bag choice", () => {
  const scheduler = cueScheduler([{ id: "first", seconds: 2, cooldownSeconds: 8 }], 3);
  assert.equal(scheduler.next(0)?.id, "first");
  assert.equal(scheduler.next(1), null);
  assert.equal(scheduler.readyAt(), 5);
  assert.equal(scheduler.next(5), null);
  assert.equal(scheduler.readyAt(), 10);
  assert.equal(scheduler.next(10)?.id, "first");
  scheduler.finish(11);
  assert.equal(scheduler.next(18), null);
  assert.equal(scheduler.next(19)?.id, "first");
  scheduler.reset();
  assert.equal(scheduler.next(0)?.id, "first");
  assert.equal(cueScheduler([], 0).next(0), null);
  assert.throws(() => cueScheduler([{ id: "bad", seconds: -1, cooldownSeconds: 0 }], 0), /durations/);
});
