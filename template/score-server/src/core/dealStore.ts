import type { Deal } from "./deals.ts";
import { createTables, firstText, type SqlDatabase } from "./store.ts";

// a deal outlives any table round; past this its id answers deal-unknown
export const DEAL_LIFE_MS = 12 * 60 * 60_000;
// deals one dealer may hold within a deal's life, so nobody fills the server with deals
export const MOST_OPEN_DEALS = 16;

export interface DealStore {
  deal(game: string, dealId: string, now: number): Deal | null;
  openDeals(dealer: string, now: number): number;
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
    openDeals(dealer, now) {
      const query = "SELECT COUNT(*) AS open FROM deals WHERE dealer = ? AND dealt_at > ?";
      return Number(database.rows(query, dealer, now - DEAL_LIFE_MS)[0]?.open ?? 0);
    },
    // a deal keeps the time it started, so its life runs from then however long its seats keep drawing
    startDeal(game, dealId, deal, now) {
      database.inTransaction(() => {
        database.run("DELETE FROM deals WHERE dealt_at <= ?", now - DEAL_LIFE_MS);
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
