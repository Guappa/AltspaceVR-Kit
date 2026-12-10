// a whole number in [0, limit): the platform's own source where nobody may predict it, a seeded one where every page must agree
export type RandomBelow = (limit: number) => number;

const RANGE = 2 ** 32;

// Rejection sampling: a draw from the top part of the range that doesn't divide evenly is drawn again, so no number is likelier.
export function cryptoRandomBelow(limit: number): number {
  const fair = RANGE - (RANGE % limit);
  const word = new Uint32Array(1);
  for (;;) {
    crypto.getRandomValues(word);
    if (word[0]! < fair) return word[0]! % limit;
  }
}

// Fisher-Yates over a copy, so every order is equally likely.
export function shuffled<Item>(items: readonly Item[], randomBelow: RandomBelow): Item[] {
  const order = [...items];
  for (let index = order.length - 1; index > 0; index--) {
    const swap = randomBelow(index + 1);
    [order[index], order[swap]] = [order[swap]!, order[index]!];
  }
  return order;
}
