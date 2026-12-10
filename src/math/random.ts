import { MATH_TEXT } from "./messages.ts";

// the same numbers on every copy of the game from the same seed, so each unit wanders alike for everyone
export function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

// fills the words it is given with random bits; the default is the platform's cryptographic source
export type RandomWords = (words: Uint32Array<ArrayBuffer>) => Uint32Array<ArrayBuffer>;

// a whole number from 0 below `bound`: fairRandomInt where nobody may predict it, a seeded one where every page must agree
export type RandomBelow = (bound: number) => number;

const cryptoWords: RandomWords = (words) => crypto.getRandomValues(words);

// one 32-bit word's range, the largest bound fairRandomInt draws from fairly
export const WORD_RANGE = 2 ** 32;

// a fair source is turned away less than half the time, so this many draws in a row means it isn't random
const MOST_DRAWS = 64;

// A whole number from 0 below `bound`, each equally likely: a word past the last full multiple of `bound` is drawn again, as `%` alone would favour the low numbers.
export function fairRandomInt(bound: number, randomWords: RandomWords = cryptoWords): number {
  if (!Number.isInteger(bound) || bound < 1 || bound > WORD_RANGE) throw new RangeError(MATH_TEXT.badBound(bound));
  const usable = WORD_RANGE - (WORD_RANGE % bound);
  const word = new Uint32Array(1);
  const mostDraws = randomWords === cryptoWords ? Number.POSITIVE_INFINITY : MOST_DRAWS;
  for (let draws = 0; draws < mostDraws; draws++) {
    const drawn = randomWords(word)[0]!;
    if (drawn < usable) return drawn % bound;
  }
  throw new Error(MATH_TEXT.wordsNeverFair(MOST_DRAWS, WORD_RANGE - usable, bound));
}

// Fisher-Yates over a copy; `below` picks fairly by default, or from a seeded generator where every page must shuffle alike.
export function shuffled<Item>(items: readonly Item[], below: RandomBelow = fairRandomInt): Item[] {
  const order = [...items];
  for (let last = order.length - 1; last > 0; last--) {
    const swap = below(last + 1);
    [order[last], order[swap]] = [order[swap]!, order[last]!];
  }
  return order;
}
