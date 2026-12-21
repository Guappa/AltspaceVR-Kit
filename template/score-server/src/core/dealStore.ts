import type { Deal } from "./deals.ts";
import { createTables, firstText, type SqlDatabase } from "./store.ts";

// a deal outlives any table round; past this its id answers deal-unknown
export const DEAL_LIFE_MS = 12 * 60 * 60_000;
// a dealer's newest deals the server keeps, so nobody fills it with deals
export const MOST_OPEN_DEALS = 16;

export interface DealStore {
  deal(game: string, dealId: string, now: number): Deal | null;
  startDeal(game: string, dealId: string, deal: Deal, now: number): void;
  keepDeal(game: string, dealId: string, deal: Deal): void;
}

export function sqlDeals(database: SqlDatabase): DealStore {
  createTables(database);
  return {
    deal(game, dealId, now) {
      const query = "SELECT record FROM deals WHERE game = ? AND deal = ? AND dealt_at > ?";
      const record = firstText(database.rows(query, game, dealId, now - DEAL_LIFE_MS), "record");
      return record === null ? null : (JSON.parse(record) as Deal);
    },
    // a deal keeps the time it started, so its life runs from then however long its seats keep drawing
    startDeal(game, dealId, deal, now) {
      database.inTransaction(() => {
        database.run("DELETE FROM deals WHERE dealt_at <= ?", now - DEAL_LIFE_MS);
        // no page says when a deal ends, so a table dealing all evening makes room by its oldest
        database.run(
          "DELETE FROM deals WHERE rowid IN (SELECT rowid FROM deals WHERE dealer = ? ORDER BY dealt_at DESC, rowid DESC LIMIT -1 OFFSET ?)",
          deal.dealer,
          MOST_OPEN_DEALS - 1,
        );
        database.run(
          "INSERT INTO deals (game, deal, dealer, record, dealt_at) VALUES (?, ?, ?, ?, ?)",
          game,
          dealId,
          deal.dealer,
          JSON.stringify(deal),
          now,
        );
      });
    },
    keepDeal(game, dealId, deal) {
      database.run("UPDATE deals SET record = ? WHERE game = ? AND deal = ?", JSON.stringify(deal), game, dealId);
    },
  };
}
