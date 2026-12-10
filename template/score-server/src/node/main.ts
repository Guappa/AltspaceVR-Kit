import { rulesProblem } from "../core/keeper.ts";
import { MIN_SECRET_LENGTH, usableSecret } from "../core/nonces.ts";
import { exactOrigin } from "../core/origin.ts";
import { REFUSALS } from "../core/refusals.ts";
import { DEALS } from "../deals.ts";
import { GAMES } from "../games.ts";
import { LEDGER } from "../ledger.ts";
import { sideQuestKeys, signatureVerifier } from "../roleKeys.ts";
import { startServer } from "./server.ts";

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
const problem = rulesProblem({ ledger: LEDGER, deals: DEALS });
if (problem) stop(`${problem}. Fix src/ledger.ts or src/deals.ts, then start it again.`);

const running = await startServer({
  worldId: setting("WORLD_ID"),
  worldOrigin: exactOrigin(setting("WORLD_ORIGIN")) ?? stop(REFUSALS["origin-unset"].detail),
  nonceSecret,
  games: GAMES,
  ledger: LEDGER,
  deals: DEALS,
  verifySignature: signatureVerifier(sideQuestKeys()),
  dataDir: process.env.DATA_DIR ?? "data",
  port: Number(process.env.PORT ?? DEFAULT_PORT),
  trustProxy: process.env.TRUST_PROXY === "1",
});
console.log(`Score server: listening at ${running.url}`);
