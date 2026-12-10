import type { BoardEntry } from "./board.ts";
import type { PlayerRecord } from "./runs.ts";

// The few calls both hosts' SQLite give alike; every call is synchronous, so a request's reads and writes never interleave.
export interface SqlDatabase {
  run(query: string, ...values: Array<string | number>): void;
  rows(query: string, ...values: Array<string | number>): Array<Record<string, unknown>>;
  inTransaction(work: () => void): void;
}

export interface ScoreStore {
  record(game: string, player: string): PlayerRecord | null;
  board(game: string): BoardEntry[];
  // the record and the board land together or not at all, so a restart never finds a run counted on one and not the other
  keepRun(game: string, player: string, record: PlayerRecord, board: readonly BoardEntry[] | null): void;
  loadSave(player: string, slot: string): string | null;
  keepSave(player: string, slot: string, data: string, now: number): void;
}

const SCHEMA = [
  "CREATE TABLE IF NOT EXISTS players (game TEXT NOT NULL, player TEXT NOT NULL, record TEXT NOT NULL, PRIMARY KEY (game, player))",
  "CREATE TABLE IF NOT EXISTS boards (game TEXT PRIMARY KEY, entries TEXT NOT NULL)",
  "CREATE TABLE IF NOT EXISTS saves (player TEXT NOT NULL, slot TEXT NOT NULL, data TEXT NOT NULL, saved_at INTEGER NOT NULL, PRIMARY KEY (player, slot))",
];

const firstText = (rows: Array<Record<string, unknown>>, column: string): string | null => {
  const value = rows[0]?.[column];
  return typeof value === "string" ? value : null;
};

export function sqlStore(database: SqlDatabase): ScoreStore {
  for (const statement of SCHEMA) database.run(statement);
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
      return firstText(database.rows("SELECT data FROM saves WHERE player = ? AND slot = ?", player, slot), "data");
    },
    keepSave(player, slot, data, now) {
      database.run(
        "INSERT INTO saves (player, slot, data, saved_at) VALUES (?, ?, ?, ?) ON CONFLICT (player, slot) DO UPDATE SET data = excluded.data, saved_at = excluded.saved_at",
        player,
        slot,
        data,
        now,
      );
    },
  };
}
