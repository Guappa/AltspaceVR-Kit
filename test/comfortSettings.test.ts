import assert from "node:assert/strict";
import { it } from "node:test";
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
