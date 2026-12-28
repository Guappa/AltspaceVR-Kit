import { type AccessLists, accessProblem } from "./access.ts";
import { accessRoutes } from "./accessRoutes.ts";
import type { AccessStore } from "./accessStore.ts";
import { backupRoutes } from "./backupRoutes.ts";
import type { BackupStore } from "./backupStore.ts";
import { placeOnBoard, rankOf, shownRows } from "./board.ts";
import { identify } from "./claims.ts";
import { dealRoutes } from "./dealRoutes.ts";
import { type DealDefinition, dealsProblem } from "./deals.ts";
import type { DealStore } from "./dealStore.ts";
import { itemRoutes } from "./itemRoutes.ts";
import { type ItemDefinitions, itemsProblem } from "./items.ts";
import type { ItemStore } from "./itemStore.ts";
import { type LedgerRules, ledgerRulesProblem, ledgerRulesWarnings } from "./ledger.ts";
import { ledgerRoutes } from "./ledgerRoutes.ts";
import type { LedgerStore } from "./ledgerStore.ts";
import { NONCE_LIFE_MS, type NonceBook, RUN_LIFE_MS, randomHex } from "./nonces.ts";
import { fairRandomInt, type RandomBelow } from "../kit/math/random.ts";
import { type BucketLimits, bucketLimiter } from "./rateLimit.ts";
import { isRefused, REFUSALS, type Refused, refuse } from "./refusals.ts";
import {
  MOST_BODY_BYTES,
  readBoardRequest,
  readLoadRequest,
  readRunRequest,
  readSaveBoardRequest,
  readSaveRequest,
  readSigned,
} from "./requests.ts";
import { type Answer, definedAs, type Identify, type Route } from "./route.ts";
import { countedBefore, countRun, emptyRecord, type GameDefinition, gamesProblem, rankedScore, startedRun } from "./runs.ts";
import { saveBoards } from "./saveBoards.ts";
import { isBehind } from "./saveIds.ts";
import { checkedSave, type SaveDefinitions, savedBoardShown, savesProblem } from "./saves.ts";
import { type StopDefinitions, type StopStore, stopRoutes, stopsProblem } from "./stops.ts";
import type { ScoreStore } from "./store.ts";

export interface KeeperSetup {
  worldId: string;
  // the world's own page origin, as its address shows it (https://<address>.<world host>), the only one whose pages may call
  worldOrigin: string;
  games: Readonly<Record<string, GameDefinition>>;
  store: ScoreStore;
  // the world's play credits (src/ledger.ts) and where balances, stakes and rounds are kept
  ledger: LedgerRules;
  ledgerStore: LedgerStore;
  // the world's piles the server deals a seat at a time (src/deals.ts)
  deals: Readonly<Record<string, DealDefinition>>;
  dealStore: DealStore;
  // the world's save slots the server checks, and the boards their saves feed (src/world/saves.ts)
  saves: SaveDefinitions;
  // the world's access lists (src/world/access.ts), where places added by the admin route are kept, and the secret it takes
  access?: AccessLists;
  accessStore: AccessStore;
  accessAdminSecret?: string;
  // the items the server keeps between visits (src/world/items.ts), whose admin route takes the same secret
  items?: ItemDefinitions;
  itemStore: ItemStore;
  // the steps whose counts show where players give up (src/world/stops.ts), read with the backups' secret
  stops?: StopDefinitions;
  stopStore: StopStore;
  // copies of every table for the creator's backups, and the secret that opens them
  backups: BackupStore;
  backupSecret?: string;
  nonces: NonceBook;
  verifySignature(token: string): Promise<unknown>;
  // how fast one player is served on every route that takes a token, whatever addresses they send from
  playerLimits?: BucketLimits;
  now?(): number;
  randomBelow?: RandomBelow;
  // a fresh id nobody can guess, for a round or a deal the server issues
  newId?(): string;
}

type BodyRead = { read: true; body: unknown } | { read: false; refusal: Refused };

const ISSUED_ID_BYTES = 16;

// each slot holds up to SAVE_CAP_BYTES, so the slots a player may fill bound what one account can store
export const MOST_SAVE_SLOTS = 16;

// a page sends one token request per save, board read or access check, so a player at play stays well inside this
export const PLAYER_LIMITS: BucketLimits = { burst: 30, perSecond: 1, mostCallers: 10_000 };

// What's wrong with the world's own games, ledger, deals, saves, access lists, items or steps, for a host to stop on rather than serve them.
export const rulesProblem = (setup: Pick<KeeperSetup, "games" | "ledger" | "deals" | "saves" | "access" | "items" | "stops">): string | null =>
  gamesProblem(setup.games) ??
  ledgerRulesProblem(setup.ledger) ??
  dealsProblem(setup.deals) ??
  savesProblem(setup.saves) ??
  accessProblem(setup.access ?? {}) ??
  itemsProblem(setup.items ?? {}) ??
  stopsProblem(setup.stops ?? {});

function routes(setup: KeeperSetup): Record<string, Route> {
  const { games, store, nonces } = setup;
  const now = setup.now ?? Date.now;
  const randomBelow = setup.randomBelow ?? fairRandomInt;
  const newId = setup.newId ?? ((): string => randomHex(ISSUED_ID_BYTES));
  const boardsFromSaves = saveBoards(setup.saves, store, now);
  const allowPlayer = bucketLimiter(setup.playerLimits ?? PLAYER_LIMITS);
  const who: Identify = async (token) => {
    const identity = await identify(token, {
      worldId: setup.worldId,
      verifySignature: setup.verifySignature,
      spendNonce: async (nonce) => (await nonces.spend(nonce, now(), NONCE_LIFE_MS)) !== null,
      nowSeconds: () => Math.floor(now() / 1000),
    });
    if (isRefused(identity)) return identity;
    return allowPlayer(identity.player, now()) ? identity : refuse("player-rate-limited");
  };
  return {
    "/nonce": async () => ({ ...(await nonces.issue(now())) }),
    // the player's own account id, for a table's host to name in a deal's roster
    "/account": async (body) => {
      const request = readSigned(body);
      if (isRefused(request)) return request;
      const identity = await who(request.token);
      return isRefused(identity) ? identity : { account: identity.player };
    },
    "/run": async (body) => {
      const run = readRunRequest(body);
      if (isRefused(run)) return run;
      const definition = definedAs(games, run.game);
      if (!definition) return refuse("unknown-game");
      const identity = await who(run.token);
      if (isRefused(identity)) return identity;
      const ticket = definition.replay ? await nonces.verify(run.runId, now(), RUN_LIFE_MS) : null;
      // nothing below awaits, so no other request lands between these checks and the write
      const held = store.record(run.game, identity.player);
      const record = { ...(held ?? emptyRecord(run.name)), name: run.name || held?.name || "" };
      const retried = countedBefore(record, run.runId) !== null;
      if (definition.replay && !retried && !ticket) return refuse("run-not-started");
      if (ticket && !retried) {
        const started = startedRun(definition, record, now());
        if (isRefused(started)) return started;
        // a replay spends its run id and its place in the minute before it runs, whatever it scores, so neither buys another
        if (!nonces.markSpent(run.runId, ticket, now())) return refuse("run-not-started");
        store.keepRun(run.game, identity.player, started, null);
      }
      const counted = countRun(definition, record, { ...run, seed: ticket?.seed }, now());
      if (isRefused(counted)) return counted;
      let board = store.board(run.game);
      if (!counted.duplicate) {
        const risen = rankedScore(definition, counted.record) > (held ? rankedScore(definition, held) : 0);
        const entry = { player: identity.player, name: record.name, score: rankedScore(definition, counted.record) };
        board = risen ? placeOnBoard(board, { ...entry, reachedAt: now() }) : board;
        store.keepRun(run.game, identity.player, counted.record, risen ? board : null);
      }
      const { best, total } = counted.record;
      return { score: counted.score, best, total, rank: rankOf(board, identity.player), duplicate: counted.duplicate };
    },
    "/board": async (body) => {
      const request = readBoardRequest(body);
      if (isRefused(request)) return request;
      const definition = definedAs(games, request.game);
      if (!definition) return refuse("unknown-game");
      const identity = await who(request.token);
      if (isRefused(identity)) return identity;
      const board = store.board(request.game);
      const record = store.record(request.game, identity.player);
      const rows = board.slice(0, shownRows(definition.shown, request.limit)).map((entry, index) => ({
        rank: index + 1,
        name: entry.name,
        score: entry.score,
        mine: entry.player === identity.player,
      }));
      // a record holding only refused replays keeps their minute slots but has no score yet
      const scored = record && record.counted.length > 0 ? record : null;
      const mine = { rank: rankOf(board, identity.player), score: scored ? rankedScore(definition, scored) : null };
      return { rows, mine };
    },
    "/load": async (body) => {
      const request = readLoadRequest(body);
      if (isRefused(request)) return request;
      const identity = await who(request.token);
      if (isRefused(identity)) return identity;
      const saved = store.loadSave(identity.player, request.slot);
      // the server's own clock beside savedAt, so a page measures time away without trusting the device's
      return { data: saved?.data ?? null, savedAt: saved?.savedAt ?? null, saveId: saved?.saveId ?? null, now: now() };
    },
    "/save": async (body) => {
      const request = readSaveRequest(body);
      if (isRefused(request)) return request;
      const identity = await who(request.token);
      if (isRefused(identity)) return identity;
      const held = store.loadSave(identity.player, request.slot);
      if (held === null && store.slotCount(identity.player) >= MOST_SAVE_SLOTS) return refuse("too-many-slots");
      if (held && request.identity && isBehind(held.saveId, request.identity)) return refuse("save-behind");
      const savedAt = now();
      const checked = checkedSave(setup.saves, request.slot, held, request.data, savedAt);
      if (isRefused(checked)) return checked;
      // a page can save before it knows its player's name
      const name = request.name || store.savedName(identity.player);
      store.keepSave(identity.player, request.slot, request.data, savedAt, name, checked.spare, request.identity?.saveId);
      return { savedAt, boards: boardsFromSaves.placed(request.slot, identity.player, name, request.data, savedAt) };
    },
    // no token and no nonce: a cached list anyone may read, so a read writes nothing and reads storage only when stale
    "/save-board": async (body) => {
      const request = readSaveBoardRequest(body);
      if (isRefused(request)) return request;
      const top = boardsFromSaves.top(request.board);
      if (!top) return refuse("unknown-game");
      const shown = shownRows(savedBoardShown(setup.saves, request.board), request.limit);
      const rows = top.entries.slice(0, shown).map((entry, index) => ({ rank: index + 1, name: entry.name, score: entry.score }));
      return { rows, refreshedAt: top.refreshedAt };
    },
    ...ledgerRoutes({ rules: setup.ledger, store: setup.ledgerStore, randomBelow, newId, now }, who),
    ...dealRoutes({ deals: setup.deals, store: setup.dealStore, randomBelow, newId, now }, who),
    ...accessRoutes({ lists: setup.access ?? {}, store: setup.accessStore, adminSecret: setup.accessAdminSecret, now }, who),
    ...itemRoutes({ items: setup.items ?? {}, store: setup.itemStore, adminSecret: setup.accessAdminSecret, now }, who),
    ...stopRoutes({ stops: setup.stops ?? {}, store: setup.stopStore, secret: setup.backupSecret }, who),
    ...backupRoutes({ backups: setup.backups, store, secret: setup.backupSecret, now }),
  };
}

// A Worker hands its body on as a stream, so it is refused by its declared length before anything reads it.
export function declaredLengthRefusal(request: Request): Refused | null {
  const declared = request.headers.get("content-length");
  if (declared === null) return refuse("length-required");
  return Number(declared) > MOST_BODY_BYTES ? refuse("too-large") : null;
}

const unread = (refusal: Refused): BodyRead => ({ read: false, refusal });

async function readBody(request: Request): Promise<BodyRead> {
  if (Number(request.headers.get("content-length") ?? 0) > MOST_BODY_BYTES) return unread(refuse("too-large"));
  const text = await request.text();
  if (new TextEncoder().encode(text).length > MOST_BODY_BYTES) return unread(refuse("too-large"));
  if (text === "") return { read: true, body: {} };
  try {
    return { read: true, body: JSON.parse(text) };
  } catch {
    return unread(refuse("bad-request", "body"));
  }
}

const corsHeaders = (worldOrigin: string): Record<string, string> => ({
  "Access-Control-Allow-Origin": worldOrigin,
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Access-Control-Max-Age": "86400",
  Vary: "Origin",
});

function replyWith(headers: Record<string, string>, answer: Answer): Response {
  const status = isRefused(answer) ? REFUSALS[answer.refused].status : 200;
  const body = isRefused(answer) ? { ...answer, detail: REFUSALS[answer.refused].detail } : answer;
  return Response.json(body, { status, headers });
}

// For a host that turns a request away before the keeper sees it, with the same answer shape and CORS rule.
export const refusalResponse = (worldOrigin: string, refusal: Refused): Response =>
  replyWith(corsHeaders(worldOrigin), refusal);

// The one HTTP surface both hosts serve: the same endpoints, answers and CORS rule on Workers and on Node.
export function scoreKeeper(setup: KeeperSetup): (request: Request) => Promise<Response> {
  const table = routes(setup);
  const cors = corsHeaders(setup.worldOrigin);
  const reply = (answer: Answer): Response => replyWith(cors, answer);
  const problem = rulesProblem(setup);
  if (problem) console.error(`Score server: ${problem}.`);
  else for (const warning of ledgerRulesWarnings(setup.ledger)) console.warn(`Score server: ${warning}.`);
  return async (request) => {
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    if (problem) return reply(refuse("rules-invalid"));
    const route = table[new URL(request.url).pathname];
    if (request.method !== "POST" || !route) return reply(refuse("no-such-route"));
    try {
      const body = await readBody(request);
      return reply(body.read ? await route(body.body, request.headers) : body.refusal);
    } catch (error) {
      console.error(error);
      return reply(refuse("server-fault"));
    }
  };
}
