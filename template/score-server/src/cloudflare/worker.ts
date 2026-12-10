import { DurableObject } from "cloudflare:workers";
import { scoreKeeper } from "../core/keeper.ts";
import { nonceBook } from "../core/nonces.ts";
import { type SqlDatabase, sqlStore } from "../core/store.ts";
import { GAMES } from "../games.ts";
import { sideQuestKeys, signatureVerifier } from "../roleKeys.ts";

interface Env {
  WORLD_ID: string;
  WORLD_ADDRESS: string;
  SCORE_KEEPER: DurableObjectNamespace<ScoreKeeper>;
}

function durableSql(storage: DurableObjectStorage): SqlDatabase {
  return {
    run: (query, ...values) => void storage.sql.exec(query, ...values),
    rows: (query, ...values) => storage.sql.exec(query, ...values).toArray(),
    inTransaction: (work) => storage.transactionSync(work),
  };
}

export class ScoreKeeper extends DurableObject<Env> {
  private readonly handle: (request: Request) => Promise<Response>;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.handle = scoreKeeper({
      worldId: env.WORLD_ID,
      worldAddress: env.WORLD_ADDRESS,
      games: GAMES,
      store: sqlStore(durableSql(ctx.storage)),
      nonces: nonceBook(),
      verifySignature: signatureVerifier(sideQuestKeys()),
    });
  }

  override fetch(request: Request): Promise<Response> {
    return this.handle(request);
  }
}

export default {
  // one Durable Object takes the world's every request in turn, so a nonce is spent once and no two runs race a bound
  fetch: (request, env) => env.SCORE_KEEPER.get(env.SCORE_KEEPER.idFromName("world")).fetch(request),
} satisfies ExportedHandler<Env>;
