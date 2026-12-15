import assert from "node:assert/strict";
import { afterEach, it, mock } from "node:test";
import { createStore, keyPart, STATE_KEY_LIMITS, type StateScene, stateKeyProblem, stateWriteProblem } from "../src/sdk/index.ts";

// a player id as the app hands it, and the same id spelled out character by character as a world once built its key
const APP_UID = "4f1d2b7c9e0a35d86b4c1f2e7a903d5b";
const SPELLED_OUT = Array.from(APP_UID, (character) => character.codePointAt(0)!.toString(16)).join("_");

afterEach(() => mock.restoreAll());

it("accepts a key whose every part fits and names what breaks the limits", () => {
  assert.equal(stateKeyProblem(`game.requests.${APP_UID}`), null);
  assert.equal(stateKeyProblem(`game.${"a".repeat(STATE_KEY_LIMITS.partCharacters)}`), null);
  assert.match(stateKeyProblem(`game.requests.${SPELLED_OUT}`)!, /95 characters, over the 64/);
  assert.match(stateKeyProblem("game..slots")!, /empty/);
  assert.match(stateKeyProblem("game.slots.")!, /empty/);
  for (const part of ["__proto__", "prototype", "constructor"]) {
    assert.match(stateKeyProblem(`game.${part}.a1`)!, /prototype/);
    assert.notEqual(keyPart(part), part);
  }
  assert.match(
    stateKeyProblem(
      Array(STATE_KEY_LIMITS.parts + 1)
        .fill("a")
        .join("."),
    )!,
    /65 dotted parts/,
  );
});

it("holds a part with characters the app encodes to its encoded byte limit", () => {
  assert.equal(stateKeyProblem(`game.${"ö".repeat(23)}`), null);
  assert.match(stateKeyProblem(`game.${"ö".repeat(24)}`)!, /48 UTF-8 bytes, over the 47/);
  assert.match(stateKeyProblem(`game.${"a b".repeat(16)}`)!, /UTF-8 bytes/);
});

it("checks every member name of an object, as each becomes a part of the key it lands under", () => {
  assert.equal(stateWriteProblem("game.slots", { a1: { tier: 2 } }), null);
  assert.match(stateWriteProblem("game.slots", { a1: { [SPELLED_OUT]: 2 } })!, /over the 64/);
  assert.equal(stateWriteProblem("game.slots", [SPELLED_OUT]), null);
  assert.equal(stateWriteProblem("game.slots", { a1: 1, [SPELLED_OUT]: undefined }), null);
});

it("measures the whole key as the app sends it, each encoded part as ':' and the base64url of its UTF-8", () => {
  const part = "a".repeat(STATE_KEY_LIMITS.partCharacters);
  assert.equal(stateKeyProblem(`${part}.${part}.${part}.${"a".repeat(61)}`), null);
  assert.match(stateKeyProblem(`${part}.${part}.${part}.${"a".repeat(62)}`)!, /257 characters/);
  const encoded = "ö".repeat(10);
  const eightParts = Array(8).fill(encoded).join(".");
  assert.equal(stateKeyProblem(eightParts), null);
  assert.match(stateKeyProblem(`${eightParts}.${encoded}`)!, /260 characters as the app sends it/);
  assert.match(stateWriteProblem(eightParts, { [encoded]: 1 })!, /260 characters/);
});

it("refuses half of a surrogate pair, which the app cannot encode apart from another half", () => {
  assert.match(stateKeyProblem("game.\uD800")!, /surrogate/);
  assert.match(stateKeyProblem("game.b\uDC00")!, /surrogate/);
  assert.equal(stateKeyProblem("game.\u{1F3B2}"), null);
  assert.notEqual(keyPart("\uD800"), keyPart("\uDC00"));
  assert.equal(stateKeyProblem(`game.${keyPart("\uD800")}`), null);
});

it("never hands out text it kept as it is that a hash could also be", () => {
  const hashed = keyPart(SPELLED_OUT);
  assert.match(hashed, /^h[0-9a-f]{16}$/);
  assert.notEqual(keyPart(hashed), hashed);
  assert.notEqual(keyPart("h0123456789abcdef"), "h0123456789abcdef");
  assert.equal(keyPart("h0123456789abcde"), "h0123456789abcde");
});

it("keeps text that fits a part and makes longer text the same short part on every page", () => {
  assert.equal(keyPart(APP_UID), APP_UID);
  const shortened = keyPart(SPELLED_OUT);
  assert.equal(stateKeyProblem(`game.requests.${shortened}`), null);
  assert.equal(shortened, keyPart(SPELLED_OUT));
  assert.notEqual(shortened, keyPart(`${SPELLED_OUT}0`));
  assert.equal(stateKeyProblem(`game.${keyPart("light.east")}`), null);
  assert.equal(stateKeyProblem(`game.${keyPart("")}`), null);
});

it("refuses a write past the limits before the app sees it, and says so once per key", async () => {
  const warned: string[] = [];
  mock.method(console, "warn", (line: string) => warned.push(line));
  const written: string[] = [];
  const scene: StateScene = {
    On: () => undefined,
    SpaceStateGet: async () => undefined,
    SpaceStateSet: async (path) => {
      written.push(path);
    },
  };
  const store = createStore(scene);
  store.shared = true;
  const tooLong = `game.requests.${SPELLED_OUT}`;
  assert.equal(await store.share(tooLong, { at: 1 }, "Requests"), false);
  assert.equal(await store.share(tooLong, { at: 2 }, "Requests"), false);
  assert.equal(await store.share(`game.requests.${keyPart(SPELLED_OUT)}`, { uid: SPELLED_OUT }, "Requests"), true);
  assert.deepEqual(written, [`game.requests.${keyPart(SPELLED_OUT)}`]);
  assert.equal(warned.length, 1);
  assert.match(warned[0]!, /^Requests: .* is not a key the app accepts .*keyPart/);
});

function valueRecordingStore(): { written: unknown[]; store: ReturnType<typeof createStore> } {
  const written: unknown[] = [];
  const scene: StateScene = {
    On: () => undefined,
    SpaceStateGet: async () => undefined,
    SpaceStateSet: async (_path, value) => {
      written.push(value);
    },
  };
  const store = createStore(scene);
  store.shared = true;
  return { written, store };
}

it("checks a value written as a function each time it is worked out, and sends the value it checked", async () => {
  const warned: string[] = [];
  mock.method(console, "warn", (line: string) => warned.push(line));
  const { written, store } = valueRecordingStore();
  let calls = 0;
  const growing = (): unknown => {
    calls += 1;
    return calls === 1 ? { at: 1 } : { [SPELLED_OUT]: 1 };
  };
  assert.equal(await store.share("game.requests", growing, "Requests"), true);
  assert.deepEqual(written, [{ at: 1 }]);
  assert.equal(await store.share("game.requests", growing, "Requests"), false);
  assert.deepEqual(written, [{ at: 1 }]);
  assert.match(warned[0]!, /^Requests: .* is not a key the app accepts/);
});

it("fails only the write whose worked-out value throws, and the path takes the next write", async () => {
  const { written, store } = valueRecordingStore();
  const broken = (): unknown => {
    throw new Error("no record yet");
  };
  assert.equal(await store.share("game.event", broken, "Events"), false);
  assert.equal(store.writing(), false);
  assert.equal(await store.share("game.event", { at: 1 }, "Events"), true);
  assert.deepEqual(written, [{ at: 1 }]);
});

it("fails a worked-out value that throws while the page keeps state alone, without a rejection", async () => {
  const { store } = valueRecordingStore();
  store.shared = false;
  const broken = (): unknown => {
    throw new Error("no record yet");
  };
  assert.equal(await store.share("game.event", broken, "Events"), false);
});
