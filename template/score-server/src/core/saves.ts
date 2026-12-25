import { BOARD_SIZE, isShown } from "./board.ts";
import { type Refused, refuse } from "./refusals.ts";
import { SLOT } from "./requests.ts";
import { definedAs } from "./route.ts";
import type { StoredSave } from "./store.ts";
import type { SaveDefinition, SpareTime } from "../world/saveRules.ts";

export type SaveDefinitions = Readonly<Record<string, SaveDefinition>>;

export function parsedOrNull(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

// What's wrong with the world's save slots, for a host to stop on rather than serve them.
export function savesProblem(saves: SaveDefinitions): string | null {
  const boards = new Set<string>();
  for (const [slot, definition] of Object.entries(saves)) {
    if (!SLOT.test(slot)) return `save slot "${slot}" in src/world/saves.ts isn't 1 to 40 letters, digits, - or _`;
    for (const board of Object.keys(definition.boards ?? {})) {
      if (boards.has(board)) return `save board "${board}" in src/world/saves.ts is fed by two slots`;
      boards.add(board);
    }
    for (const [board, shown] of Object.entries(definition.shown ?? {})) {
      if (!Object.hasOwn(definition.boards ?? {}, board))
        return `save slot "${slot}" in src/world/saves.ts sets shown for "${board}", a board it doesn't feed`;
      if (!isShown(shown)) return `save board "${board}" in src/world/saves.ts has a shown that isn't a whole number from 1 to ${BOARD_SIZE}`;
    }
  }
  return null;
}

// how many rows a read of the save board answers at most, by the world's `shown` for it
export function savedBoardShown(saves: SaveDefinitions, board: string): number | undefined {
  const feeding = Object.values(saves).find((definition) => Object.hasOwn(definition.boards ?? {}, board));
  return feeding ? definedAs(feeding.shown ?? {}, board) : undefined;
}

// The world's check on a save against the one stored: the spare time to keep with it, or a refusal, which leaves the stored save as it was.
export function checkedSave(
  saves: SaveDefinitions,
  slot: string,
  held: StoredSave | null,
  data: string,
  now: number,
): Refused | { spare: SpareTime["after"] } {
  const spare: SpareTime = { before: held?.spare ?? {}, after: {} };
  const check = definedAs(saves, slot)?.check;
  if (!check) return { spare: spare.after };
  let next: unknown;
  try {
    next = JSON.parse(data) as unknown;
  } catch {
    return refuse("bad-request", "data");
  }
  const reason = check(held ? parsedOrNull(held.data) : null, held?.savedAt ?? null, next, now, spare);
  return reason === null ? { spare: spare.after } : { ...refuse("save-implausible"), reason };
}
