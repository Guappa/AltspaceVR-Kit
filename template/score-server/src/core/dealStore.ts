import type { Deal } from "./deals.ts";
import { createTables, firstText, type SqlDatabase } from "./store.ts";

// a deal outlives any table round; past this a deal id is free again
export const DEAL_LIFE_MS = 12 * 60 * 60_000;

export interface DealStore {
  deal(game: string, dealId: string, now: number): Deal | null;
  keepDeal(game: string, dealId: string, deal: Deal, now: number): void;
}

export function sqlDeals(database: SqlDatabase): DealStore {
  createTables(database);
  return {
    deal(game, dealId, now) {
      const query = "SELECT record FROM deals WHERE game = ? AND deal = ? AND dealt_at > ?";
      const record = firstText(database.rows(query, game, dealId, now - DEAL_LIFE_MS), "record");
      return record === null ? null : (JSON.parse(record) as Deal);
    },
    // a deal keeps the time it was first dealt, so its life runs from then however long its seats keep drawing
    keepDeal(game, dealId, deal, now) {
      database.inTransaction(() => {
        database.run("DELETE FROM deals WHERE dealt_at <= ?", now - DEAL_LIFE_MS);
        database.run(
          "INSERT INTO deals (game, deal, record, dealt_at) VALUES (?, ?, ?, ?) ON CONFLICT (game, deal) DO UPDATE SET record = excluded.record",
          game,
          dealId,
          JSON.stringify(deal),
          now,
        );
      });
    },
  };
}
