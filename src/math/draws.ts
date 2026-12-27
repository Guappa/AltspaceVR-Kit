import { hashInts, hashText } from "./hash.ts";
import { type RandomBelow, seededRandom, shuffled } from "./random.ts";

// A source of its own for each name, so a draw added or changed later never moves another draw's results.
export function seededDraw(seed: number, name: string): RandomBelow {
  const random = seededRandom(hashInts([seed, hashText(name)]));
  return (bound) => Math.floor(random() * bound);
}

// Up to `count` of `items` in a random order, the same on every page that has the seed; `fits` turns away a pick beside those already taken.
export function drawn<Item>(
  seed: number,
  name: string,
  items: readonly Item[],
  count = items.length,
  fits: (item: Item, taken: readonly Item[]) => boolean = () => true,
): Item[] {
  const taken: Item[] = [];
  for (const item of shuffled(items, seededDraw(seed, name))) {
    if (taken.length >= count) break;
    if (fits(item, taken)) taken.push(item);
  }
  return taken;
}
