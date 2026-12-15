import type { AccessGrant } from "./access.ts";
import { createTables, type SqlDatabase } from "./store.ts";

// longer than any platform keeps retrying a webhook delivery, so a late retry still finds its event
export const EVENT_MEMORY_MS = 30 * 24 * 60 * 60_000;

export interface AccessChange {
  list: string;
  account: string;
  action: "add" | "remove";
  // when an added place lapses, by the server's clock; null for one that doesn't
  until: number | null;
  // the sender's id for the event, so a delivery sent twice changes nothing the second time
  eventId: string | null;
}

export interface AccessStore {
  // the account's place on the list, null when it has none or it has lapsed
  grant(list: string, account: string, now: number): AccessGrant | null;
  // every list the account holds a place on that hasn't lapsed
  grants(account: string, now: number): Record<string, AccessGrant>;
  // false when the change's event was applied before, and nothing changes
  change(change: AccessChange, now: number): boolean;
  // keeps an event acknowledged without a change, so its retry changes nothing either; false when seen before
  remember(eventId: string, now: number): boolean;
}

const grantFrom = (row: Record<string, unknown>): AccessGrant => ({ until: row.until === null ? null : Number(row.until) });

export function sqlAccess(database: SqlDatabase): AccessStore {
  createTables(database);
  const firstSighting = (eventId: string, now: number): boolean => {
    database.run("DELETE FROM access_events WHERE seen_at <= ?", now - EVENT_MEMORY_MS);
    if (database.rows("SELECT 1 FROM access_events WHERE event = ?", eventId).length > 0) return false;
    database.run("INSERT INTO access_events (event, seen_at) VALUES (?, ?)", eventId, now);
    return true;
  };
  return {
    grant(list, account, now) {
      const query = "SELECT until FROM access_entries WHERE list = ? AND account = ? AND (until IS NULL OR until > ?)";
      const [row] = database.rows(query, list, account, now);
      return row ? grantFrom(row) : null;
    },
    grants(account, now) {
      const query = "SELECT list, until FROM access_entries WHERE account = ? AND (until IS NULL OR until > ?)";
      return Object.fromEntries(database.rows(query, account, now).map((row) => [String(row.list), grantFrom(row)]));
    },
    change({ list, account, action, until, eventId }, now) {
      let applied = true;
      database.inTransaction(() => {
        database.run("DELETE FROM access_entries WHERE until IS NOT NULL AND until <= ?", now);
        if (eventId !== null && !firstSighting(eventId, now)) {
          applied = false;
          return;
        }
        if (action === "remove") database.run("DELETE FROM access_entries WHERE list = ? AND account = ?", list, account);
        else
          database.run(
            "INSERT INTO access_entries (list, account, until) VALUES (?, ?, ?) ON CONFLICT (list, account) DO UPDATE SET until = excluded.until",
            list,
            account,
            until,
          );
      });
      return applied;
    },
    remember(eventId, now) {
      let first = true;
      database.inTransaction(() => {
        first = firstSighting(eventId, now);
      });
      return first;
    },
  };
}
