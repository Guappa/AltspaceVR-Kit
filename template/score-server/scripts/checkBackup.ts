import path from "node:path";
import { parseArgs } from "node:util";
import { fileURLToPath } from "node:url";
import { checkedSave, parsedOrNull, type SaveDefinitions } from "../src/core/saves.ts";
import { isRefused } from "../src/core/refusals.ts";
import { SAVES } from "../src/world/saves.ts";
import { type BackedUpSave, type Backup, latestBackup, readBackup } from "./backupFiles.ts";
import { runScript, serverFolder, serverName } from "./backupServer.ts";

const NEXT_SAVE_MS = 60_000;

function problemWith(save: BackedUpSave, saves: SaveDefinitions): string | null {
  const parsed = parsedOrNull(save.data);
  if (parsed === null && save.data !== "null") return "isn't valid JSON";
  const held = { data: save.data, savedAt: save.saved_at, spare: JSON.parse(save.spare) as Record<string, number> };
  const nextAt = save.saved_at + NEXT_SAVE_MS;
  try {
    const checked = checkedSave(saves, save.slot, held, save.data, nextAt);
    if (isRefused(checked)) return `would be refused when it saves again: ${checked.reason ?? checked.refused}`;
    for (const [board, score] of Object.entries(saves[save.slot]?.boards ?? {})) {
      const scored = score(parsed, save.saved_at, nextAt);
      if (scored !== null && !Number.isFinite(scored)) return `gets no usable score on board "${board}"`;
    }
    return null;
  } catch (error) {
    return `breaks the build's rules: ${error instanceof Error ? error.message : error}`;
  }
}

// How many saves each problem hits, with nothing that names a player.
export function backupProblems(backup: Backup, saves: SaveDefinitions): Map<string, number> {
  const problems = new Map<string, number>();
  for (const save of backup.tables.saves) {
    const problem = problemWith(save, saves);
    if (problem) problems.set(`slot ${save.slot} ${problem}`, (problems.get(`slot ${save.slot} ${problem}`) ?? 0) + 1);
  }
  return problems;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  await runScript(async () => {
    const { values } = parseArgs({ options: { from: { type: "string" } } });
    const file = values.from ?? latestBackup(serverFolder(serverName()));
    if (!file) throw new Error('There is no backup on this computer yet. Run "npm run backup" to make one, or give a file with --from.');
    const backup = readBackup(file);
    const problems = backupProblems(backup, SAVES);
    for (const [problem, count] of problems) console.log(`${count} save(s): ${problem}`);
    const broken = [...problems.values()].reduce((sum, count) => sum + count, 0);
    console.log(`${backup.tables.saves.length - broken} of ${backup.tables.saves.length} saves in ${file} save again under this build's rules.`);
    if (broken > 0) process.exitCode = 1;
  });
