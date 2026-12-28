import type { BoardEntry } from "./board.ts";
import type { SpentNonces } from "./nonces.ts";
import type { PlayerRecord } from "./runs.ts";
import { issuedSaveId } from "./saveIds.ts";

// The few calls both hosts' SQLite give alike; every call is synchronous, so a request's reads and writes never interleave.
export interface SqlDatabase {
  run(query: string, ...values: Array<string | number | null>): void;
  rows(query: string, ...values: Array<string | number | null>): Array<Record<string, unknown>>;
  // one row at a time off the cursor, for reads too large to hold whole
  each(query: string, ...values: Array<string | number | null>): Iterable<Record<string, unknown>>;
  inTransaction(work: () => void): void;
}

export interface StoredSave {
  data: string;
  // the server's clock when the slot was last saved, in ms since the epoch
  savedAt: number;
  // time the save's bounded fields hadn't used, by field, in ms (src/world/saveRules.ts)
  spare?: Readonly<Record<string, number>>;
}

export interface IdentifiedSave extends StoredSave {
  // changes with every write (saveIds.ts); empty for one last written before saves had ids
  saveId: string;
}

export interface KeptSave extends StoredSave {
  player: string;
  name: string;
}

export interface ScoreStore {
  record(game: string, player: string): PlayerRecord | null;
  board(game: string): BoardEntry[];
  // the record and the board land together or not at all, so a restart never finds a run counted on one and not the other
  keepRun(game: string, player: string, record: PlayerRecord, board: readonly BoardEntry[] | null): void;
  loadSave(player: string, slot: string): IdentifiedSave | null;
  slotCount(player: string): number;
  // the name the player's saves last carried, empty for none
  savedName(player: string): string;
  // the name rides along for the boards the slot feeds
  keepSave(
    player: string,
    slot: string,
    data: string,
    now: number,
    name: string,
    spare?: Readonly<Record<string, number>>,
    saveId?: string,
  ): void;
  // every player's kept save in one slot, for rebuilding the boards it feeds, read lazily so a full slot never sits in memory
  slotSaves(slot: string): Iterable<KeptSave>;
}

const SCHEMA = [
  "CREATE TABLE IF NOT EXISTS players (game TEXT NOT NULL, player TEXT NOT NULL, record TEXT NOT NULL, PRIMARY KEY (game, player))",
  "CREATE TABLE IF NOT EXISTS boards (game TEXT PRIMARY KEY, entries TEXT NOT NULL)",
  "CREATE TABLE IF NOT EXISTS saves (player TEXT NOT NULL, slot TEXT NOT NULL, data TEXT NOT NULL, saved_at INTEGER NOT NULL, PRIMARY KEY (player, slot))",
  "CREATE TABLE IF NOT EXISTS save_names (player TEXT PRIMARY KEY, name TEXT NOT NULL)",
  "CREATE INDEX IF NOT EXISTS saves_slot ON saves (slot)",
  "CREATE TABLE IF NOT EXISTS spent_nonces (nonce TEXT PRIMARY KEY, until INTEGER NOT NULL)",
  "CREATE INDEX IF NOT EXISTS spent_nonces_until ON spent_nonces (until)",
  "CREATE TABLE IF NOT EXISTS ledger_accounts (player TEXT PRIMARY KEY, account TEXT NOT NULL)",
  "CREATE TABLE IF NOT EXISTS ledger_rounds (game TEXT NOT NULL, round TEXT NOT NULL, host TEXT NOT NULL, closes_at INTEGER NOT NULL, outcome TEXT, PRIMARY KEY (game, round))",
  "CREATE INDEX IF NOT EXISTS ledger_rounds_host ON ledger_rounds (host, closes_at)",
  "CREATE TABLE IF NOT EXISTS ledger_stakes (game TEXT NOT NULL, round TEXT NOT NULL, player TEXT NOT NULL, stake TEXT NOT NULL, settled_at INTEGER, PRIMARY KEY (game, round, player))",
  "CREATE INDEX IF NOT EXISTS ledger_stakes_player ON ledger_stakes (player)",
  "CREATE TABLE IF NOT EXISTS deals (game TEXT NOT NULL, deal TEXT NOT NULL, dealer TEXT NOT NULL, record TEXT NOT NULL, dealt_at INTEGER NOT NULL, PRIMARY KEY (game, deal))",
  "CREATE INDEX IF NOT EXISTS deals_dealt_at ON deals (dealt_at)",
  "CREATE INDEX IF NOT EXISTS deals_dealer ON deals (dealer, dealt_at)",
  "CREATE TABLE IF NOT EXISTS access_entries (list TEXT NOT NULL, account TEXT NOT NULL, until INTEGER, PRIMARY KEY (list, account))",
  "CREATE INDEX IF NOT EXISTS access_entries_account ON access_entries (account)",
  "CREATE TABLE IF NOT EXISTS access_events (event TEXT PRIMARY KEY, seen_at INTEGER NOT NULL)",
  "CREATE TABLE IF NOT EXISTS player_items (items TEXT NOT NULL, player TEXT NOT NULL, held TEXT NOT NULL, served TEXT NOT NULL DEFAULT '[]', PRIMARY KEY (items, player))",
  "CREATE INDEX IF NOT EXISTS player_items_player ON player_items (player)",
  "CREATE TABLE IF NOT EXISTS shared_items (items TEXT NOT NULL, holder TEXT NOT NULL, held TEXT NOT NULL, PRIMARY KEY (items, holder))",
  "CREATE TABLE IF NOT EXISTS stop_editions (stops TEXT NOT NULL, edition TEXT NOT NULL, steps TEXT NOT NULL, PRIMARY KEY (stops, edition))",
  "CREATE TABLE IF NOT EXISTS stop_counts (stops TEXT NOT NULL, edition TEXT NOT NULL, step TEXT NOT NULL, minutes INTEGER NOT NULL, visits INTEGER NOT NULL, PRIMARY KEY (stops, edition, step, minutes))",
  "CREATE INDEX IF NOT EXISTS access_events_seen_at ON access_events (seen_at)",
];

export const firstText = (rows: Array<Record<string, unknown>>, column: string): string | null => {
  const value = rows[0]?.[column];
  return typeof value === "string" ? value : null;
};

// a server deployed before one of these has its saves table without it
const LATER_SAVE_COLUMNS: Readonly<Record<string, string>> = {
  spare: "TEXT NOT NULL DEFAULT '{}'",
  save_id: "TEXT NOT NULL DEFAULT ''",
};

export const createTables = (database: SqlDatabase): void => {
  for (const statement of SCHEMA) database.run(statement);
  const present = new Set(database.rows("PRAGMA table_info(saves)").map((column) => column.name));
  for (const [column, type] of Object.entries(LATER_SAVE_COLUMNS))
    if (!present.has(column)) database.run(`ALTER TABLE saves ADD COLUMN ${column} ${type}`);
};

// Each spend first drops the nonces that have run out, so the table holds only those still able to be used again.
export function sqlSpentNonces(database: SqlDatabase): SpentNonces {
  createTables(database);
  return {
    markSpent(nonce, until, now) {
      database.run("DELETE FROM spent_nonces WHERE until <= ?", now);
      if (database.rows("SELECT 1 FROM spent_nonces WHERE nonce = ?", nonce).length > 0) return false;
      database.run("INSERT INTO spent_nonces (nonce, until) VALUES (?, ?)", nonce, until);
      return true;
    },
  };
}

export function sqlStore(database: SqlDatabase): ScoreStore {
  createTables(database);
  return {
    record(game, player) {
      const record = firstText(database.rows("SELECT record FROM players WHERE game = ? AND player = ?", game, player), "record");
      return record === null ? null : (JSON.parse(record) as PlayerRecord);
    },
    board(game) {
      const entries = firstText(database.rows("SELECT entries FROM boards WHERE game = ?", game), "entries");
      return entries === null ? [] : (JSON.parse(entries) as BoardEntry[]);
    },
    keepRun(game, player, record, board) {
      database.inTransaction(() => {
        database.run(
          "INSERT INTO players (game, player, record) VALUES (?, ?, ?) ON CONFLICT (game, player) DO UPDATE SET record = excluded.record",
          game,
          player,
          JSON.stringify(record),
        );
        if (board)
          database.run(
            "INSERT INTO boards (game, entries) VALUES (?, ?) ON CONFLICT (game) DO UPDATE SET entries = excluded.entries",
            game,
            JSON.stringify(board),
          );
      });
    },
    loadSave(player, slot) {
      const [row] = database.rows("SELECT data, saved_at, spare, save_id FROM saves WHERE player = ? AND slot = ?", player, slot);
      if (!row) return null;
      const spare = JSON.parse(String(row.spare)) as Record<string, number>;
      return { data: String(row.data), savedAt: Number(row.saved_at), spare, saveId: String(row.save_id) };
    },
    slotCount(player) {
      return Number(database.rows("SELECT COUNT(*) AS slots FROM saves WHERE player = ?", player)[0]?.slots ?? 0);
    },
    savedName: (player) => firstText(database.rows("SELECT name FROM save_names WHERE player = ?", player), "name") ?? "",
    keepSave(player, slot, data, now, name, spare = {}, saveId = issuedSaveId()) {
      database.inTransaction(() => {
        database.run(
          "INSERT INTO saves (player, slot, data, saved_at, spare, save_id) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (player, slot) DO UPDATE SET data = excluded.data, saved_at = excluded.saved_at, spare = excluded.spare, save_id = excluded.save_id",
          player,
          slot,
          data,
          now,
          JSON.stringify(spare),
          saveId,
        );
        // an unchanged name writes no row
        database.run(
          "INSERT INTO save_names (player, name) VALUES (?, ?) ON CONFLICT (player) DO UPDATE SET name = excluded.name WHERE name <> excluded.name",
          player,
          name,
        );
      });
    },
    *slotSaves(slot) {
      const rows = database.each(
        "SELECT saves.player, saves.data, saves.saved_at, save_names.name FROM saves LEFT JOIN save_names ON save_names.player = saves.player WHERE saves.slot = ?",
        slot,
      );
      for (const row of rows)
        yield { player: String(row.player), name: String(row.name ?? ""), data: String(row.data), savedAt: Number(row.saved_at) };
    },
  };
}
