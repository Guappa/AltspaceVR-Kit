import { isCount, isNumber } from "../math/readers.ts";
import { errorCode } from "../sdk/errors.ts";
import { TEXT } from "../text.ts";

// saves made this close together go up as one, so a burst of changes costs the server one write
export const SAVE_AFTER_MS = 2_000;
// refusals a fresh nonce and token fix: a slow request outlived its token, or a restarted server forgot the nonce
const FRESH_TOKEN_FIXES: ReadonlySet<string> = new Set(["token-expired", "nonce-unknown"]);
// a save refused for one of these may keep next time; any other refusal would refuse the same data again
const PASSING_SAVE_FAULTS: ReadonlySet<string> = new Set([
  "unreachable",
  "server-error",
  "server-fault",
  "rate-limited",
  "keys-unreachable",
]);

export interface ScoreServerOptions {
  // the server's address, such as https://scores.example.com, with no path after it
  url: string;
  // shows the player one short line, for a save that didn't keep
  tell(message: string): void;
  saveAfterMs?: number;
  fetch?: typeof fetch;
}

export interface RunSubmission {
  game: string;
  // from `startRun` for a game the server replays, else `newRunId`; reused on every retry, so the server counts it once
  runId: string;
  score?: number;
  inputs?: readonly unknown[];
}

export interface RunStart {
  runId: string;
  // the seed the server replays the run's inputs against, so the game plays from this one
  seed: string;
}

export interface RunCounted {
  // the server's own score for the run, which wins over the page's where the game replays
  score: number;
  best: number;
  total: number;
  rank: number | null;
  duplicate: boolean;
}

export interface BoardRow {
  rank: number;
  name: string;
  score: number;
  mine: boolean;
}

export interface Board {
  rows: BoardRow[];
  // the player's own place, null off the board, and score, null before their first run
  mine: { rank: number | null; score: number | null };
}

export type ServerAnswer<Value> = { ok: true; value: Value } | { ok: false; reason: string; message: string };

export interface ScoreServer {
  // for a game the server replays: a run id and the seed to play, issued by the server
  startRun(): Promise<ServerAnswer<RunStart>>;
  submitRun(run: RunSubmission): Promise<ServerAnswer<RunCounted>>;
  readBoard(game: string, options?: { limit?: number }): Promise<ServerAnswer<Board>>;
  // null when the slot was never saved
  loadSave(slot: string): Promise<ServerAnswer<unknown>>;
  save(slot: string, data: unknown): void;
  flushSaves(): Promise<void>;
}

type Fields = Record<string, unknown>;
type Failure = Extract<ServerAnswer<never>, { ok: false }>;

export const newRunId = (): string => crypto.randomUUID();

const failure = (reason: string, message: string): Failure => ({ ok: false, reason, message });

const fieldsOf = (value: unknown): Fields | null =>
  typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Fields) : null;

const rankOrNull = (value: unknown): value is number | null => value === null || isCount(value);

function readRunCounted(value: Fields): RunCounted | null {
  const { score, best, total, rank, duplicate } = value;
  if (!isNumber(score) || !isNumber(best) || !isNumber(total) || !rankOrNull(rank) || typeof duplicate !== "boolean") return null;
  return { score, best, total, rank, duplicate };
}

function readBoardAnswer(value: Fields): Board | null {
  const mine = fieldsOf(value.mine);
  if (!Array.isArray(value.rows) || !mine || !rankOrNull(mine.rank) || !(mine.score === null || isNumber(mine.score)))
    return null;
  const rows = value.rows.map(fieldsOf);
  const readable = rows.every(
    (row) => row && isCount(row.rank) && typeof row.name === "string" && isNumber(row.score) && typeof row.mine === "boolean",
  );
  return readable ? { rows: rows as unknown as BoardRow[], mine: { rank: mine.rank, score: mine.score } } : null;
}

// A page's link to its world's own score server: every request proves the player with a fresh single-use role token.
export function scoreServer(scene: Pick<BS.Scene, "GetRoleToken" | "localUser">, options: ScoreServerOptions): ScoreServer {
  const send = options.fetch ?? fetch;
  let base = options.url;
  while (base.endsWith("/")) base = base.slice(0, -1);
  let lastWarned: string | null = null;
  let lastTold: string | null = null;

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
    return failure(answer.refused, TEXT.scores.refused(answer.refused, String(answer.detail ?? "")));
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

  const readWith = async <Value>(
    path: string,
    fields: Fields,
    read: (value: Fields) => Value | null,
  ): Promise<ServerAnswer<Value>> => {
    const answer = await ask(path, fields);
    if (!answer.ok) return answer;
    const value = read(answer.value);
    return value === null ? warnOnce(failure("unreadable-answer", TEXT.scores.unreadableAnswer(path))) : { ok: true, value };
  };

  const pending = new Map<string, string>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let saving: Promise<void> = Promise.resolve();

  let crashLogged = false;

  const storeOne = async (slot: string, data: string): Promise<void> => {
    const answer = await ask("/save", { slot, data });
    if (answer.ok) {
      lastTold = null;
      return;
    }
    // kept for the next save unless a newer one replaced it meanwhile, which is what the player's message promises
    if (PASSING_SAVE_FAULTS.has(answer.reason) && !pending.has(slot)) pending.set(slot, data);
    const told = answer.reason === "play-mode" ? TEXT.scores.saveOffInPlayMode : TEXT.scores.saveFailed;
    if (told !== lastTold) options.tell(told);
    lastTold = told;
  };

  const flushSaves = (): Promise<void> => {
    clearTimeout(timer);
    const batch = [...pending];
    pending.clear();
    saving = saving
      .then(async () => {
        for (const [slot, data] of batch) await storeOne(slot, data);
      })
      .catch((error: unknown) => {
        if (!crashLogged) console.error(TEXT.scores.savingCrashed(errorCode(error)), error);
        crashLogged = true;
      });
    return saving;
  };

  return {
    async startRun() {
      const issued = await post("/nonce", {});
      if (!issued.ok) return warnOnce(issued);
      const { nonce, seed } = issued.value;
      if (typeof nonce !== "string" || typeof seed !== "string")
        return warnOnce(failure("unreadable-answer", TEXT.scores.unreadableAnswer("/nonce")));
      return { ok: true, value: { runId: nonce, seed } };
    },
    submitRun: (run) => readWith("/run", { ...run, name: scene.localUser?.name ?? "" }, readRunCounted),
    readBoard: (game, { limit } = {}) => readWith("/board", { game, limit }, readBoardAnswer),
    loadSave: (slot) =>
      readWith("/load", { slot }, (value) => {
        if (value.data === null) return { parsed: null };
        if (typeof value.data !== "string") return null;
        try {
          return { parsed: JSON.parse(value.data) as unknown };
        } catch {
          console.warn(TEXT.scores.unreadableSave(slot));
          return { parsed: null };
        }
      }).then((answer) => (answer.ok ? { ok: true, value: answer.value.parsed } : answer)),
    save(slot, data) {
      const text: string | undefined = JSON.stringify(data);
      if (text === undefined) {
        console.warn(TEXT.scores.unsavable(slot));
        return;
      }
      pending.set(slot, text);
      clearTimeout(timer);
      timer = setTimeout(() => void flushSaves(), options.saveAfterMs ?? SAVE_AFTER_MS);
    },
    flushSaves,
  };
}
