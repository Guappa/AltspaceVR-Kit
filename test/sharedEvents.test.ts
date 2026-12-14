import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, it, mock } from "node:test";
import { deviceClockReport, deviceClockTiming } from "../checks/style-rules.ts";
import { runSharedEvent } from "../src/features/sharedEvents.ts";
import {
  clockShift,
  newSharedEvent,
  onMyClock,
  readSharedEventRecord,
  runStartAt,
  sharedEventPlan,
  stampEachSend,
} from "../src/math/sharedEvents.ts";
import type { Timeline } from "../src/math/timeline.ts";
import { hostLine } from "../src/net/builds.ts";
import { timesSharedEvent } from "../src/net/sharedEvents.ts";
import { createStore, type StateScene } from "../src/sdk/index.ts";

const DOOR_OPENING: Timeline<"unlock" | "swing" | "rest"> = {
  cues: [
    { name: "unlock", at: 0 },
    { name: "swing", at: 2 },
    { name: "rest", at: 6 },
  ],
  lastsSeconds: 10,
};

// each page's device clock, as an offset from a true time no page can read
const pageClock = (skewMs: number) => (trueMs: number) => trueMs + skewMs;

describe("send-stamped times", () => {
  const ahead = pageClock(7_000);
  const behind = pageClock(-3_000);

  it("puts a live start on every page's own clock at the same true moment, whatever each clock's skew", () => {
    const sentTrue = 1_000_000;
    const record = newSharedEvent("ahead", ahead(sentTrue), 5);
    const heardTrue = sentTrue + 40;
    const onBehind = onMyClock(record, "live", "behind", behind(heardTrue));
    const trueStartSeenByAhead = record.startsAt - 7_000;
    const trueStartSeenByBehind = onBehind.startsAt + 3_000;
    assert.ok(Math.abs(trueStartSeenByAhead - trueStartSeenByBehind) <= 40);
    assert.equal(onBehind.sentBy, "behind");
    assert.equal(onBehind.decidedBy, "ahead");
  });

  it("reads its own echo and the joining snapshot as they stand", () => {
    const record = newSharedEvent("ahead", 50_000, 2);
    assert.equal(clockShift(record, "live", "ahead", 99_000), 0);
    assert.equal(clockShift(record, "snapshot", "behind", 99_000), 0);
    assert.equal(clockShift(record, "live", "behind", 99_000), 49_000);
  });

  it("passes a kept record on as fresh: a page reading the restamped copy live lands on the same moment", () => {
    const kept = onMyClock(newSharedEvent("ahead", 10_000, 30), "live", "host", 2_000);
    const restamped = onMyClock(kept, "live", "host", 2_500);
    assert.equal(restamped.startsAt, kept.startsAt);
    assert.equal(restamped.sentAt, 2_500);
    const joiner = onMyClock(restamped, "live", "joiner", 900_000);
    assert.equal(joiner.startsAt - 900_000, restamped.startsAt - 2_500);
  });

  it("restamps a retried write at each try, so a page on the same clock reads the wait as no skew", async (context) => {
    context.mock.timers.enable({ apis: ["setTimeout", "Date"], now: 100_000 });
    context.mock.method(console, "warn", () => {});
    let tries = 0;
    let landed: unknown;
    const scene: StateScene = {
      On() {},
      SpaceStateGet: async () => undefined,
      async SpaceStateSet(_path, value) {
        tries += 1;
        if (tries <= 3) throw { code: "rate_limited" };
        landed = value;
      },
    };
    const store = createStore(scene);
    store.shared = true;
    const record = newSharedEvent("sender", Date.now(), 5);
    const written = store.write("door.opening", stampEachSend(record), "Door");
    for (const delay of [0, 500, 1000, 2000]) {
      context.mock.timers.tick(delay);
      await new Promise<void>((resolve) => setImmediate(resolve));
    }
    await written;
    assert.equal(Date.now() - 100_000, 3_500);
    const heard = readSharedEventRecord(landed);
    assert.ok(heard);
    assert.equal(onMyClock(heard, "live", "receiver", Date.now()).startsAt, record.startsAt);
  });

  it("reads only a whole record", () => {
    const record = newSharedEvent("ahead", 1, 0);
    assert.deepEqual(readSharedEventRecord(JSON.parse(JSON.stringify(record))), record);
    assert.equal(readSharedEventRecord({ ...record, startsAt: "soon" }), null);
    assert.equal(readSharedEventRecord({ ...record, decidedBy: "" }), null);
    assert.equal(readSharedEventRecord(null), null);
  });
});

describe("late joiners", () => {
  const at = 100_000;
  const oneOff = { startsAt: at };

  it("plays a start still to come, and one heard a moment late, in step under every choice", () => {
    for (const lateJoin of ["catch-up", "wait-for-next", "from-start"] as const) {
      assert.deepEqual(sharedEventPlan(10, oneOff, at - 3_000, lateJoin), { startedAt: at, fromTop: false });
      assert.deepEqual(sharedEventPlan(10, oneOff, at + 1_000, lateJoin), { startedAt: at, fromTop: false });
    }
  });

  it("catches up mid-event, plays it from the top on its own, or sits a one-off out", () => {
    assert.deepEqual(sharedEventPlan(10, oneOff, at + 4_000, "catch-up"), { startedAt: at, fromTop: false });
    assert.deepEqual(sharedEventPlan(10, oneOff, at + 4_000, "from-start"), { startedAt: at + 4_000, fromTop: true });
    assert.equal(sharedEventPlan(10, oneOff, at + 4_000, "wait-for-next"), null);
  });

  it("skips past a finished one-off under every choice", () => {
    for (const lateJoin of ["catch-up", "wait-for-next", "from-start"] as const)
      assert.equal(sharedEventPlan(10, oneOff, at + 10_000, lateJoin), null);
  });
});

describe("repeating events", () => {
  const every = { everySeconds: 60, epoch: 5_000 };

  it("finds the run under way from the clock alone", () => {
    assert.equal(runStartAt(every, 5_000), 5_000);
    assert.equal(runStartAt(every, 64_999), 5_000);
    assert.equal(runStartAt(every, 125_000), 125_000);
    assert.equal(runStartAt(every, 4_000), -55_000);
  });

  it("waits for the next run when this one is over or the world sits late joiners out", () => {
    assert.deepEqual(sharedEventPlan(10, every, 65_000 + 30_000, "catch-up"), { startedAt: 125_000, fromTop: false });
    assert.deepEqual(sharedEventPlan(10, every, 65_000 + 4_000, "wait-for-next"), { startedAt: 125_000, fromTop: false });
    assert.deepEqual(sharedEventPlan(10, every, 65_000 + 4_000, "catch-up"), { startedAt: 65_000, fromTop: false });
  });

  it("turns down a period runs can't fit in", () => {
    assert.throws(() => sharedEventPlan(10, { everySeconds: 0, epoch: 0 }, 0, "catch-up"), RangeError);
    assert.throws(() => sharedEventPlan(90, every, 0, "catch-up"), RangeError);
  });
});

describe("runSharedEvent", () => {
  beforeEach(() => mock.timers.enable({ apis: ["setTimeout", "Date"], now: 0 }));
  afterEach(() => mock.timers.reset());

  it("plays run after run of a repeating event, a late joiner catching up mid-run", () => {
    const heard: string[] = [];
    mock.timers.setTime(23_000);
    const event = runSharedEvent(DOOR_OPENING, {
      schedule: { everySeconds: 20, epoch: 0 },
      lateJoin: "catch-up",
      onCue: (cue, secondsInto) => heard.push(`${cue.name}@${secondsInto}`),
    });
    assert.deepEqual(heard, ["swing@1"]);
    mock.timers.tick(3_000);
    assert.deepEqual(heard, ["swing@1", "rest@0"]);
    mock.timers.tick(14_000);
    assert.deepEqual(heard, ["swing@1", "rest@0", "unlock@0"]);
    event.stop();
    mock.timers.tick(60_000);
    assert.equal(heard.length, 3);
  });

  it("plays every run of a repeat whose period is a fraction of a millisecond off the grid", () => {
    const beatSeconds = 60 / 130;
    const epoch = 1_700_000_000_000;
    const beats: number[] = [];
    mock.timers.setTime(epoch + 1_000);
    const event = runSharedEvent(
      { cues: [{ name: "beat", at: 0 }], lastsSeconds: beatSeconds },
      { schedule: { everySeconds: beatSeconds, epoch }, lateJoin: "catch-up", onCue: () => beats.push(Date.now() - epoch) },
    );
    for (let tick = 0; tick < 20; tick += 1) mock.timers.tick(100);
    event.stop();
    assert.ok(beats.length >= 5, `beats at ${beats.join(", ")}`);
    for (const [index, at] of beats.slice(1).entries())
      assert.ok(at - beats[index]! < beatSeconds * 1000 + 101, `gap before ${at}`);
  });

  it("stays stopped when a cue of a new run stops it", () => {
    const heard: string[] = [];
    mock.timers.setTime(9_000);
    const event = runSharedEvent(DOOR_OPENING, {
      schedule: { everySeconds: 10, epoch: 0 },
      lateJoin: "catch-up",
      onCue: (cue) => {
        heard.push(cue.name);
        if (heard.length === 2) event.stop();
      },
    });
    for (let second = 0; second < 30; second += 1) mock.timers.tick(1_000);
    assert.deepEqual(heard, ["rest", "unlock"]);
  });

  it("after playing a run from the top, waits for the next run rather than replaying the tail of one under way", () => {
    const heard: string[] = [];
    let ends = 0;
    mock.timers.setTime(9_000);
    runSharedEvent(DOOR_OPENING, {
      schedule: { everySeconds: 10, epoch: 0 },
      lateJoin: "from-start",
      onCue: (cue) => heard.push(`${cue.name}@${Date.now()}`),
      onEnd: () => {
        ends += 1;
      },
    });
    for (let second = 0; second < 11; second += 1) mock.timers.tick(1_000);
    assert.deepEqual(heard, ["unlock@9000", "swing@11000", "rest@15000", "unlock@20000"]);
    assert.equal(ends, 1);
  });

  it("plays none of a new run's first cues after the first of them stops the event", () => {
    const heard: string[] = [];
    let ends = 0;
    const together: Timeline<"lights" | "sound"> = {
      cues: [
        { name: "lights", at: 0 },
        { name: "sound", at: 0 },
      ],
      lastsSeconds: 10,
    };
    const event = runSharedEvent(together, {
      schedule: { everySeconds: 10, epoch: 0 },
      lateJoin: "catch-up",
      onCue: (cue) => {
        heard.push(cue.name);
        if (heard.length === 3) event.stop();
      },
      onEnd: () => {
        ends += 1;
      },
    });
    for (let second = 0; second < 30; second += 1) mock.timers.tick(1_000);
    assert.deepEqual(heard, ["lights", "sound", "lights"]);
    assert.equal(ends, 1);
  });

  it("plays from the top for a page that chose it, and nothing for one that sits a one-off out", () => {
    const heard: string[] = [];
    mock.timers.setTime(4_000);
    runSharedEvent(DOOR_OPENING, { schedule: { startsAt: 0 }, lateJoin: "from-start", onCue: (cue) => heard.push(cue.name) });
    runSharedEvent(DOOR_OPENING, {
      schedule: { startsAt: 0 },
      lateJoin: "wait-for-next",
      onCue: (cue) => heard.push(`x${cue.name}`),
    });
    mock.timers.tick(10_000);
    assert.deepEqual(heard, ["unlock", "swing", "rest"]);
  });
});

describe("who times the event", () => {
  const roomOf = (host: string | null, me: string, watchOnly = false) => ({
    host,
    watchOnly,
    me: () => me,
  });
  const linedUp = (present: string[], watching: string[] = []) => {
    const builds = new Map(
      present.map((uid) => [uid, { id: "b", builtAt: 1, compatibility: 1, version: "1", watchOnly: watching.includes(uid) }]),
    );
    return { hostLine: () => hostLine(builds, new Set(present)) };
  };

  it("stays with the page that timed it while it is here, even as a newcomer first in line arrives", () => {
    const record = { decidedBy: "m-player" };
    const all = linedUp(["z-host", "m-player", "a-newcomer"]);
    assert.equal(timesSharedEvent(roomOf("z-host", "m-player"), linedUp(["z-host", "m-player"]), record), true);
    assert.equal(timesSharedEvent(roomOf("z-host", "a-newcomer"), all, record), false);
    assert.equal(timesSharedEvent(roomOf("z-host", "z-host"), all, record), false);
  });

  it("falls to the host when the page that timed it is left watch-only", () => {
    const watching = linedUp(["z-host", "m-player"], ["m-player"]);
    assert.equal(timesSharedEvent(roomOf("z-host", "z-host"), watching, { decidedBy: "m-player" }), true);
  });

  it("falls to the host when the page that timed it leaves, or when nothing is timed yet", () => {
    const alone = linedUp(["z-host"]);
    assert.equal(timesSharedEvent(roomOf("z-host", "z-host"), alone, { decidedBy: "m-player" }), true);
    assert.equal(timesSharedEvent(roomOf("z-host", "z-host"), alone, null), true);
    assert.equal(timesSharedEvent(roomOf("z-host", "z-host", true), alone, null), false);
  });
});

describe("device clock report", () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "clock-report-"));
  const write = (name: string, text: string): string => {
    const file = path.join(folder, name);
    fs.writeFileSync(file, text);
    return file;
  };

  it("names a device time shared or scheduled for every page", () => {
    const file = write(
      "page.ts",
      [
        'void scene.SpaceStateSet("door", { startsAt: Date.now() + 5000 });',
        "const opened = Date.now();",
        'void store.write("door.opened", opened);',
        "const phase = cyclePhase(performance.now(), 0, 60_000);",
        "const record = newSharedEvent(me, Date.now(), 5);",
        "const waited = Date.now() - lastClick;",
        "// shared-clock-exception: the light's own fade, never shared",
        "const fade = { startsAt: Date.now() };",
        'const note = "Date.now() startsAt";',
        'void store.share("door.rung", Date.now(), "Door");',
      ].join("\n"),
    );
    assert.deepEqual(
      deviceClockTiming(folder, [file]).map((line) => line.replace(/\\/g, "/")),
      ["page.ts:1", "page.ts:3", "page.ts:4", "page.ts:10"],
    );
    assert.match(deviceClockReport(folder, [file]), /runSharedEvent[\s\S]*Sync Loop[\s\S]*page\.ts:10$/);
  });

  it("reports nothing for a file with no shared timing", () => {
    assert.equal(deviceClockReport(folder, [write("quiet.ts", "const tookMs = performance.now() - began;\n")]), "");
  });
});
