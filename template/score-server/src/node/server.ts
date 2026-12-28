import { mkdirSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { sqlAccess } from "../core/accessStore.ts";
import { addressKey } from "../core/addresses.ts";
import { sqlBackup } from "../core/backupStore.ts";
import { sqlDeals } from "../core/dealStore.ts";
import { sqlItems } from "../core/itemStore.ts";
import { type KeeperSetup, refusalResponse, scoreKeeper } from "../core/keeper.ts";
import { sqlLedger } from "../core/ledgerStore.ts";
import { nonceBook } from "../core/nonces.ts";
import { refuse } from "../core/refusals.ts";
import { type BucketLimits, bucketLimiter } from "../core/rateLimit.ts";
import { MOST_BODY_BYTES } from "../core/requests.ts";
import { sqlStops } from "../core/stops.ts";
import { type SqlDatabase, sqlSpentNonces, sqlStore } from "../core/store.ts";

export interface NodeLimits extends BucketLimits {
  // the most a request may take to arrive whole, so a slow body can't hold a connection open
  requestTimeoutMs: number;
}

export const NODE_LIMITS: NodeLimits = { burst: 60, perSecond: 2, mostCallers: 10_000, requestTimeoutMs: 15_000 };
const MOST_HEADERS_MS = 10_000;
// Node checks those timeouts on this interval, 30 s by default, which would let a slow body outstay its limit
const TIMEOUT_CHECKS_PER_LIMIT = 3;

export interface NodeServerOptions
  extends Pick<KeeperSetup, 
    "worldId" | "worldOrigin" | "games" | "ledger" | "deals" | "saves" | "access" | "items" | "stops" | "accessAdminSecret" | "backupSecret" | "verifySignature" | "randomBelow" | "now" | "playerLimits"
  > {
  // a folder that outlives a restart; the runs, boards and saves live in one SQLite file there
  dataDir: string;
  port: number;
  // the interface it listens on; behind a proxy on the same machine loopback, so only the proxy reaches it, otherwise all
  host?: string;
  // signs and checks nonces; at least 32 characters, from the host's environment
  nonceSecret: string;
  // behind a reverse proxy every request comes from the proxy, so the address is the one it adds to X-Forwarded-For
  trustProxy?: boolean;
  // the proxies in front of the server, each adding one entry to X-Forwarded-For; 1 unless a CDN sits before the proxy
  trustedHops?: number;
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
    each: (query, ...values) => database.prepare(query).iterate(...values),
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
  const body = incoming.method === "POST" ? new Uint8Array(await bodyOf(incoming)) : null;
  return new Request(url, { method: incoming.method, headers, body });
}

const LOOPBACK = "127.0.0.1";
// loopback and private ranges, where a proxy sits; a request straight from the internet never names its own address
const NEARBY = /^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|::1$|f[cd][0-9a-f]{2}:)/i;

// The caller's address: the entry the nearest trusted proxy added, counted from the right, or the socket's own.
export function callerAddress(forwarded: string | undefined, peer: string, trustedHops: number): string {
  const unmapped = peer.replace(/^::ffff:(?=\d+\.)/i, "");
  if (trustedHops < 1 || forwarded === undefined || !NEARBY.test(unmapped)) return peer;
  const entries = forwarded.split(",").map((entry) => entry.trim());
  return (entries.length >= trustedHops ? entries[entries.length - trustedHops] : undefined) || peer;
}

// each entry past the nearest proxy's is the earlier proxy's word, so a caller reaching the nearest one directly writes it
export function hopsWarning(trustProxy: boolean, trustedHops: number): string | null {
  if (!trustProxy || trustedHops <= 1) return null;
  return `TRUSTED_HOPS is ${trustedHops}, so the per-address limit takes the caller's address from an X-Forwarded-For entry a farther proxy wrote. A caller that reaches the proxy next to this server directly can write that entry itself and spread its requests over made-up addresses. Keep it above 1 only where that proxy accepts traffic solely from the one in front of it (for example a CDN, with the origin locked to the CDN); for one proxy on the same machine, leave TRUSTED_HOPS unset.`;
}

// a proxy on the same machine reaches the server on loopback, so nothing else can reach it and name its own address
export const listenHost = (options: Pick<NodeServerOptions, "host" | "trustProxy">): string | undefined =>
  options.host ?? (options.trustProxy ? LOOPBACK : undefined);

async function send(response: Response, outgoing: ServerResponse): Promise<void> {
  outgoing.writeHead(response.status, Object.fromEntries(response.headers));
  outgoing.end(Buffer.from(await response.arrayBuffer()));
}

// Runs, boards, saves, credits, deals, access lists, items, stop counts and spent nonces go to disk, so a sleeping app wakes with them and takes no token twice.
export async function startServer(options: NodeServerOptions): Promise<RunningServer> {
  mkdirSync(options.dataDir, { recursive: true });
  const database = new DatabaseSync(path.join(options.dataDir, "scores.sqlite"));
  const sql = fileSql(database);
  const nonces = nonceBook(options.nonceSecret, sqlSpentNonces(sql));
  const handle = scoreKeeper({ ...options, store: sqlStore(sql), ledgerStore: sqlLedger(sql), dealStore: sqlDeals(sql), accessStore: sqlAccess(sql), itemStore: sqlItems(sql), stopStore: sqlStops(sql), backups: sqlBackup(sql), nonces });
  const limits = { ...NODE_LIMITS, ...options.limits };
  const allow = bucketLimiter(limits);
  const trustedHops = options.trustProxy ? (options.trustedHops ?? 1) : 0;
  const respond = async (incoming: IncomingMessage): Promise<Response> => {
    const forwarded = incoming.headers["x-forwarded-for"];
    const caller = callerAddress(typeof forwarded === "string" ? forwarded : undefined, incoming.socket.remoteAddress ?? "", trustedHops);
    const refusal =
      incoming.method !== "POST" && incoming.method !== "OPTIONS"
        ? refuse("no-such-route")
        : allow(addressKey(caller), Date.now())
          ? null
          : refuse("rate-limited");
    if (!refusal) return handle(await toRequest(incoming));
    incoming.resume();
    return refusalResponse(options.worldOrigin, refusal);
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
  const host = listenHost(options);
  await new Promise<void>((resolve) => server.listen(options.port, host, resolve));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://${host === LOOPBACK ? LOOPBACK : "localhost"}:${port}`,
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
