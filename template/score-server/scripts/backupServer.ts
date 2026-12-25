import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export interface BackupServer {
  url: string;
  secret: string;
}

const WRANGLER_NAME = /^\s*"name":\s*"([^"]+)"/m;
const SECONDS_BETWEEN_TRIES = 15;
const MOST_TRIES = 6;

// The world's own Worker name, or SCORE_SERVER_NAME for a server that isn't on Cloudflare.
export function serverName(): string {
  const settings = fs.readFileSync(path.join(import.meta.dirname, "..", "wrangler.jsonc"), "utf8");
  const name = process.env.SCORE_SERVER_NAME ?? WRANGLER_NAME.exec(settings)?.[1];
  if (!name || !/^[\w-]+$/.test(name))
    throw new Error('No usable name for this server: set "name" in wrangler.jsonc, or SCORE_SERVER_NAME to letters, digits, - or _.');
  return name;
}

// outside the repo, so neither the secret nor the players' saves can be committed
export const serverFolder = (name: string): string =>
  path.join(process.env.SCORE_SERVERS_DIR ?? path.join(os.homedir(), ".score-servers"), name);

export const serverFile = (folder: string): string => path.join(folder, "server.json");

export function readServer(folder: string): BackupServer | null {
  const file = serverFile(folder);
  return fs.existsSync(file) ? (JSON.parse(fs.readFileSync(file, "utf8")) as BackupServer) : null;
}

export class ServerRefusal extends Error {
  readonly code: string;
  constructor(route: string, status: number, code: string, detail: string) {
    super(`${route} answered ${status} (${code}): ${detail}`);
    this.code = code;
  }
}

const pause = (seconds: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, seconds * 1000));

export type AskServer = <Answer>(route: string, body?: unknown) => Promise<Answer>;

export function askServer(server: BackupServer, wait: (seconds: number) => Promise<void> = pause): AskServer {
  const ask = async <Answer>(route: string, body: unknown, triesLeft: number): Promise<Answer> => {
    const response = await fetch(new URL(route, server.url), {
      method: "POST",
      headers: { Authorization: `Bearer ${server.secret}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }).catch((error: Error) => {
      throw new Error(`Could not reach ${server.url} (${error.message}). Check the address and this computer's internet connection, then try again.`);
    });
    const answer = (await response.json().catch(() => ({}))) as Record<string, unknown>;
    if (response.ok) return answer as Answer;
    const code = String(answer.refused ?? "unreadable-answer");
    if (code === "rate-limited" && triesLeft > 0) {
      await wait(SECONDS_BETWEEN_TRIES);
      return ask(route, body, triesLeft - 1);
    }
    throw new ServerRefusal(route, response.status, code, [answer.detail ?? "it isn't a score server's answer; check the address.", answer.field ?? ""].join(" ").trim());
  };
  return (route, body = {}) => ask(route, body, MOST_TRIES);
}

export async function runScript(work: () => Promise<void>): Promise<void> {
  try {
    await work();
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}
