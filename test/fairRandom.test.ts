import assert from "node:assert/strict";
import { it } from "node:test";
import { dailySeed, fairRandomInt, type RandomWords, seededRandom, shuffled } from "../src/math/index.ts";

// hands out the given words in turn, so a test decides what the random source says
function wordsFrom(values: readonly number[]): RandomWords {
  let next = 0;
  return (words) => {
    words[0] = values[next++]!;
    return words;
  };
}

it("draws again for a word past the last full multiple, so no number is favoured", () => {
  const lastFull = 2 ** 32 - (2 ** 32 % 6);
  assert.equal(fairRandomInt(6, wordsFrom([lastFull, 2 ** 32 - 1, 7])), 1);
  assert.equal(fairRandomInt(6, wordsFrom([lastFull - 1])), (lastFull - 1) % 6);
});

it("turns down a bound with nothing to pick from", () => {
  for (const bound of [0, -2, 1.5, Number.NaN, 2 ** 32 + 1]) assert.throws(() => fairRandomInt(bound), RangeError);
});

it("picks every number about as often from the platform's own source", () => {
  const counts = [0, 0, 0, 0, 0, 0];
  for (let draw = 0; draw < 60_000; draw++) counts[fairRandomInt(6)]!++;
  assert.ok(counts.every((count) => Math.abs(count - 10_000) < 600));
});

it("shuffles a copy into some order of the same items, alike from the same seed", () => {
  const lanterns = ["amber", "blue", "green", "red", "white"];
  const mixed = shuffled(lanterns);
  assert.deepEqual([...mixed].sort(), lanterns);
  assert.deepEqual(lanterns, ["amber", "blue", "green", "red", "white"]);
  const fromSeed = (): string[] => {
    const random = seededRandom(42);
    return shuffled(lanterns, (bound) => Math.floor(random() * bound));
  };
  assert.deepEqual(fromSeed(), fromSeed());
});

it("gives everyone the same seed through one UTC day and a new one the next", () => {
  const morning = Date.UTC(2026, 11, 10, 0, 5);
  const evening = Date.UTC(2026, 11, 10, 23, 55);
  const nextDay = Date.UTC(2026, 11, 11, 0, 5);
  assert.equal(dailySeed(morning), dailySeed(evening));
  assert.notEqual(dailySeed(evening), dailySeed(nextDay));
  assert.notEqual(dailySeed(morning, "route"), dailySeed(morning, "puzzle"));
});

it("gives up with a reason on a given word source that never lands in range, rather than drawing forever", () => {
  const stuck: RandomWords = (words) => {
    words[0] = 2 ** 32 - 1;
    return words;
  };
  assert.throws(() => fairRandomInt(6, stuck), /never gives a fair pick/);
});

it("turns down a day seed for a time that has no day, saying what to pass", () => {
  for (const milliseconds of [Number.NaN, Number.POSITIVE_INFINITY, 9e15]) {
    assert.throws(() => dailySeed(milliseconds), /Daily seed: .*Date\.now\(\)/);
  }
});
