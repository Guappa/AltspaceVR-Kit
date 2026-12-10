import { mkdirSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { sqlDeals } from "../core/dealStore.ts";
import { type KeeperSetup, refusalResponse, scoreKeeper } from "../core/keeper.ts";
import { sqlLedger } from "../core/ledgerStore.ts";
import { nonceBook } from "../core/nonces.ts";
import { refuse } from "../core/refusals.ts";
import { MOST_BODY_BYTES } from "../core/requests.ts";
import { type SqlDatabase, sqlSpentNonces, sqlStore } from "../core/store.ts";
import { type BucketLimits, addressLimiter } from "./addressLimit.ts";

export interface NodeLimits extends BucketLimits {
  // the most a request may take to arrive whole, so a slow body can't hold a connection open
  requestTimeoutMs: number;
}

export const NODE_LIMITS: NodeLimits = { burst: 60, perSecond: 2, mostAddresses: 10_000, requestTimeoutMs: 15_000 };
const MOST_HEADERS_MS = 10_000;
// Node checks those timeouts on this interval, 30 s by default, which would let a slow body outstay its limit
const TIMEOUT_CHECKS_PER_LIMIT = 3;

export interface NodeServerOptions
  extends Pick<KeeperSetup, "worldId" | "worldOrigin" | "games" | "ledger" | "deals" | "verifySignature" | "randomBelow" | "now"> {
  // a folder that outlives a restart; the runs, boards and saves live in one SQLite file there
  dataDir: string;
  port: number;
  // signs and checks nonces; at least 32 characters, from the host's environment
  nonceSecret: string;
  // behind a reverse proxy every request comes from the proxy, so the address is the one it adds to X-Forwarded-For
  trustProxy?: boolean;
  limits?: Partial<NodeLimits>;
}

export interface RunningServer {
  url: string;
  close(): Promise<void>;
}

export function fileSql(database: DatabaseSync): SqlDatabase {
  return {
    run: (query, ...values) => void database.prepare(query).run(...values),
    rows: (query, ...values) => database.prepare(query).all(...values),
    inTransaction(work) {
      database.exec("BEGIN IMMEDIATE");
      try {
        work();
        database.exec("COMMIT");
      } catch (error) {
        database.exec("ROLLBACK");
        throw error;
      }
    },
  };
}

// keeps a body only to just past the cap, enough for the keeper to refuse it, and drains the rest so the connection stays usable
async function bodyOf(incoming: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let length = 0;
  for await (const chunk of incoming as AsyncIterable<Buffer>) {
    if (length <= MOST_BODY_BYTES) chunks.push(chunk);
    length += chunk.length;
  }
  return Buffer.concat(chunks);
}

async function toRequest(incoming: IncomingMessage): Promise<Request> {
  const url = `http://localhost${incoming.url ?? "/"}`;
  const headers = new Headers();
  for (const [name, value] of Object.entries(incoming.headers)) if (typeof value === "string") headers.set(name, value);
  const reads = incoming.method !== "GET" && incoming.method !== "HEAD" && incoming.method !== "OPTIONS";
  return new Request(url, { method: incoming.method, headers, body: reads ? new Uint8Array(await bodyOf(incoming)) : null });
}

function addressOf(incoming: IncomingMessage, trustProxy: boolean): string {
  const forwarded = incoming.headers["x-forwarded-for"];
  const proxied = trustProxy && typeof forwarded === "string" ? forwarded.split(",").at(-1)?.trim() : undefined;
  return proxied || incoming.socket.remoteAddress || "";
}

async function send(response: Response, outgoing: ServerResponse): Promise<void> {
  outgoing.writeHead(response.status, Object.fromEntries(response.headers));
  outgoing.end(Buffer.from(await response.arrayBuffer()));
}

// Runs, boards, saves, credits, deals and spent nonces go to disk, so a sleeping app wakes with them and takes no token twice.
export async function startServer(options: NodeServerOptions): Promise<RunningServer> {
  mkdirSync(options.dataDir, { recursive: true });
  const database = new DatabaseSync(path.join(options.dataDir, "scores.sqlite"));
  const sql = fileSql(database);
  const nonces = nonceBook(options.nonceSecret, sqlSpentNonces(sql));
  const handle = scoreKeeper({ ...options, store: sqlStore(sql), ledgerStore: sqlLedger(sql), dealStore: sqlDeals(sql), nonces });
  const limits = { ...NODE_LIMITS, ...options.limits };
  const allow = addressLimiter(limits);
  const respond = async (incoming: IncomingMessage): Promise<Response> => {
    if (incoming.method !== "POST" || allow(addressOf(incoming, options.trustProxy ?? false), Date.now()))
      return handle(await toRequest(incoming));
    incoming.resume();
    return refusalResponse(options.worldOrigin, refuse("rate-limited"));
  };
  const server = createServer(
    {
      requestTimeout: limits.requestTimeoutMs,
      headersTimeout: Math.min(MOST_HEADERS_MS, limits.requestTimeoutMs),
      connectionsCheckingInterval: limits.requestTimeoutMs / TIMEOUT_CHECKS_PER_LIMIT,
    },
    (incoming, outgoing) => {
      respond(incoming)
        .then((response) => send(response, outgoing))
        .catch((error: unknown) => {
          // a client that hung up or timed out mid-body is no server fault
          if (!incoming.destroyed) console.error(error);
          outgoing.destroy();
        });
    },
  );
  await new Promise<void>((resolve) => server.listen(options.port, resolve));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://localhost:${port}`,
    close: () =>
      new Promise((resolve, reject) =>
        server.close((error) => {
          database.close();
          if (error) reject(error);
          else resolve();
        }),
      ),
  };
}
