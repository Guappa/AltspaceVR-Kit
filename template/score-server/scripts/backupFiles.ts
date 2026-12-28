import fs from "node:fs";
import path from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";
import type { BackupPage } from "../src/core/backupStore.ts";
import type { AskServer } from "./backupServer.ts";

export interface BackedUpSave {
  player: string;
  slot: string;
  data: string;
  saved_at: number;
  spare: string;
  // absent from a backup made before saves had ids
  save_id?: string;
}

export interface Backup {
  exportedAt: number;
  tables: { saves: BackedUpSave[]; save_names: Array<{ player: string; name: string }> } & Record<string, unknown[]>;
}

export interface KeptBackup {
  file: string;
  backup: Backup;
}

const SUFFIX = ".json.gz";
const ROUTINE = "saves-";
// a copy taken as a restore starts holds the saves that needed fixing, so it is never picked as the newest backup
const SAFETY = "before-restore-";

export function readBackup(file: string): Backup {
  if (!fs.existsSync(file)) throw new Error(`There is no file ${file}. Check the path given to --from.`);
  const backup = JSON.parse(gunzipSync(fs.readFileSync(file)).toString("utf8")) as Backup;
  if (!Array.isArray(backup.tables?.saves) || !Array.isArray(backup.tables.save_names))
    throw new Error(`${file} isn't a copy of a score server. Pick another file with --from.`);
  return backup;
}

export function latestBackup(folder: string): string | null {
  if (!fs.existsSync(folder)) return null;
  const routine = fs.readdirSync(folder).filter((name) => name.startsWith(ROUTINE) && name.endsWith(SUFFIX));
  const newest = routine.sort().at(-1);
  return newest ? path.join(folder, newest) : null;
}

async function exportAll(ask: AskServer): Promise<Backup> {
  const { tables, now } = await ask<{ tables: string[]; now: number }>("/backup/tables");
  const exported: Record<string, unknown[]> = {};
  for (const table of tables) {
    const rows: unknown[] = [];
    for (let after: number | null = 0; after !== null; ) {
      const page: BackupPage = await ask<BackupPage>("/backup/export", { table, after });
      rows.push(...page.rows);
      after = page.next;
    }
    exported[table] = rows;
  }
  return { exportedAt: now, tables: exported as Backup["tables"] };
}

function keep(folder: string, prefix: string, exported: Backup): KeptBackup {
  fs.mkdirSync(folder, { recursive: true, mode: 0o700 });
  const file = path.join(folder, `${prefix}${new Date(exported.exportedAt).toISOString().replaceAll(":", "-")}${SUFFIX}`);
  const unchecked = `${file}.part`;
  fs.writeFileSync(unchecked, gzipSync(JSON.stringify(exported)), { mode: 0o600 });
  const backup = readBackup(unchecked);
  fs.renameSync(unchecked, file);
  return { file, backup };
}

// Fails when saves have gone missing since the last backup, since nothing in the server deletes one.
export async function takeBackup(folder: string, ask: AskServer): Promise<KeptBackup> {
  const last = latestBackup(folder);
  const before = last ? readBackup(last).tables.saves.length : 0;
  const exported = await exportAll(ask);
  const count = exported.tables.saves.length;
  if (count < before)
    throw new Error(
      `The server holds ${count} saves and the last backup ${before}, so some have gone missing; this copy wasn't kept. Check that the server's name and address are still the same before deploying. To put them back: npm run restore -- --everyone.`,
    );
  return keep(folder, ROUTINE, exported);
}

export const takeSafetyCopy = async (folder: string, ask: AskServer): Promise<KeptBackup> =>
  keep(folder, SAFETY, await exportAll(ask));
