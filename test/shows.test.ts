import assert from "node:assert/strict";
import { afterEach, beforeEach, it, mock } from "node:test";
import { runShow } from "../src/features/shows.ts";
import { cuesBetween, type Timeline, timelineMoment, timelineStartedAt } from "../src/math/timeline.ts";

const LANTERN_SHOW: Timeline<"dim" | "rise" | "burst" | "glow"> = {
  cues: [
    { name: "rise", at: 2 },
    { name: "dim", at: 0 },
    { name: "burst", at: 5 },
    { name: "glow", at: 5.5 },
  ],
  lastsSeconds: 8,
};

beforeEach(() => mock.timers.enable({ apis: ["setTimeout", "Date"], now: 100_000 }));
afterEach(() => {
  mock.timers.reset();
  mock.restoreAll();
});

it("puts a late joiner in the cue everyone else is in, seconds into it", () => {
  const moment = timelineMoment(LANTERN_SHOW, 100_000, 103_500);
  assert.equal(moment.current?.cue.name, "rise");
  assert.equal(moment.current?.secondsInto, 1.5);
  assert.equal(moment.next?.name, "burst");
  assert.equal(moment.over, false);
  assert.deepEqual(timelineMoment(LANTERN_SHOW, 100_000, 99_000).current, null);
  assert.equal(timelineMoment(LANTERN_SHOW, 100_000, 108_000).over, true);
});

it("lists the cues a late timer slept through, in order", () => {
  assert.deepEqual(
    cuesBetween(LANTERN_SHOW, 2, 6).map((cue) => cue.name),
    ["burst", "glow"],
  );
});

it("counts a start heard live from now, and one read on joining from its stamp", () => {
  const start = { stampedAt: 40_000, leadSeconds: 20 };
  assert.equal(timelineStartedAt(start, true, 100_000), 120_000);
  assert.equal(timelineStartedAt(start, false, 100_000), 60_000);
});

it("plays every cue on time from the shared start, then ends", () => {
  const heard: string[] = [];
  let ended = false;
  runShow(LANTERN_SHOW, {
    startedAt: 101_000,
    onCue: (cue, secondsInto) => heard.push(`${cue.name}@${secondsInto}`),
    onEnd: () => {
      ended = true;
    },
  });
  assert.deepEqual(heard, []);
  mock.timers.tick(1000);
  assert.deepEqual(heard, ["dim@0"]);
  for (const step of [2000, 3000, 500]) mock.timers.tick(step);
  assert.deepEqual(heard, ["dim@0", "rise@0", "burst@0", "glow@0"]);
  assert.equal(ended, false);
  mock.timers.tick(2500);
  assert.equal(ended, true);
});

it("starts a page joining mid-show in its cue and skips the ones before", () => {
  const heard: string[] = [];
  runShow(LANTERN_SHOW, { startedAt: 97_000, onCue: (cue, secondsInto) => heard.push(`${cue.name}@${secondsInto}`) });
  assert.deepEqual(heard, ["rise@1"]);
  mock.timers.tick(2000);
  assert.deepEqual(heard, ["rise@1", "burst@0"]);
});

it("catches up on every cue a stalled page slept through, each with how late it is", () => {
  const heard: string[] = [];
  runShow(LANTERN_SHOW, { startedAt: 100_000, onCue: (cue, secondsInto) => heard.push(`${cue.name}@${secondsInto}`) });
  mock.timers.setTime(106_000);
  mock.timers.tick(0);
  assert.deepEqual(heard, ["dim@0", "rise@4", "burst@1", "glow@0.5"]);
});

it("ends at once for a show already over, and plays nothing after a stop", () => {
  let ended = 0;
  const heard: string[] = [];
  runShow(LANTERN_SHOW, { startedAt: 50_000, onCue: (cue) => heard.push(cue.name), onEnd: () => ended++ });
  assert.deepEqual([heard, ended], [[], 1]);
  const show = runShow(LANTERN_SHOW, { startedAt: 100_000, onCue: (cue) => heard.push(cue.name) });
  show.stop();
  mock.timers.tick(10_000);
  assert.deepEqual(heard, ["dim"]);
});

it("gives a late joiner every cue that shares the moment it lands in", () => {
  const heard: string[] = [];
  const together: Timeline<"lights" | "music" | "fade"> = {
    cues: [
      { name: "lights", at: 3 },
      { name: "music", at: 3 },
      { name: "fade", at: 6 },
    ],
    lastsSeconds: 8,
  };
  runShow(together, { startedAt: 96_000, onCue: (cue, secondsInto) => heard.push(`${cue.name}@${secondsInto}`) });
  assert.deepEqual(heard, ["lights@1", "music@1"]);
});

it("turns down a start that isn't a time, saying what to pass", () => {
  for (const startedAt of [Number.NaN, Number.POSITIVE_INFINITY]) {
    assert.throws(() => runShow(LANTERN_SHOW, { startedAt, onCue: () => {} }), /timelineStartedAt/);
  }
});

it("waits out a start further off than one timer can hold in steps a timer keeps", () => {
  const heard: string[] = [];
  const waits: number[] = [];
  const mockedTimeout = globalThis.setTimeout;
  mock.method(globalThis, "setTimeout", (run: () => void, waitMs: number) => {
    waits.push(waitMs);
    return mockedTimeout(run, waitMs);
  });
  const fortyDays = 40 * 24 * 3600 * 1000;
  runShow(LANTERN_SHOW, { startedAt: 100_000 + fortyDays, onCue: (cue) => heard.push(cue.name) });
  mock.timers.tick(fortyDays);
  assert.deepEqual(heard, ["dim"]);
  assert.ok(Math.max(...waits) <= 2 ** 31 - 1, "setTimeout fires at once for a longer wait");
});
