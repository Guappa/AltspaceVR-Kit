import { mkdirSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { type KeeperSetup, scoreKeeper } from "../core/keeper.ts";
import { nonceBook } from "../core/nonces.ts";
import { MOST_BODY_BYTES } from "../core/requests.ts";
import { type SqlDatabase, sqlStore } from "../core/store.ts";

export interface NodeServerOptions extends Pick<KeeperSetup, "worldId" | "worldAddress" | "games" | "verifySignature"> {
  // a folder that outlives a restart; the runs, boards and saves live in one SQLite file there
  dataDir: string;
  port: number;
}

export interface RunningServer {
  url: string;
  close(): Promise<void>;
}

function fileSql(database: DatabaseSync): SqlDatabase {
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

async function send(response: Response, outgoing: ServerResponse): Promise<void> {
  outgoing.writeHead(response.status, Object.fromEntries(response.headers));
  outgoing.end(Buffer.from(await response.arrayBuffer()));
}

// Nonces stay in this one process's memory; runs, boards and saves go to disk, so a sleeping app wakes with them.
export async function startServer(options: NodeServerOptions): Promise<RunningServer> {
  mkdirSync(options.dataDir, { recursive: true });
  const database = new DatabaseSync(path.join(options.dataDir, "scores.sqlite"));
  const handle = scoreKeeper({ ...options, store: sqlStore(fileSql(database)), nonces: nonceBook() });
  const server = createServer((incoming, outgoing) => {
    toRequest(incoming)
      .then(handle)
      .then((response) => send(response, outgoing))
      .catch((error: unknown) => {
        console.error(error);
        outgoing.destroy();
      });
  });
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
