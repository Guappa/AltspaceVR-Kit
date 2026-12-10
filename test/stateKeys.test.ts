import assert from "node:assert/strict";
import { afterEach, it, mock } from "node:test";
import { createStore, keyPart, STATE_KEY_LIMITS, type StateScene, stateKeyProblem, stateWriteProblem } from "../src/sdk/index.ts";

// a player id as the app hands it, and the same id spelled out character by character as a world once built its key
const APP_UID = "4f1d2b7c9e0a35d86b4c1f2e7a903d5b";
const SPELLED_OUT = Array.from(APP_UID, (character) => character.codePointAt(0)!.toString(16)).join("_");

afterEach(() => mock.restoreAll());

it("accepts a key whose every part fits and names what breaks the limits", () => {
  assert.equal(stateKeyProblem(`garden.requests.${APP_UID}`), null);
  assert.equal(stateKeyProblem(`garden.${"a".repeat(STATE_KEY_LIMITS.partCharacters)}`), null);
  assert.match(stateKeyProblem(`garden.requests.${SPELLED_OUT}`)!, /95 characters, over the 64/);
  assert.match(stateKeyProblem("garden..plots")!, /empty/);
  assert.match(stateKeyProblem("garden.plots.")!, /empty/);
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
  assert.equal(stateKeyProblem(`garden.${"ö".repeat(23)}`), null);
  assert.match(stateKeyProblem(`garden.${"ö".repeat(24)}`)!, /48 UTF-8 bytes, over the 47/);
  assert.match(stateKeyProblem(`garden.${"a b".repeat(16)}`)!, /UTF-8 bytes/);
});

it("checks every member name of an object, as each becomes a part of the key it lands under", () => {
  assert.equal(stateWriteProblem("garden.plots", { rose: { tier: 2 } }), null);
  assert.match(stateWriteProblem("garden.plots", { rose: { [SPELLED_OUT]: 2 } })!, /over the 64/);
  assert.equal(stateWriteProblem("garden.plots", [SPELLED_OUT]), null);
});

it("keeps text that fits a part and makes longer text the same short part on every page", () => {
  assert.equal(keyPart(APP_UID), APP_UID);
  const shortened = keyPart(SPELLED_OUT);
  assert.equal(stateKeyProblem(`garden.requests.${shortened}`), null);
  assert.equal(shortened, keyPart(SPELLED_OUT));
  assert.notEqual(shortened, keyPart(`${SPELLED_OUT}0`));
  assert.equal(stateKeyProblem(`garden.${keyPart("lantern.east")}`), null);
  assert.equal(stateKeyProblem(`garden.${keyPart("")}`), null);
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
  const tooLong = `garden.requests.${SPELLED_OUT}`;
  assert.equal(await store.share(tooLong, { at: 1 }, "Requests"), false);
  assert.equal(await store.share(tooLong, { at: 2 }, "Requests"), false);
  assert.equal(await store.share(`garden.requests.${keyPart(SPELLED_OUT)}`, { uid: SPELLED_OUT }, "Requests"), true);
  assert.deepEqual(written, [`garden.requests.${keyPart(SPELLED_OUT)}`]);
  assert.equal(warned.length, 1);
  assert.match(warned[0]!, /^Requests: .* is not a key the app accepts .*keyPart/);
});
