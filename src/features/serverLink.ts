import { errorCode } from "../sdk/errors.ts";
import { TEXT } from "../text.ts";

// refusals a fresh nonce and token fix: a slow request outlived its token, or a restarted server forgot the nonce
const FRESH_TOKEN_FIXES: ReadonlySet<string> = new Set(["token-expired", "nonce-unknown"]);
// neither fetch nor the app's token gives up by itself, and one that never answers would hold back every later save
export const SERVER_WAIT_MS = 30_000;

const PASSING_FAULTS: ReadonlySet<string> = new Set([
  "unreachable",
  "server-error",
  "server-fault",
  "rate-limited",
  "player-rate-limited",
  "keys-unreachable",
]);

export interface ServerLinkOptions {
  // the server's address, such as https://scores.example.com, with no path after it
  url: string;
  fetch?: typeof fetch;
}

export type ServerAnswer<Value> = { ok: true; value: Value } | { ok: false; reason: string; message: string };

export type Fields = Record<string, unknown>;
export type Failure = Extract<ServerAnswer<never>, { ok: false }>;

export interface ServerLink {
  // a request that proves nothing, such as asking for a nonce
  post(path: string, body: Fields): Promise<ServerAnswer<Fields>>;
  // a request carrying a role token made for a fresh nonce, read into a value or failed as unreadable
  read<Value>(path: string, fields: Fields, reader: (value: Fields) => Value | null): Promise<ServerAnswer<Value>>;
  // logs a failure once until a request succeeds or another failure comes
  warnOnce(answer: Failure): Failure;
}

export const failure = (reason: string, message: string): Failure => ({ ok: false, reason, message });

export const fieldsOf = (value: unknown): Fields | null =>
  typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Fields) : null;

export const mayPass = (answer: Failure): boolean => PASSING_FAULTS.has(answer.reason);

// Asks again after each wait while a fault may pass, for a request the server does only once however often it arrives.
export async function askedAgain<Value>(
  waits: readonly number[],
  ask: () => Promise<ServerAnswer<Value>>,
): Promise<ServerAnswer<Value>> {
  let answer = await ask();
  for (const wait of waits) {
    if (answer.ok || !mayPass(answer)) return answer;
    await new Promise((resolve) => setTimeout(resolve, wait));
    answer = await ask();
  }
  return answer;
}

async function answeredInTime<Value>(
  work: (signal: AbortSignal) => Promise<ServerAnswer<Value>>,
  late: Failure,
): Promise<ServerAnswer<Value>> {
  const limit = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const outOfTime = new Promise<Failure>((resolve) => {
    timer = setTimeout(() => {
      limit.abort();
      resolve(late);
    }, SERVER_WAIT_MS);
  });
  return Promise.race([work(limit.signal), outOfTime]).finally(() => clearTimeout(timer));
}

// A page's link to its world's own server: every request but a nonce proves the player with a fresh single-use role token.
export function serverLink(scene: Pick<BS.Scene, "GetRoleToken">, options: ServerLinkOptions): ServerLink {
  const send = options.fetch ?? fetch;
  let base = options.url;
  while (base.endsWith("/")) base = base.slice(0, -1);
  let lastWarned: string | null = null;

  const warnOnce = (answer: Failure): Failure => {
    if (answer.reason !== lastWarned) console.warn(answer.message);
    lastWarned = answer.reason;
    return answer;
  };

  const postWithin = async (path: string, body: Fields, signal: AbortSignal): Promise<ServerAnswer<Fields>> => {
    let response: Response;
    try {
      response = await send(`${base}${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal,
      });
    } catch (error) {
      return failure("unreachable", TEXT.scores.unreachable(base, errorCode(error)));
    }
    const answer = fieldsOf(await response.json().catch(() => null));
    if (response.ok)
      return answer ? { ok: true, value: answer } : failure("unreadable-answer", TEXT.scores.unreadableAnswer(path));
    if (typeof answer?.refused !== "string") return failure("server-error", TEXT.scores.serverError(response.status));
    const reason = typeof answer.reason === "string" ? answer.reason : null;
    return failure(answer.refused, TEXT.scores.refused(answer.refused, String(answer.detail ?? ""), reason));
  };

  const post: ServerLink["post"] = (path, body) =>
    answeredInTime(
      (signal) => postWithin(path, body, signal),
      failure("unreachable", TEXT.scores.unreachable(base, TEXT.scores.noAnswerWithin(SERVER_WAIT_MS / 1000))),
    );

  const roleToken = async (nonce: string): Promise<ServerAnswer<string>> => {
    try {
      return { ok: true, value: (await scene.GetRoleToken(nonce)).token };
    } catch (error) {
      const reason = errorCode(error);
      if (reason.includes(TEXT.roles.appPlayModeWords)) return failure("play-mode", TEXT.scores.playMode);
      return failure("no-token", TEXT.scores.noToken(reason));
    }
  };

  const token = async (): Promise<ServerAnswer<string>> => {
    const issued = await post("/nonce", {});
    if (!issued.ok) return issued;
    const { nonce } = issued.value;
    if (typeof nonce !== "string") return failure("unreadable-answer", TEXT.scores.unreadableAnswer("/nonce"));
    return answeredInTime(
      () => roleToken(nonce),
      failure("no-token", TEXT.scores.noToken(TEXT.scores.noAnswerWithin(SERVER_WAIT_MS / 1000))),
    );
  };

  const ask = async (path: string, fields: Fields, freshTokenTried = false): Promise<ServerAnswer<Fields>> => {
    const proof = await token();
    if (!proof.ok) return warnOnce(proof);
    const answer = await post(path, { ...fields, token: proof.value });
    if (answer.ok) {
      lastWarned = null;
      return answer;
    }
    if (FRESH_TOKEN_FIXES.has(answer.reason) && !freshTokenTried) return ask(path, fields, true);
    return warnOnce(answer);
  };

  return {
    post,
    async read(path, fields, reader) {
      const answer = await ask(path, fields);
      if (!answer.ok) return answer;
      const value = reader(answer.value);
      return value === null ? warnOnce(failure("unreadable-answer", TEXT.scores.unreadableAnswer(path))) : { ok: true, value };
    },
    warnOnce,
  };
}
