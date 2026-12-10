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

it("starts from the defaults on a device that has kept nothing", () => {
  assert.deepEqual(comfortSettings(COMFORT_DEFAULTS, memoryStorage()).current(), COMFORT_DEFAULTS);
});

it("keeps a player's choices on their device and tells whoever watches", () => {
  const storage = memoryStorage();
  const settings = comfortSettings(COMFORT_DEFAULTS, storage);
  const told: ComfortChoices[] = [];
  const stop = settings.watch((choices) => told.push(choices));
  settings.change({ turning: "snap", reducedFlashing: true });
  stop();
  settings.change({ reducedMotion: true });
  assert.equal(told.length, 2);
  assert.deepEqual(told[1], { ...COMFORT_DEFAULTS, turning: "snap", reducedFlashing: true });
  assert.deepEqual(comfortSettings(COMFORT_DEFAULTS, storage).current(), {
    ...COMFORT_DEFAULTS,
    turning: "snap",
    reducedFlashing: true,
    reducedMotion: true,
  });
});

it("keeps only the saved fields that still read right", () => {
  const saved = { turning: "teleport", snapDegrees: 45, reducedFlashing: "yes", reducedMotion: true };
  assert.deepEqual(comfortSettings(COMFORT_DEFAULTS, memoryStorage(saved)).current(), {
    ...COMFORT_DEFAULTS,
    snapDegrees: 45,
    reducedMotion: true,
  });
});

afterEach(() => mock.restoreAll());

it("hands out choices nobody can change behind the settings' back", () => {
  const settings = comfortSettings(COMFORT_DEFAULTS, memoryStorage());
  assert.throws(() => {
    (settings.current() as { turning: string }).turning = "snap";
  }, TypeError);
  assert.equal(settings.current().turning, "smooth");
});

it("holds a snap turn between a degree and half a turn", () => {
  const settings = comfortSettings(COMFORT_DEFAULTS, memoryStorage({ snapDegrees: 720 }));
  assert.equal(settings.current().snapDegrees, 180);
  settings.change({ snapDegrees: 0.2 });
  assert.equal(settings.current().snapDegrees, 1);
});

it("tells every watcher of a change even when one of them throws, and says so in the log", () => {
  const warned: string[] = [];
  mock.method(console, "warn", (line: string) => warned.push(line));
  const settings = comfortSettings(COMFORT_DEFAULTS, memoryStorage());
  const told: boolean[] = [];
  settings.watch((choices) => {
    if (choices.reducedMotion) throw new Error("camera rig gone");
  });
  settings.watch((choices) => told.push(choices.reducedMotion));
  settings.change({ reducedMotion: true });
  assert.deepEqual(told, [false, true]);
  assert.match(warned[0]!, /Comfort settings: .*camera rig gone/);
});
