import assert from "node:assert/strict";
import { it } from "node:test";
import { type DeviceStorage, savedChoices } from "../src/sdk/index.ts";

const KEY = "game.settings";
const DEFAULTS = { volume: 0.5, glow: "amber", music: true };

function memoryStorage(): DeviceStorage & { kept: Map<string, unknown> } {
  const kept = new Map<string, unknown>();
  return {
    kept,
    read: (key) => structuredClone(kept.get(key) ?? null),
    write: (key, value) => kept.set(key, structuredClone(value)),
    remove: (key) => kept.delete(key),
  };
}

it("brings back what a player chose, and nothing they left alone", () => {
  const storage = memoryStorage();
  savedChoices({ storage, key: KEY, defaults: DEFAULTS }).choose({ volume: 0.2 });
  assert.deepEqual(savedChoices({ storage, key: KEY, defaults: DEFAULTS }).chosen(), { volume: 0.2 });
});

it("lets a default the world changed reach a player whose choice was made against the old one", () => {
  const storage = memoryStorage();
  savedChoices({ storage, key: KEY, defaults: DEFAULTS }).choose({ volume: 0.2, glow: "amber" });
  const later = savedChoices({ storage, key: KEY, defaults: { ...DEFAULTS, glow: "teal" } });
  assert.deepEqual(later.chosen(), { volume: 0.2 });
  later.choose({ music: false });
  assert.deepEqual(savedChoices({ storage, key: KEY, defaults: { ...DEFAULTS, glow: "teal" } }).chosen(), {
    volume: 0.2,
    music: false,
  });
});

it("drops a field the world reset at a newer settings version and keeps the player's other choices", () => {
  const storage = memoryStorage();
  savedChoices({ storage, key: KEY, defaults: DEFAULTS }).choose({ volume: 0.2, glow: "rose" });
  const reset = savedChoices({ storage, key: KEY, defaults: DEFAULTS, resetAt: { glow: 2 } });
  assert.deepEqual(reset.chosen(), { volume: 0.2 });
  reset.choose({ glow: "violet" });
  assert.deepEqual(savedChoices({ storage, key: KEY, defaults: DEFAULTS, resetAt: { glow: 2 } }).chosen(), {
    volume: 0.2,
    glow: "violet",
  });
});

it("reads a save from before settings versions as the choices away from today's defaults, made against them", () => {
  const storage = memoryStorage();
  const unversioned = (saved: unknown): Record<string, unknown> => saved as Record<string, unknown>;
  storage.kept.set(KEY, { volume: 0.2, glow: "amber", music: true, fog: 3 });
  assert.deepEqual(savedChoices({ storage, key: KEY, defaults: DEFAULTS, unversioned }).chosen(), { volume: 0.2 });
  assert.deepEqual(savedChoices({ storage, key: KEY, defaults: { ...DEFAULTS, glow: "teal" } }).chosen(), { volume: 0.2 });
  storage.kept.set(KEY, { volume: 0.2, glow: "rose" });
  assert.deepEqual(savedChoices({ storage, key: KEY, defaults: DEFAULTS, unversioned, resetAt: { glow: 2 } }).chosen(), {
    volume: 0.2,
  });
  storage.kept.set(KEY, 0.3);
  const bareValue = (saved: unknown): Record<string, unknown> => (typeof saved === "number" ? { volume: saved } : {});
  assert.deepEqual(savedChoices({ storage, key: KEY, defaults: DEFAULTS, unversioned: bareValue }).chosen(), { volume: 0.3 });
});

it("keeps a choice of a field the world gives no default, until the field gets one", () => {
  const storage = memoryStorage();
  const defaults: typeof DEFAULTS & { amount?: string } = DEFAULTS;
  savedChoices({ storage, key: KEY, defaults }).choose({ amount: "max" });
  storage.kept.set(KEY, JSON.parse(JSON.stringify(storage.kept.get(KEY))));
  assert.deepEqual(savedChoices({ storage, key: KEY, defaults }).chosen(), { amount: "max" });
  assert.deepEqual(savedChoices({ storage, key: KEY, defaults: { ...DEFAULTS, amount: "one" } }).chosen(), {});
});

it("refuses a reset version that is not a whole count, saying what resetAt takes", () => {
  const storage = memoryStorage();
  for (const version of [1.5, -1, Number.NaN]) {
    assert.throws(
      () => savedChoices({ storage, key: KEY, defaults: DEFAULTS, resetAt: { glow: version } }),
      /resetAt\.glow is .*, not a whole count\. .*one above the highest version/,
    );
  }
});

it("keeps nothing from an unversioned save it has no reader for, another world's fields or a broken entry", () => {
  const storage = memoryStorage();
  storage.kept.set(KEY, { volume: 0.2, glow: "rose" });
  assert.deepEqual(savedChoices({ storage, key: KEY, defaults: DEFAULTS }).chosen(), {});
  storage.kept.set(KEY, { version: 1, chosen: { fog: { value: 1, against: 0 }, volume: "loud", glow: { against: "amber" } } });
  assert.deepEqual(savedChoices({ storage, key: KEY, defaults: DEFAULTS }).chosen(), {});
});
