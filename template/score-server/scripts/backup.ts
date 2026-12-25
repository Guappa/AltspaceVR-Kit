import { parseArgs } from "node:util";
import { takeBackup } from "./backupFiles.ts";
import { askServer, readServer, runScript, ServerRefusal, serverFolder, serverName } from "./backupServer.ts";

const { values } = parseArgs({ options: { "before-deploy": { type: "boolean" } } });

await runScript(async () => {
  const folder = serverFolder(serverName());
  const server = readServer(folder);
  if (!server) {
    const problem = 'No backup taken: this computer has no backup secret for this server. Set it up with "npm run set-backup-secret" (README, Backups and restores).';
    if (!values["before-deploy"]) throw new Error(problem);
    console.warn(problem);
    return;
  }
  try {
    const { file, backup } = await takeBackup(folder, askServer(server));
    console.log(`Backed up ${backup.tables.saves.length} saves to ${file}`);
  } catch (error) {
    // the deploy it stands before is the one that brings the routes
    if (!values["before-deploy"] || !(error instanceof ServerRefusal && error.code === "no-such-route")) throw error;
    console.warn("No backup taken: the live server is older than its backup routes. This deploy adds them; run npm run backup after it.");
  }
});
