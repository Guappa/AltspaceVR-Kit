import type { CountedStops } from "../src/core/stops.ts";
import { askServer, readServer, runScript, serverFolder, serverName } from "./backupServer.ts";
import { stopReport } from "./stopReport.ts";

await runScript(async () => {
  const server = readServer(serverFolder(serverName()));
  if (!server)
    throw new Error('This computer has no secret for this server. Set it up with "npm run set-backup-secret" (README, Backups and restores).');
  const { editions } = await askServer(server)<{ editions: CountedStops[] }>("/stops/read");
  const lines = stopReport(editions);
  console.log(lines.length > 0 ? lines.join("\n") : "Nothing is counted yet. Check that src/world/stops.ts lists steps and that the page calls reached.");
});
