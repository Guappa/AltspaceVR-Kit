import { isCount, isNumber } from "../math/readers.ts";
import { errorCode } from "../sdk/errors.ts";
import { TEXT } from "../text.ts";
import { type Fields, failure, fieldsOf, type ServerAnswer, type ServerLinkOptions, serverLink } from "./serverLink.ts";

// saves made this close together go up as one, so a burst of changes costs the server one write
export const SAVE_AFTER_MS = 2_000;
// a page that saves without a pause still uploads this often, so a player who leaves loses no more than this
export const SAVE_WITHIN_MS = 10_000;
// a page that gives latestSave has a failed save go again by itself after this, waiting twice as long each time up to the most
export const SAVE_AGAIN_MS = 30_000;
export const MOST_SAVE_AGAIN_MS = 5 * 60_000;
// a run is submitted once, so its own request tries again after each of these before the page hears it failed
export const RUN_AGAIN_MS: readonly number[] = [3_000, 15_000];
// the server would refuse the same data every time; after any other failure the save may keep next time
const FINAL_SAVE_REFUSALS: ReadonlySet<string> = new Set([
  "play-mode",
  "bad-request",
  "too-large",
  "save-too-large",
  "save-implausible",
  "too-many-slots",
]);
const PASSING_RUN_FAULTS: ReadonlySet<string> = new Set([
  "unreachable",
  "server-error",
  "server-fault",
  "rate-limited",
  "player-rate-limited",
  "keys-unreachable",
]);

export interface ScoreServerOptions extends ServerLinkOptions {
  // shows the player one short line, for a save that didn't keep
  tell(message: string): void;
  saveAfterMs?: number;
  // the slot as the page holds it now, undefined for none: a failed save goes again with this, as old data sent late gets the next save refused
  latestSave?(slot: string): unknown;
  // the server holds newer progress than this page: nothing of the slot is saved until loadSave answers. Left out, the player is told to rejoin
  onSaveBehind?(slot: string): void;
  // the player's place on each board the saved slot feeds, by board name, so the page needs no board read for its own
  onSaved?(slot: string, boards: Readonly<Record<string, SaveBoardPlace>>): void;
}

export interface SaveBoardPlace {
  // null past the board's top list
  rank: number | null;
  // null when the world's scoring leaves this save off the board
  score: number | null;
}

export interface SaveBoardRow {
  rank: number;
  name: string;
  score: number;
}

export interface SaveBoard {
  rows: SaveBoardRow[];
  // when the server last rebuilt the list, by its clock; absent players' totals stand as of then
  refreshedAt: number;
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

export interface LoadedSave {
  // the slot's JSON, null when it was never saved
  data: unknown;
  // both by the server's clock, in ms since the epoch: savedAt null for a slot never saved; now - savedAt is time away
  savedAt: number | null;
  now: number;
}

interface StoredSlot extends LoadedSave {
  // null for an empty slot, undefined from a server older than save ids
  saveId: string | null | undefined;
}

interface WaitingSave {
  data: string;
  // the stored save the data grew from, pinned when the page handed it over, so a load meanwhile can't pass old data off as new
  basedOn: string | null | undefined;
}

export interface AccessGrant {
  // when the player's place on the list lapses, by the server's clock in ms since the epoch; null for one that doesn't
  until: number | null;
}

export interface AccessAnswer extends AccessGrant {
  allowed: boolean;
}

export interface AccessListsAnswer {
  lists: Record<string, AccessGrant>;
  // the server's clock as it answered, so a page can time each until without trusting its own clock
  now: number;
}

export interface ScoreServer {
  // for a game the server replays: a run id and the seed to play, issued by the server
  startRun(): Promise<ServerAnswer<RunStart>>;
  submitRun(run: RunSubmission): Promise<ServerAnswer<RunCounted>>;
  readBoard(game: string, options?: { limit?: number }): Promise<ServerAnswer<Board>>;
  loadSave(slot: string): Promise<ServerAnswer<LoadedSave>>;
  save(slot: string, data: unknown): void;
  // a board the server scores from players' saves: no token, and the server answers from a list it rebuilds every few minutes
  readSaveBoard(board: string, options?: { limit?: number }): Promise<ServerAnswer<SaveBoard>>;
  flushSaves(): Promise<void>;
  // whether the server's list in src/world/access.ts holds this player, verified by the role token alone
  hasAccess(list: string): Promise<ServerAnswer<AccessAnswer>>;
  // every list the server holds this player on, in one request
  accessLists(): Promise<ServerAnswer<AccessListsAnswer>>;
}

export const newRunId = (): string => crypto.randomUUID();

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

const isSaveBoardRow = (row: Fields | null): boolean =>
  row !== null && isCount(row.rank) && typeof row.name === "string" && isNumber(row.score);

function readSaveBoardAnswer(value: Fields): SaveBoard | null {
  const { rows, refreshedAt } = value;
  if (!Array.isArray(rows) || !isNumber(refreshedAt) || !rows.map(fieldsOf).every(isSaveBoardRow)) return null;
  return { rows: rows as SaveBoardRow[], refreshedAt };
}

const isBoardPlace = (place: Fields | null): boolean =>
  place !== null && rankOrNull(place.rank) && (place.score === null || isNumber(place.score));

function readSaveAnswer(value: Fields): Record<string, SaveBoardPlace> | null {
  const boards = fieldsOf(value.boards ?? {});
  return boards && Object.values(boards).map(fieldsOf).every(isBoardPlace) ? (boards as Record<string, SaveBoardPlace>) : null;
}

const untilOrNull = (value: unknown): value is number | null => value === null || isNumber(value);

function readAccessAnswer(value: Fields): AccessAnswer | null {
  const { allowed, until } = value;
  return typeof allowed === "boolean" && untilOrNull(until) ? { allowed, until } : null;
}

function readAccessLists(value: Fields): AccessListsAnswer | null {
  const lists = fieldsOf(value.lists);
  if (!lists || !isNumber(value.now)) return null;
  const grants = Object.entries(lists).map(([name, grant]) => [name, fieldsOf(grant)?.until] as const);
  return grants.every(([, until]) => untilOrNull(until))
    ? { lists: Object.fromEntries(grants.map(([name, until]) => [name, { until: until as number | null }])), now: value.now }
    : null;
}

function parsedSave(slot: string, data: string | null): unknown {
  if (data === null) return null;
  try {
    return JSON.parse(data) as unknown;
  } catch {
    console.warn(TEXT.scores.unreadableSave(slot));
    return null;
  }
}

function readStoredSlot(slot: string, value: Fields): StoredSlot | null {
  const { data, savedAt, now, saveId } = value;
  if (!(data === null || typeof data === "string") || !(savedAt === null || isNumber(savedAt)) || !isNumber(now)) return null;
  if (!(saveId === undefined || saveId === null || typeof saveId === "string")) return null;
  return { data: parsedSave(slot, data), savedAt, now, saveId };
}

// A page's link to its world's own score server: every request proves the player with a fresh single-use role token.
export function scoreServer(scene: Pick<BS.Scene, "GetRoleToken" | "localUser">, options: ScoreServerOptions): ScoreServer {
  const link = serverLink(scene, options);
  let lastTold: string | null = null;

  const pending = new Map<string, WaitingSave>();
  const failed = new Set<string>();
  const saveAfterMs = options.saveAfterMs ?? SAVE_AFTER_MS;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let saveBy: number | null = null;
  let saving: Promise<void> = Promise.resolve();
  let flushQueued = false;
  let saveAgainMs = SAVE_AGAIN_MS;
  const loaded = new Set<string>();
  // slots the page asked for and hasn't been given yet, so what it holds may be a blank start
  const unloaded = new Set<string>();
  const behind = new Set<string>();
  // the stored save each loaded slot's state grew from
  const bases = new Map<string, string | null>();
  const visit = crypto.randomUUID();
  let savesSent = 0;

  let crashLogged = false;

  const tellOnce = (line: string): void => {
    if (line !== lastTold) options.tell(line);
    lastTold = line;
  };

  const stopBehind = (slot: string): void => {
    behind.add(slot);
    pending.delete(slot);
    failed.delete(slot);
    if (options.onSaveBehind) options.onSaveBehind(slot);
    else tellOnce(TEXT.scores.saveBehind);
  };

  const storeOne = async (slot: string, save: WaitingSave): Promise<void> => {
    const { data, basedOn } = save;
    const saveId = basedOn === undefined ? undefined : `${visit}.${++savesSent}`;
    const answer = await link.read("/save", { slot, data, name: scene.localUser?.name ?? "", saveId, basedOn }, readSaveAnswer);
    const loadedSince = bases.get(slot) !== basedOn;
    if (answer.ok) {
      if (saveId && !loadedSince) bases.set(slot, saveId);
      lastTold = null;
      saveAgainMs = SAVE_AGAIN_MS;
      options.onSaved?.(slot, answer.value);
      return;
    }
    if (answer.reason === "save-behind") {
      if (!loadedSince) stopBehind(slot);
      return;
    }
    // kept for the next save unless a newer one replaced it meanwhile, which is what the player's message promises
    const final = FINAL_SAVE_REFUSALS.has(answer.reason);
    if (!final && !pending.has(slot) && !unloaded.has(slot)) {
      pending.set(slot, save);
      failed.add(slot);
    }
    if (answer.reason === "play-mode") tellOnce(TEXT.scores.saveOffInPlayMode);
    else tellOnce(final ? TEXT.scores.saveRefused : TEXT.scores.saveFailed);
  };

  const logCrash = (error: unknown): void => {
    if (!crashLogged) console.error(TEXT.scores.savingCrashed(errorCode(error)), error);
    crashLogged = true;
  };

  const refreshFailed = (): void => {
    for (const slot of failed) {
      try {
        const latest: string | undefined = JSON.stringify(options.latestSave?.(slot));
        if (latest !== undefined) pending.set(slot, { data: latest, basedOn: bases.get(slot) });
      } catch (error) {
        logCrash(error);
      }
    }
    failed.clear();
  };

  const sendPending = async (): Promise<void> => {
    refreshFailed();
    const batch = [...pending];
    pending.clear();
    for (const [slot, save] of batch) await storeOne(slot, save).catch(logCrash);
    if (!options.latestSave || failed.size === 0 || timer !== undefined) return;
    timer = setTimeout(() => void flushSaves(), saveAgainMs);
    saveAgainMs = Math.min(2 * saveAgainMs, MOST_SAVE_AGAIN_MS);
  };

  // what is sent is read when its turn comes, so saves made while the server was silent go up as one, not as a queue of old ones
  const flushSaves = (): Promise<void> => {
    clearTimeout(timer);
    timer = undefined;
    saveBy = null;
    if (flushQueued) return saving;
    flushQueued = true;
    saving = saving.then(() => {
      flushQueued = false;
      return sendPending();
    });
    return saving;
  };

  const loadSave = async (slot: string): Promise<ServerAnswer<LoadedSave>> => {
    if (!loaded.has(slot)) {
      unloaded.add(slot);
      failed.delete(slot);
      if (pending.delete(slot)) tellOnce(TEXT.scores.saveBeforeLoad);
    }
    const answer = await link.read("/load", { slot }, (value) => readStoredSlot(slot, value));
    if (answer.ok || answer.reason === "play-mode") unloaded.delete(slot);
    if (!answer.ok) return answer;
    const { saveId, ...save } = answer.value;
    loaded.add(slot);
    behind.delete(slot);
    if (saveId === undefined) bases.delete(slot);
    else bases.set(slot, saveId);
    return { ok: true, value: save };
  };

  const submitRun = async (run: RunSubmission): Promise<ServerAnswer<RunCounted>> => {
    const submit = (): Promise<ServerAnswer<RunCounted>> =>
      link.read("/run", { ...run, name: scene.localUser?.name ?? "" }, readRunCounted);
    let answer = await submit();
    for (const wait of RUN_AGAIN_MS) {
      if (answer.ok || !PASSING_RUN_FAULTS.has(answer.reason)) return answer;
      await new Promise((resolve) => setTimeout(resolve, wait));
      answer = await submit();
    }
    return answer;
  };

  return {
    async startRun() {
      const issued = await link.post("/nonce", {});
      if (!issued.ok) return link.warnOnce(issued);
      const { nonce, seed } = issued.value;
      if (typeof nonce !== "string" || typeof seed !== "string")
        return link.warnOnce(failure("unreadable-answer", TEXT.scores.unreadableAnswer("/nonce")));
      return { ok: true, value: { runId: nonce, seed } };
    },
    submitRun,
    readBoard: (game, { limit } = {}) => link.read("/board", { game, limit }, readBoardAnswer),
    loadSave,
    save(slot, data) {
      const text: string | undefined = JSON.stringify(data);
      if (text === undefined) {
        console.warn(TEXT.scores.unsavable(slot));
        return;
      }
      if (unloaded.has(slot)) {
        tellOnce(TEXT.scores.saveBeforeLoad);
        return;
      }
      if (behind.has(slot)) return;
      pending.set(slot, { data: text, basedOn: bases.get(slot) });
      failed.delete(slot);
      saveBy ??= Date.now() + Math.max(SAVE_WITHIN_MS, saveAfterMs);
      clearTimeout(timer);
      timer = setTimeout(() => void flushSaves(), Math.min(saveAfterMs, saveBy - Date.now()));
    },
    flushSaves,
    hasAccess: (list) => link.read("/access", { list }, readAccessAnswer),
    accessLists: () => link.read("/access", {}, readAccessLists),
    async readSaveBoard(board, { limit } = {}) {
      const answer = await link.post("/save-board", { board, limit });
      if (!answer.ok) return link.warnOnce(answer);
      const read = readSaveBoardAnswer(answer.value);
      return read
        ? { ok: true, value: read }
        : link.warnOnce(failure("unreadable-answer", TEXT.scores.unreadableAnswer("/save-board")));
    },
  };
}
