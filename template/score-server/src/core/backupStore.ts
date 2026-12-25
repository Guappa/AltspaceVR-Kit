import type { SqlDatabase } from "./store.ts";

export interface BackupPage {
  rows: Array<Record<string, unknown>>;
  // where the next page starts, null after the last
  next: number | null;
}

export interface BackupStore {
  tables(): string[];
  page(table: string, after: number): BackupPage;
}

// a hundred saves at their cap stay far inside a Worker's memory
export const BACKUP_PAGE_ROWS = 100;
// spent nonces run out within minutes, so a copy of them is worth nothing
const LEFT_OUT = "spent_nonces";

export const sqlBackup = (database: SqlDatabase): BackupStore => ({
  tables: () =>
    database
      .rows(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' AND name <> ? ORDER BY name",
        LEFT_OUT,
      )
      .map((row) => String(row.name)),
  page(table, after) {
    const found = database.rows(
      `SELECT rowid AS backup_row, * FROM "${table}" WHERE rowid > ? ORDER BY rowid LIMIT ?`,
      after,
      BACKUP_PAGE_ROWS,
    );
    const next = found.length === BACKUP_PAGE_ROWS ? Number(found.at(-1)?.backup_row) : null;
    return { rows: found.map(({ backup_row: _row, ...row }) => row), next };
  },
});
