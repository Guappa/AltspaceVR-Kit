import assert from "node:assert/strict";
import { afterEach, it, mock } from "node:test";
import { COMFORT_DEFAULTS, COMFORT_STORAGE_KEY, type ComfortChoices, comfortSettings } from "../src/features/comfortSettings.ts";
import type { DeviceStorage } from "../src/sdk/deviceStorage.ts";

function memoryStorage(saved: unknown = null): DeviceStorage & { kept: Map<string, unknown> } {
  const kept = new Map<string, unknown>([[COMFORT_STORAGE_KEY, saved]]);
  return {
    kept,
    read: (key) => kept.get(key) ?? null,
    write: (key, value) => kept.set(key, value),
    remove: (key) => kept.delete(key),
  };
}

// a save as the kit writes it: each field with the default it was chosen against
function savedAgainst(chosen: Record<string, unknown>, defaults: ComfortChoices = COMFORT_DEFAULTS, version = 1): unknown {
  const fields = Object.entries(chosen).map(([field, value]) => [
    field,
    { value, against: defaults[field as keyof ComfortChoices] },
  ]);
  return { version, chosen: Object.fromEntries(fields) };
}

it("starts from the defaults on a device that has kept nothing", () => {
  assert.deepEqual(comfortSettings({ storage: memoryStorage() }).current(), COMFORT_DEFAULTS);
});

it("keeps a player's choices on their device and tells whoever watches", () => {
  const storage = memoryStorage();
  const settings = comfortSettings({ storage });
  const told: ComfortChoices[] = [];
  const stop = settings.watch((choices) => told.push(choices));
  settings.change({ turning: "snap", reducedFlashing: true });
  stop();
  settings.change({ reducedMotion: true });
  assert.equal(told.length, 2);
  assert.deepEqual(told[1], { ...COMFORT_DEFAULTS, turning: "snap", reducedFlashing: true });
  assert.deepEqual(comfortSettings({ storage }).current(), {
    ...COMFORT_DEFAULTS,
    turning: "snap",
    reducedFlashing: true,
    reducedMotion: true,
  });
});

it("keeps only the saved fields that still read right", () => {
  const saved = savedAgainst({ turning: "teleport", snapDegrees: 45, reducedFlashing: "yes", reducedMotion: true });
  assert.deepEqual(comfortSettings({ storage: memoryStorage(saved) }).current(), {
    ...COMFORT_DEFAULTS,
    snapDegrees: 45,
    reducedMotion: true,
  });
});

afterEach(() => mock.restoreAll());

it("hands out choices nobody can change behind the settings' back", () => {
  const settings = comfortSettings({ storage: memoryStorage() });
  assert.throws(() => {
    (settings.current() as { turning: string }).turning = "snap";
  }, TypeError);
  assert.equal(settings.current().turning, "smooth");
});

it("holds a snap turn between a degree and half a turn", () => {
  const settings = comfortSettings({ storage: memoryStorage(savedAgainst({ snapDegrees: 720 })) });
  assert.equal(settings.current().snapDegrees, 180);
  settings.change({ snapDegrees: 0.2 });
  assert.equal(settings.current().snapDegrees, 1);
});

it("tells every watcher of a change even when one of them throws, and says so in the log", () => {
  const warned: string[] = [];
  mock.method(console, "warn", (line: string) => warned.push(line));
  const settings = comfortSettings({ storage: memoryStorage() });
  const told: boolean[] = [];
  settings.watch((choices) => {
    if (choices.reducedMotion) throw new Error("camera rig gone");
  });
  settings.watch((choices) => told.push(choices.reducedMotion));
  settings.change({ reducedMotion: true });
  assert.deepEqual(told, [false, true]);
  assert.match(warned[0]!, /Comfort settings: .*camera rig gone/);
});

it("gives a player who never chose a field the world's new default, and keeps what they did choose", () => {
  const storage = memoryStorage(savedAgainst({ turning: "snap" }));
  const calmer = { ...COMFORT_DEFAULTS, reducedFlashing: true };
  assert.deepEqual(comfortSettings({ defaults: calmer, storage }).current(), { ...calmer, turning: "snap" });
});

it("drops a choice made against a default the world has since changed", () => {
  const storage = memoryStorage(savedAgainst({ reducedFlashing: false, snapDegrees: 45 }));
  const calmer = { ...COMFORT_DEFAULTS, reducedFlashing: true };
  assert.deepEqual(comfortSettings({ defaults: calmer, storage }).current(), { ...calmer, snapDegrees: 45 });
});

it("drops a choice of a field the world reset at a newer version, and saves the next one under it", () => {
  const storage = memoryStorage(savedAgainst({ reducedMotion: true, turning: "snap" }));
  const settings = comfortSettings({ resetAt: { reducedMotion: 2 }, storage });
  assert.deepEqual(settings.current(), { ...COMFORT_DEFAULTS, turning: "snap" });
  settings.change({ reducedMotion: true });
  assert.deepEqual(
    storage.kept.get(COMFORT_STORAGE_KEY),
    savedAgainst({ turning: "snap", reducedMotion: true }, COMFORT_DEFAULTS, 2),
  );
});

it("keeps what a save from before settings versions chose away from today's defaults, against them", () => {
  const storage = memoryStorage({ ...COMFORT_DEFAULTS, turning: "snap", reducedFlashing: "yes" });
  assert.deepEqual(comfortSettings({ storage }).current(), { ...COMFORT_DEFAULTS, turning: "snap" });
  assert.deepEqual(storage.kept.get(COMFORT_STORAGE_KEY), savedAgainst({ turning: "snap" }));
});
