import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { type BackupServer, readServer, runScript, serverFile, serverFolder, serverName } from "./backupServer.ts";

const SERVER_FOLDER = path.join(import.meta.dirname, "..");
const WRANGLER = path.join(SERVER_FOLDER, "node_modules", "wrangler", "bin", "wrangler.js");
const USAGE = "Say where the server is: npm run set-backup-secret -- --url https://<name>.<account>.workers.dev";

await runScript(async () => {
  const { values } = parseArgs({ options: { url: { type: "string" }, replace: { type: "boolean" }, "by-hand": { type: "boolean" } } });
  const name = serverName();
  const folder = serverFolder(name);
  const file = serverFile(folder);
  const known = readServer(folder);
  const url = values.url ?? known?.url;
  if (!url || !/^https?:\/\//.test(url)) throw new Error(USAGE);
  if (known && new URL(known.url).origin !== new URL(url).origin)
    throw new Error(
      `${file} is for the server at ${known.url}, so another world on this computer may use the name "${name}". Set SCORE_SERVER_NAME to a name of this world's own for every backup command, or move that file away if the server's address changed.`,
    );
  if (known && !values.replace)
    throw new Error(`This computer already has a backup secret (${file}). Add --replace to give the server and this computer a new one.`);
  const server: BackupServer = { url, secret: randomBytes(32).toString("hex") };
  fs.mkdirSync(folder, { recursive: true, mode: 0o700 });
  // written before the server gets it, so a failure in between never leaves the server with a secret nobody holds
  const pending = `${file}.new`;
  fs.writeFileSync(pending, JSON.stringify(server), { mode: 0o600 });
  if (!values["by-hand"]) {
    const { status } = spawnSync(process.execPath, [WRANGLER, "secret", "put", "BACKUP_SECRET"], {
      cwd: SERVER_FOLDER,
      input: server.secret,
      stdio: ["pipe", "inherit", "inherit"],
    });
    if (status !== 0)
      throw new Error(`Cloudflare didn't confirm the new secret; it is kept in ${pending}. Run "npm install" and "npx wrangler login", then run this again.`);
  }
  fs.renameSync(pending, file);
  console.log(
    values["by-hand"]
      ? `The new secret is in ${file}. Copy it into the server's environment as BACKUP_SECRET yourself, then restart the server.`
      : `The server has a new backup secret, kept in ${file}.`,
  );
});
