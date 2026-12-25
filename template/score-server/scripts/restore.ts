import { parseArgs } from "node:util";
import { SAVE_CAP_BYTES } from "../src/core/requests.ts";
import { type Backup, latestBackup, readBackup, takeSafetyCopy } from "./backupFiles.ts";
import { askServer, readServer, runScript, serverFolder, serverName } from "./backupServer.ts";
import { type Chosen, chosenSaves, inBatches, savesToRestore } from "./restorePlan.ts";

const USAGE =
  'Say who to restore: npm run restore -- --player "<name or account id>" or -- --everyone. Add --from <file> for another backup than the newest, and --apply to do it.';

const described = (save: { data: string; saved_at: number } | undefined): string =>
  save ? `saved ${new Date(save.saved_at).toISOString()}, ${save.data.length} characters` : "no save";

function describe(backup: Backup, current: Backup, chosen: Chosen): void {
  const saves = chosenSaves(backup, chosen);
  console.log(`Backup from ${new Date(backup.exportedAt).toISOString()}: ${saves.length} save(s) to put back.`);
  if ("everyone" in chosen) {
    const inBackup = new Set(saves.map(({ player }) => player));
    const joined = new Set(current.tables.saves.map(({ player }) => player).filter((player) => !inBackup.has(player)));
    console.log(`${joined.size} player(s) who aren't in it keep what they have.`);
    return;
  }
  for (const save of saves) {
    const now = current.tables.saves.find(({ player, slot }) => player === save.player && slot === save.slot);
    console.log(`${save.player}, slot ${save.slot}\n  now:    ${described(now)}\n  backup: ${described(save)}`);
  }
}

await runScript(async () => {
  const { values } = parseArgs({
    options: { player: { type: "string" }, everyone: { type: "boolean" }, from: { type: "string" }, apply: { type: "boolean" } },
  });
  if (Boolean(values.player) === Boolean(values.everyone)) throw new Error(USAGE);
  const chosen: Chosen = values.player ? { player: values.player } : { everyone: true };
  const folder = serverFolder(serverName());
  const server = readServer(folder);
  if (!server) throw new Error('This computer has no backup secret for this server. Run "npm run set-backup-secret" first.');
  const file = values.from ?? latestBackup(folder);
  if (!file) throw new Error(`There is no backup in ${folder}. Give one with --from <file>.`);
  const backup = readBackup(file);
  const saves = savesToRestore(backup, chosen);
  if (saves.length === 0) throw new Error(`${file} holds no saves to put back. Pick another file with --from.`);
  const ask = askServer(server);
  const { file: safety, backup: current } = await takeSafetyCopy(folder, ask);
  console.log(`The saves as they are now are kept in ${safety}`);
  describe(backup, current, chosen);
  if (!values.apply) {
    console.log("Nothing changed. Add --apply to put these saves back.");
    return;
  }
  let restored = 0;
  for (const batch of inBatches(saves, SAVE_CAP_BYTES)) {
    restored += (await ask<{ restored: number }>("/backup/restore", { saves: batch })).restored;
    console.log(`Put back ${restored} of ${saves.length} save(s).`);
  }
  console.log(`To undo it, run the same command with --from "${safety}"`);
});
