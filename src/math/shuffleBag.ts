import { type RandomBelow, fairRandomInt, shuffled } from "./random.ts";

export interface ShuffleBag<Item> {
  next(): Item | undefined;
  reset(): void;
}

export function shuffleBag<Item>(items: readonly Item[], below: RandomBelow = fairRandomInt): ShuffleBag<Item> {
  const choices = [...new Set(items)];
  let remaining: Item[] = [];
  let previous: Item | undefined;
  return {
    next() {
      if (remaining.length === 0) {
        remaining = shuffled(choices, below);
        if (remaining.length > 1 && remaining.at(-1) === previous) {
          const swap = below(remaining.length - 1);
          [remaining[swap], remaining[remaining.length - 1]] = [remaining.at(-1)!, remaining[swap]!];
        }
      }
      previous = remaining.pop();
      return previous;
    },
    reset() {
      remaining = [];
      previous = undefined;
    },
  };
}
