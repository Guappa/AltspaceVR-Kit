import { rulesProblem } from "../core/keeper.ts";
import { MIN_SECRET_LENGTH, usableSecret } from "../core/nonces.ts";
import { exactOrigin } from "../core/origin.ts";
import { REFUSALS } from "../core/refusals.ts";
import { DEALS } from "../deals.ts";
import { GAMES } from "../games.ts";
import { LEDGER } from "../ledger.ts";
import { sideQuestKeys, signatureVerifier } from "../roleKeys.ts";
import { ACCESS } from "../world/access.ts";
import { ITEMS } from "../world/items.ts";
import { SAVES } from "../world/saves.ts";
import { STOPS } from "../world/stops.ts";
import { hopsWarning, startServer } from "./server.ts";

const DEFAULT_PORT = 3000;

function stop(problem: string): never {
  console.error(`Score server: ${problem}`);
  process.exit(1);
}

function setting(name: string): string {
  const value = process.env[name];
  if (value) return value;
  stop(
    `${name} is not set. Set WORLD_ID (the world's id), WORLD_ORIGIN (the world's page origin, https://<address>.<world host>) and NONCE_SECRET (${MIN_SECRET_LENGTH} or more random characters) in the app's environment, then start it again.`,
  );
}

const nonceSecret = process.env.NONCE_SECRET;
if (!usableSecret(nonceSecret)) stop(REFUSALS["secret-unset"].detail);
const trustedHops = Number(process.env.TRUSTED_HOPS ?? 1);
if (!Number.isInteger(trustedHops) || trustedHops < 1)
  stop(`TRUSTED_HOPS is "${process.env.TRUSTED_HOPS}"; set it to the number of proxies in front of the server (1 for one reverse proxy), or leave it unset.`);
const trustProxy = process.env.TRUST_PROXY === "1";
const hopsRisk = hopsWarning(trustProxy, trustedHops);
if (hopsRisk) console.warn(`Score server: ${hopsRisk}`);
const problem = rulesProblem({ games: GAMES, ledger: LEDGER, deals: DEALS, saves: SAVES, access: ACCESS, items: ITEMS, stops: STOPS });
if (problem) stop(`${problem}. Fix src/games.ts, src/ledger.ts, src/deals.ts, src/world/saves.ts, src/world/access.ts, src/world/items.ts or src/world/stops.ts, then start it again.`);

const running = await startServer({
  worldId: setting("WORLD_ID"),
  worldOrigin: exactOrigin(setting("WORLD_ORIGIN")) ?? stop(REFUSALS["origin-unset"].detail),
  nonceSecret,
  games: GAMES,
  ledger: LEDGER,
  deals: DEALS,
  saves: SAVES,
  access: ACCESS,
  items: ITEMS,
  stops: STOPS,
  accessAdminSecret: process.env.ACCESS_ADMIN_SECRET || undefined,
  backupSecret: process.env.BACKUP_SECRET || undefined,
  verifySignature: signatureVerifier(sideQuestKeys()),
  dataDir: process.env.DATA_DIR ?? "data",
  port: Number(process.env.PORT ?? DEFAULT_PORT),
  host: process.env.HOST || undefined,
  trustProxy,
  trustedHops,
});
console.log(`Score server: listening at ${running.url}`);
