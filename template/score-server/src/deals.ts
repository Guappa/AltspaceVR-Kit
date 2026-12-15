import type { DealDefinition } from "./core/deals.ts";

const NUMBERED_TILES = Array.from({ length: 60 }, (_, index) => `tile-${index + 1}`);

// The world's piles the server shuffles and deals a seat at a time; a key is the `game` the page sends.
export const DEALS: Readonly<Record<string, DealDefinition>> = {
  "number-tiles": { pile: NUMBERED_TILES, hand: 5, mostDraw: 1, mostItems: 8, seats: 4 },
};
