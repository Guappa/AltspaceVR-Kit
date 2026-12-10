import { placeOnBoard, rankOf } from "./board.ts";
import { identify, type Identity } from "./claims.ts";
import { NONCE_LIFE_MS, type NonceBook, RUN_LIFE_MS } from "./nonces.ts";
import { isRefused, REFUSALS, type Refused, refuse } from "./refusals.ts";
import { MOST_BODY_BYTES, readBoardRequest, readLoadRequest, readRunRequest, readSaveRequest } from "./requests.ts";
import { countedBefore, countRun, emptyRecord, type GameDefinition, rankedScore } from "./runs.ts";
import type { ScoreStore } from "./store.ts";

export interface KeeperSetup {
  worldId: string;
  // the world's address name, `my-world` in my-world.worldspace.host, the one origin whose pages may call
  worldAddress: string;
  games: Readonly<Record<string, GameDefinition>>;
  store: ScoreStore;
  nonces: NonceBook;
  verifySignature(token: string): Promise<unknown>;
  now?(): number;
}

type Answer = Refused | Record<string, unknown>;
type Route = (body: unknown) => Promise<Answer>;
type BodyRead = { read: true; body: unknown } | { read: false; refusal: Refused };

// each slot holds up to SAVE_CAP_BYTES, so the slots a player may fill bound what one account can store
export const MOST_SAVE_SLOTS = 16;

export const worldOrigin = (worldAddress: string): string => `https://${worldAddress}.worldspace.host`;

const gameNamed = (games: KeeperSetup["games"], name: string): GameDefinition | undefined =>
  Object.hasOwn(games, name) ? games[name] : undefined;

function routes(setup: KeeperSetup): Record<string, Route> {
  const { games, store, nonces } = setup;
  const now = setup.now ?? Date.now;
  const who = (token: string): Promise<Identity | Refused> =>
    identify(token, {
      worldId: setup.worldId,
      verifySignature: setup.verifySignature,
      spendNonce: async (nonce) => (await nonces.spend(nonce, now(), NONCE_LIFE_MS)) !== null,
      nowSeconds: () => Math.floor(now() / 1000),
    });
  return {
    "/nonce": async () => ({ ...(await nonces.issue(now())) }),
    "/run": async (body) => {
      const run = readRunRequest(body);
      if (isRefused(run)) return run;
      const definition = gameNamed(games, run.game);
      if (!definition) return refuse("unknown-game");
      const identity = await who(run.token);
      if (isRefused(identity)) return identity;
      const ticket = definition.replay ? await nonces.verify(run.runId, now(), RUN_LIFE_MS) : null;
      // nothing below awaits, so no other request lands between these checks and the write
      const held = store.record(run.game, identity.player);
      const record = { ...(held ?? emptyRecord(run.name)), name: run.name || held?.name || "" };
      const retried = countedBefore(record, run.runId) !== null;
      if (definition.replay && !retried && !ticket) return refuse("run-not-started");
      const counted = countRun(definition, record, { ...run, seed: ticket?.seed }, now());
      if (isRefused(counted)) return counted;
      if (!counted.duplicate && ticket && !nonces.markSpent(run.runId, ticket, now())) return refuse("run-not-started");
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
      const definition = gameNamed(games, request.game);
      if (!definition) return refuse("unknown-game");
      const identity = await who(request.token);
      if (isRefused(identity)) return identity;
      const board = store.board(request.game);
      const record = store.record(request.game, identity.player);
      const rows = board.slice(0, request.limit).map((entry, index) => ({
        rank: index + 1,
        name: entry.name,
        score: entry.score,
        mine: entry.player === identity.player,
      }));
      const mine = { rank: rankOf(board, identity.player), score: record ? rankedScore(definition, record) : null };
      return { rows, mine };
    },
    "/load": async (body) => {
      const request = readLoadRequest(body);
      if (isRefused(request)) return request;
      const identity = await who(request.token);
      if (isRefused(identity)) return identity;
      return { data: store.loadSave(identity.player, request.slot) };
    },
    "/save": async (body) => {
      const request = readSaveRequest(body);
      if (isRefused(request)) return request;
      const identity = await who(request.token);
      if (isRefused(identity)) return identity;
      const newSlot = store.loadSave(identity.player, request.slot) === null;
      if (newSlot && store.slotCount(identity.player) >= MOST_SAVE_SLOTS) return refuse("too-many-slots");
      const savedAt = now();
      store.keepSave(identity.player, request.slot, request.data, savedAt);
      return { savedAt };
    },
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

const corsHeaders = (worldAddress: string): Record<string, string> => ({
  "Access-Control-Allow-Origin": worldOrigin(worldAddress),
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
export const refusalResponse = (worldAddress: string, refusal: Refused): Response =>
  replyWith(corsHeaders(worldAddress), refusal);

// The one HTTP surface both hosts serve: the same endpoints, answers and CORS rule on Workers and on Node.
export function scoreKeeper(setup: KeeperSetup): (request: Request) => Promise<Response> {
  const table = routes(setup);
  const cors = corsHeaders(setup.worldAddress);
  const reply = (answer: Answer): Response => replyWith(cors, answer);
  return async (request) => {
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    const route = table[new URL(request.url).pathname];
    if (request.method !== "POST" || !route) return reply(refuse("no-such-route"));
    try {
      const body = await readBody(request);
      return reply(body.read ? await route(body.body) : body.refusal);
    } catch (error) {
      console.error(error);
      return reply(refuse("server-fault"));
    }
  };
}
