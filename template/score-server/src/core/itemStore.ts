import { type Holdings, packHoldings, readHoldings } from "../kit/math/items/holdings.ts";
import { OWN_HOLDER } from "../kit/math/items/serverKept.ts";
import { createTables, firstText, type SqlDatabase } from "./store.ts";

// what one holder has: its containers, by name
export type Held = Holdings[string];

export interface ServedVisit {
  // one page load, and how far its asks are served, so one that arrives twice is done once
  visit: string;
  number: number;
  // its latest refusals, for a page whose answer was lost
  turnedDown: readonly (readonly [number: number, explanation: string])[];
}

export interface PlayerItems {
  held: Held;
  // the newest visits, the latest at the end
  served: readonly ServedVisit[];
}

export interface HeldBy {
  holder: string;
  held: Held;
}

export interface ItemWrites {
  player: string;
  served: readonly ServedVisit[];
  // players, the one who asked included, and the world's own holders
  players: readonly HeldBy[];
  shared: readonly HeldBy[];
}

export interface ItemStore {
  // null for a player who has never asked for these items
  player(items: string, player: string): PlayerItems | null;
  shared(items: string, holder: string): Held | null;
  // both sides of a trade land together or not at all
  keep(items: string, writes: ItemWrites): void;
  // drops everything kept for a player, or one kind of items only; how many were kept
  forget(player: string, items: string | null): number;
}

const packedText = (held: Held): string => JSON.stringify(packHoldings({ [OWN_HOLDER]: held }));
const readText = (text: string): Held => readHoldings(JSON.parse(text))?.[OWN_HOLDER] ?? {};

export function sqlItems(database: SqlDatabase): ItemStore {
  createTables(database);
  return {
    player(items, player) {
      const [row] = database.rows("SELECT held, served FROM player_items WHERE items = ? AND player = ?", items, player);
      return row ? { held: readText(String(row.held)), served: JSON.parse(String(row.served)) as ServedVisit[] } : null;
    },
    shared(items, holder) {
      const held = firstText(database.rows("SELECT held FROM shared_items WHERE items = ? AND holder = ?", items, holder), "held");
      return held === null ? null : readText(held);
    },
    keep(items, { player, served, players, shared }) {
      database.inTransaction(() => {
        for (const { holder, held } of players)
          database.run(
            "INSERT INTO player_items (items, player, held) VALUES (?, ?, ?) ON CONFLICT (items, player) DO UPDATE SET held = excluded.held",
            items,
            holder,
            packedText(held),
          );
        for (const { holder, held } of shared)
          database.run(
            "INSERT INTO shared_items (items, holder, held) VALUES (?, ?, ?) ON CONFLICT (items, holder) DO UPDATE SET held = excluded.held",
            items,
            holder,
            packedText(held),
          );
        database.run("UPDATE player_items SET served = ? WHERE items = ? AND player = ?", JSON.stringify(served), items, player);
      });
    },
    forget(player, items) {
      const kept = database.rows("SELECT items FROM player_items WHERE player = ? AND items = COALESCE(?, items)", player, items).length;
      database.run("DELETE FROM player_items WHERE player = ? AND items = COALESCE(?, items)", player, items);
      return kept;
    },
  };
}
