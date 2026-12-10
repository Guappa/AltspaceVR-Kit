import { placeOnBoard, rankOf } from "./board.ts";
import { identify, type Identity } from "./claims.ts";
import type { NonceBook } from "./nonces.ts";
import { isRefused, REFUSALS, type Refused, refuse } from "./refusals.ts";
import { MOST_BODY_BYTES, readBoardRequest, readLoadRequest, readRunRequest, readSaveRequest } from "./requests.ts";
import { countRun, emptyRecord, type GameDefinition, rankedScore } from "./runs.ts";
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

export const worldOrigin = (worldAddress: string): string => `https://${worldAddress}.worldspace.host`;

function routes(setup: KeeperSetup): Record<string, Route> {
  const { games, store, nonces } = setup;
  const now = setup.now ?? Date.now;
  const who = (token: string): Promise<Identity | Refused> =>
    identify(token, {
      worldId: setup.worldId,
      verifySignature: setup.verifySignature,
      spendNonce: (nonce) => nonces.spend(nonce, now()),
      nowSeconds: () => Math.floor(now() / 1000),
    });
  return {
    "/nonce": async () => {
      const nonce = nonces.issue(now());
      return nonce === null ? refuse("busy") : { nonce };
    },
    "/run": async (body) => {
      const run = readRunRequest(body);
      if (isRefused(run)) return run;
      const definition = games[run.game];
      if (!definition) return refuse("unknown-game");
      const identity = await who(run.token);
      if (isRefused(identity)) return identity;
      const held = store.record(run.game, identity.player);
      const record = { ...(held ?? emptyRecord(run.name)), name: run.name || held?.name || "" };
      const counted = countRun(definition, record, run, now());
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
      const definition = games[request.game];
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
      const savedAt = now();
      store.keepSave(identity.player, request.slot, request.data, savedAt);
      return { savedAt };
    },
  };
}

async function readBody(request: Request): Promise<unknown> {
  if (Number(request.headers.get("content-length") ?? 0) > MOST_BODY_BYTES) return refuse("too-large");
  const text = await request.text();
  if (new TextEncoder().encode(text).length > MOST_BODY_BYTES) return refuse("too-large");
  if (text === "") return {};
  try {
    return JSON.parse(text);
  } catch {
    return refuse("bad-request", "body");
  }
}

// The one HTTP surface both hosts serve: the same endpoints, answers and CORS rule on Workers and on Node.
export function scoreKeeper(setup: KeeperSetup): (request: Request) => Promise<Response> {
  const table = routes(setup);
  const cors = {
    "Access-Control-Allow-Origin": worldOrigin(setup.worldAddress),
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
  const reply = (answer: Answer): Response => {
    const status = isRefused(answer) ? REFUSALS[answer.refused].status : 200;
    const body = isRefused(answer) ? { ...answer, detail: REFUSALS[answer.refused].detail } : answer;
    return Response.json(body, { status, headers: cors });
  };
  return async (request) => {
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    const route = table[new URL(request.url).pathname];
    if (request.method !== "POST" || !route) return reply(refuse("no-such-route"));
    try {
      const body = await readBody(request);
      return reply(isRefused(body) ? body : await route(body));
    } catch (error) {
      console.error(error);
      return reply(refuse("server-fault"));
    }
  };
}
