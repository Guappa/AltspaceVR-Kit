import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { after, before, describe, it, type TestContext } from "node:test";
import { wireStopCounts } from "../src/features/index.ts";
import { COUNT_AGAIN_MS } from "../src/features/stopCounts.ts";
import type { StopSteps } from "../src/math/index.ts";
import { stopReport } from "../template/score-server/scripts/stopReport.ts";
import { type StopCount, stopsProblem } from "../template/score-server/src/core/stops.ts";
import { type RunningServer, startServer } from "../template/score-server/src/node/server.ts";
import {
  type Body,
  clockedServer,
  localSigner,
  NONCE_SECRET,
  ORIGIN,
  postTo,
  type Signer,
  tokenFrom,
  WORLD_ID,
} from "./support/scoreServerRig.ts";

const SECRET = "a-backup-secret-of-at-least-32-characters";
const STOPS: Record<string, StopSteps> = { game: { edition: "2", steps: ["arrived", "first-tool", "bridge"] } };
const MINUTE_MS = 60_000;

const flushed = async (): Promise<void> => {
  for (let turn = 0; turn < 20; turn += 1) await new Promise((resolve) => setImmediate(resolve));
};

function pageOf(
  context: TestContext,
  answerTo: (body: Body) => Response,
): { sent: Body[]; counts: ReturnType<typeof wireStopCounts> } {
  context.mock.timers.enable({ apis: ["setTimeout"] });
  context.mock.method(console, "warn", () => undefined);
  const sent: Body[] = [];
  const answered = async (url: string, { body }: { body: string }): Promise<Response> => {
    if (url.endsWith("/nonce")) return Response.json({ nonce: "n" });
    const { token: _token, ...fields } = JSON.parse(body) as Body;
    sent.push(fields);
    return answerTo(fields);
  };
  const scene = { GetRoleToken: async () => ({ token: "t" }) };
  const counts = wireStopCounts(scene as never, {
    url: "https://scores.test",
    fetch: answered as never,
    name: "game",
    ...STOPS.game!,
  });
  return { sent, counts };
}

describe("a page counting how far players get", () => {
  const countsIn = (sent: readonly Body[]): unknown[] => sent.flatMap(({ counts }) => counts as unknown[]);
  const answersYes = (): Response => Response.json({ counted: true });

  it("counts each step once, and the time only on the furthest", async (context) => {
    const { sent, counts } = pageOf(context, answersYes);
    assert.equal(counts.furthest(), null);
    counts.reached("arrived");
    counts.reached("arrived");
    await flushed();
    context.mock.timers.tick(2 * MINUTE_MS);
    await flushed();
    counts.reached("first-tool");
    counts.reached("no-such-step");
    counts.reached("arrived");
    await flushed();
    context.mock.timers.tick(10 * MINUTE_MS);
    await flushed();
    counts.dispose();
    context.mock.timers.tick(30 * MINUTE_MS);
    await flushed();
    assert.deepEqual(countsIn(sent), [
      ["arrived", 0],
      ["arrived", 2],
      ["first-tool", 0],
      ["first-tool", 2],
      ["first-tool", 10],
    ]);
    assert.deepEqual(Object.keys(sent[0]!).sort(), ["counts", "edition", "stops"], "nothing else leaves the page");
  });

  it("counts the steps before one a player got to another way, in one request", async (context) => {
    const { sent, counts } = pageOf(context, answersYes);
    counts.reached("bridge");
    await flushed();
    assert.deepEqual(
      sent.map((body) => body.counts),
      [
        [
          ["arrived", 0],
          ["first-tool", 0],
          ["bridge", 0],
        ],
      ],
    );
  });

  it("counts nothing again for a player who carries on from an earlier visit", async (context) => {
    const { sent, counts } = pageOf(context, answersYes);
    counts.carryOnFrom({ edition: "2", step: "first-tool" });
    counts.reached("arrived");
    counts.reached("first-tool");
    assert.deepEqual(counts.furthest(), { edition: "2", step: "first-tool" });
    counts.reached("bridge");
    await flushed();
    assert.deepEqual(countsIn(sent), [["bridge", 0]]);
  });

  it("counts what a player had passed before a rebalance in the new edition", async (context) => {
    const { sent, counts } = pageOf(context, answersYes);
    counts.carryOnFrom({ edition: "1", step: "a-step-of-then" });
    assert.equal(counts.furthest(), null);
    counts.carryOnFrom({ edition: "1", step: "first-tool" });
    assert.deepEqual(counts.furthest(), { edition: "2", step: "first-tool" });
    await flushed();
    assert.deepEqual(countsIn(sent), [
      ["arrived", 0],
      ["first-tool", 0],
    ]);
  });

  it("tries again only when the server can't have counted it", async (context) => {
    const answers = [
      Response.json({ refused: "rate-limited" }, { status: 429 }),
      Response.json({ counted: true }),
      new Response("", { status: 502 }),
    ];
    const { sent, counts } = pageOf(context, () => answers.shift()!);
    counts.reached("arrived");
    await flushed();
    context.mock.timers.tick(COUNT_AGAIN_MS);
    await flushed();
    counts.reached("first-tool");
    await flushed();
    context.mock.timers.tick(COUNT_AGAIN_MS);
    await flushed();
    assert.deepEqual(countsIn(sent), [
      ["arrived", 0],
      ["arrived", 0],
      ["first-tool", 0],
    ]);
  });
});

describe("the server's counts", () => {
  let sign: Signer;
  let server: RunningServer;
  let dataDir: string;
  const count = async (fields: Body = {}, role = "visitor", player = "account-ann"): Promise<Body> => {
    const nonce = String((await postTo(server, "/nonce", {})).body.nonce);
    const token = await sign(player, nonce, undefined, role);
    return (await postTo(server, "/stops", { token, stops: "game", edition: "2", counts: [["arrived", 0]], ...fields })).body;
  };
  const kept = async (secret = SECRET): Promise<Body> =>
    (await (
      await fetch(`${server.url}/stops/read`, { method: "POST", body: "{}", headers: { Authorization: `Bearer ${secret}` } })
    ).json()) as Body;

  before(async () => {
    const signer = await localSigner();
    sign = signer.sign;
    const idle = await clockedServer(signer.verifySignature, Date.now);
    await idle.close();
    dataDir = idle.dataDir;
    server = await startServer({
      worldId: WORLD_ID,
      worldOrigin: ORIGIN,
      games: {},
      ledger: { startBalance: 0, mostBalance: 1, topUp: { amount: 0, mostPerDay: 0, below: 0 }, games: {} },
      deals: {},
      saves: {},
      stops: STOPS,
      backupSecret: SECRET,
      verifySignature: signer.verifySignature,
      dataDir,
      port: 0,
      nonceSecret: NONCE_SECRET,
      limits: { burst: 1000 },
    });
  });
  after(async () => {
    await server.close();
    fs.rmSync(dataDir, { recursive: true });
  });

  it("add up visits, and keep nothing that says who or when", async () => {
    assert.deepEqual(await count(), { counted: true });
    assert.deepEqual(
      await count({
        counts: [
          ["arrived", 2],
          ["first-tool", 0],
        ],
      }),
      { counted: true },
    );
    assert.deepEqual(await count({}, "visitor", "account-ben"), { counted: true });
    const { editions } = await kept();
    const counts = [
      { step: "arrived", minutes: 0, visits: 2 },
      { step: "arrived", minutes: 2, visits: 1 },
      { step: "first-tool", minutes: 0, visits: 1 },
    ];
    assert.deepEqual(editions, [{ stops: "game", ...STOPS.game, counts }]);
    const database = new DatabaseSync(path.join(dataDir, "scores.sqlite"), { readOnly: true });
    const tables = database.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all();
    const everything = tables.map(({ name }) => database.prepare(`SELECT * FROM "${name}"`).all());
    database.close();
    assert.ok(!JSON.stringify(everything).includes("account-"));
  });

  it("leave out the owner, moderators and pages from before a rebalance", async () => {
    const earlier = await kept();
    for (const role of ["owner", "moderator", "staff"]) assert.deepEqual(await count({}, role), { counted: false });
    assert.deepEqual(await count({ edition: "1" }), { counted: false });
    assert.deepEqual(await kept(), earlier);
  });

  it("take only the steps and minutes the world counts, and are read with the secret alone", async () => {
    for (const fields of [
      { counts: [["made-up", 0]] },
      { counts: [["arrived", 3]] },
      { counts: [["arrived", "2"]] },
      {
        counts: [
          ["arrived", 0],
          ["arrived", 0],
        ],
      },
      { counts: [] },
      { edition: 2 },
    ])
      assert.equal((await count(fields)).refused, "bad-request");
    assert.equal((await count({ stops: "toString" })).refused, "unknown-stops");
    assert.equal((await kept("wrong")).refused, "backup-refused");
    const token = await tokenFrom(server, sign, "account-ann");
    assert.equal((await postTo(server, "/stops/read", { token })).body.refused, "backup-refused");
  });
});

it("reports how many went no further than each step, by the steps of each edition", () => {
  const visits = (step: string, minutes: number, number: number): StopCount => ({ step, minutes, visits: number });
  const lines = stopReport([
    {
      stops: "game",
      edition: "1",
      steps: ["arrived", "tutorial", "bridge"],
      counts: [visits("arrived", 0, 10), visits("bridge", 0, 4), visits("tutorial", 0, 7)],
    },
    { stops: "game", ...STOPS.game!, counts: [visits("arrived", 0, 10), visits("arrived", 2, 7)] },
  ]);
  const none = "0 on it after 2 min, 0 on it after 10 min, 0 on it after 30 min";
  assert.deepEqual(lines, [
    "game 1",
    `  arrived: 10 reached it, 3 went no further (30%); ${none}`,
    `  tutorial: 7 reached it, 3 went no further (43%); ${none}`,
    `  bridge: 4 reached it, the last step; ${none}`,
    "game 2",
    "  arrived: 10 reached it, 10 went no further (100%); 7 on it after 2 min, 0 on it after 10 min, 0 on it after 30 min",
    `  first-tool: 0 reached it, 0 went no further (0%); ${none}`,
    `  bridge: 0 reached it, the last step; ${none}`,
  ]);
});

it("names what is wrong with the steps", () => {
  assert.equal(stopsProblem(STOPS), null);
  assert.match(stopsProblem({ game: { edition: "2", steps: [] } })!, /steps/);
  assert.match(stopsProblem({ game: { edition: "2", steps: ["a", "a"] } })!, /twice/);
  assert.match(stopsProblem({ game: { edition: "version 2", steps: ["a"] } })!, /version 2/);
});
