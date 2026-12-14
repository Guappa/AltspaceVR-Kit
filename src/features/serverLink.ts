import { errorCode } from "../sdk/errors.ts";
import { TEXT } from "../text.ts";

// refusals a fresh nonce and token fix: a slow request outlived its token, or a restarted server forgot the nonce
const FRESH_TOKEN_FIXES: ReadonlySet<string> = new Set(["token-expired", "nonce-unknown"]);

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

  const post = async (path: string, body: Fields): Promise<ServerAnswer<Fields>> => {
    let response: Response;
    try {
      response = await send(`${base}${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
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

  const token = async (): Promise<ServerAnswer<string>> => {
    const issued = await post("/nonce", {});
    if (!issued.ok) return issued;
    if (typeof issued.value.nonce !== "string") return failure("unreadable-answer", TEXT.scores.unreadableAnswer("/nonce"));
    try {
      return { ok: true, value: (await scene.GetRoleToken(issued.value.nonce)).token };
    } catch (error) {
      const reason = errorCode(error);
      if (reason.includes(TEXT.scores.appPlayModeWords)) return failure("play-mode", TEXT.scores.playMode);
      return failure("no-token", TEXT.scores.noToken(reason));
    }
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
