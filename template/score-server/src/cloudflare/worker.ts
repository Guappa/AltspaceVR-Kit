import { DurableObject } from "cloudflare:workers";
import { sqlAccess } from "../core/accessStore.ts";
import { addressKey } from "../core/addresses.ts";
import { sqlBackup } from "../core/backupStore.ts";
import { sqlDeals } from "../core/dealStore.ts";
import { sqlItems } from "../core/itemStore.ts";
import { declaredLengthRefusal, refusalResponse, scoreKeeper } from "../core/keeper.ts";
import { sqlLedger } from "../core/ledgerStore.ts";
import { nonceBook, usableSecret } from "../core/nonces.ts";
import { exactOrigin } from "../core/origin.ts";
import { REFUSALS, refuse } from "../core/refusals.ts";
import { sqlStops } from "../core/stops.ts";
import { type SqlDatabase, sqlSpentNonces, sqlStore } from "../core/store.ts";
import { DEALS } from "../deals.ts";
import { GAMES } from "../games.ts";
import { LEDGER } from "../ledger.ts";
import { sideQuestKeys, signatureVerifier } from "../roleKeys.ts";
import { ACCESS } from "../world/access.ts";
import { ITEMS } from "../world/items.ts";
import { SAVES } from "../world/saves.ts";
import { STOPS } from "../world/stops.ts";

interface Env {
  WORLD_ID: string;
  WORLD_ORIGIN: string;
  // a Worker secret: `npx wrangler secret put NONCE_SECRET`
  NONCE_SECRET?: string;
  // a Worker secret, only for a world whose access lists an admin or a webhook fills: `npx wrangler secret put ACCESS_ADMIN_SECRET`
  ACCESS_ADMIN_SECRET?: string;
  // a Worker secret, only for backups and restores: `npm run set-backup-secret`
  BACKUP_SECRET?: string;
  SCORE_KEEPER: DurableObjectNamespace<ScoreKeeper>;
  ADDRESS_LIMIT: RateLimit;
}

function durableSql(storage: DurableObjectStorage): SqlDatabase {
  return {
    run: (query, ...values) => void storage.sql.exec(query, ...values),
    rows: (query, ...values) => storage.sql.exec(query, ...values).toArray(),
    each: (query, ...values) => storage.sql.exec(query, ...values),
    inTransaction: (work) => storage.transactionSync(work),
  };
}

export class ScoreKeeper extends DurableObject<Env> {
  private readonly handle: (request: Request) => Promise<Response>;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    const secret = env.NONCE_SECRET;
    const origin = exactOrigin(env.WORLD_ORIGIN);
    const database = durableSql(ctx.storage);
    this.handle = !origin
      ? async () => Response.json(refuse("origin-unset"), { status: REFUSALS["origin-unset"].status })
      : usableSecret(secret)
      ? scoreKeeper({
          worldId: env.WORLD_ID,
          worldOrigin: origin,
          games: GAMES,
          store: sqlStore(database),
          ledger: LEDGER,
          ledgerStore: sqlLedger(database),
          deals: DEALS,
          dealStore: sqlDeals(database),
          saves: SAVES,
          access: ACCESS,
          accessStore: sqlAccess(database),
          items: ITEMS,
          itemStore: sqlItems(database),
          stops: STOPS,
          stopStore: sqlStops(database),
          accessAdminSecret: env.ACCESS_ADMIN_SECRET,
          backups: sqlBackup(database),
          backupSecret: env.BACKUP_SECRET,
          nonces: nonceBook(secret, sqlSpentNonces(database)),
          verifySignature: signatureVerifier(sideQuestKeys()),
        })
      : async () => refusalResponse(origin, refuse("secret-unset"));
  }

  override fetch(request: Request): Promise<Response> {
    return this.handle(request);
  }
}

// Turned away here, before the Durable Object: a method the server never serves, a flood from one address, and a body
// with no length or too long one.
async function screen(request: Request, env: Env): Promise<Response | null> {
  const origin = exactOrigin(env.WORLD_ORIGIN);
  if (!origin) return Response.json(refuse("origin-unset"), { status: REFUSALS["origin-unset"].status });
  if (request.method !== "POST" && request.method !== "OPTIONS") return refusalResponse(origin, refuse("no-such-route"));
  const { success } = await env.ADDRESS_LIMIT.limit({ key: addressKey(request.headers.get("CF-Connecting-IP") ?? "") });
  if (!success) return refusalResponse(origin, refuse("rate-limited"));
  if (request.method === "OPTIONS") return null;
  const unread = declaredLengthRefusal(request);
  return unread ? refusalResponse(origin, unread) : null;
}

export default {
  // one Durable Object takes the world's every request in turn, so a nonce is spent once and no two runs race a bound
  fetch: async (request, env) =>
    (await screen(request, env)) ?? env.SCORE_KEEPER.get(env.SCORE_KEEPER.idFromName("world")).fetch(request),
} satisfies ExportedHandler<Env>;
