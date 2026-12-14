import { type Refused, refuse } from "./refusals.ts";
import { SLOT } from "./requests.ts";
import { definedAs } from "./route.ts";
import type { StoredSave } from "./store.ts";
import type { SaveDefinition } from "../world/saveRules.ts";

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
  }
  return null;
}

// The world's check on a save against the one stored; a refusal leaves the stored save as it was.
export function refusedSave(saves: SaveDefinitions, slot: string, held: StoredSave | null, data: string, now: number): Refused | null {
  const check = definedAs(saves, slot)?.check;
  if (!check) return null;
  let next: unknown;
  try {
    next = JSON.parse(data) as unknown;
  } catch {
    return refuse("bad-request", "data");
  }
  const reason = check(held ? parsedOrNull(held.data) : null, held?.savedAt ?? null, next, now);
  return reason === null ? null : { ...refuse("save-implausible"), reason };
}
