import assert from "node:assert/strict";
import { describe, it, type TestContext } from "node:test";
import {
  RUN_AGAIN_MS,
  SAVE_AFTER_MS,
  SAVE_AGAIN_MS,
  SAVE_WITHIN_MS,
  type ScoreServerOptions,
  scoreServer,
} from "../src/features/scoreServer.ts";
import { SERVER_WAIT_MS } from "../src/features/serverLink.ts";
import { TEXT } from "../src/text.ts";
import { boundedGain, type SaveCheck, type SpareTime } from "../template/score-server/src/world/saveRules.ts";

type Body = Record<string, unknown>;
type Route = (path: string, body: Body) => Response | Promise<Response>;

interface Fake {
  server: ReturnType<typeof scoreServer>;
  calls: Array<{ path: string; body: Body }>;
  told: string[];
  warned: string[];
}

const SERVER_URL = "https://scores.example.com/";

function fake(
  context: TestContext,
  route: Route,
  token: (nonce: string) => string | Error | Promise<string> = (nonce) => `signed:${nonce}`,
  tell: (line: string) => void = () => undefined,
  options: Partial<ScoreServerOptions> = {},
): Fake {
  const calls: Fake["calls"] = [];
  const told: string[] = [];
  const warned: string[] = [];
  context.mock.method(console, "warn", (line: string) => void warned.push(line));
  let nonces = 0;
  const fetchFake = async (url: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const path = new URL(String(url)).pathname;
    const body = JSON.parse(String(init?.body)) as Body;
    calls.push({ path, body });
    if (path === "/nonce") return Response.json({ nonce: `n${++nonces}`, seed: `seed-${nonces}` });
    return route(path, body);
  };
  const scene = {
    localUser: { uid: "uid-anna", id: "1", name: "Anna", isLocal: true },
    async GetRoleToken(nonce?: string) {
      const answer = await token(nonce ?? "");
      if (answer instanceof Error) throw answer;
      return { token: answer, role: "visitor" as const, staff: false, expiresAt: "" };
    },
  };
  const server = scoreServer(scene, {
    url: SERVER_URL,
    tell: (line) => {
      told.push(line);
      tell(line);
    },
    fetch: fetchFake,
    ...options,
  });
  return { server, calls, told, warned };
}

const counted = { score: 7, best: 9, total: 30, rank: 2, duplicate: false };
const refusal = (code: string, status = 401): Response => Response.json({ refused: code, detail: `${code} detail` }, { status });
const settle = (): Promise<void> => new Promise((resolve) => setImmediate(resolve));
const down = (): Response => new Response("", { status: 503 });
const kept = (): Response => Response.json({ savedAt: 1 });
const never = new Promise<never>(() => {});
const sentSaves = (calls: Fake["calls"]): unknown[] =>
  calls.filter((call) => call.path === "/save").map((call) => [call.body.slot, JSON.parse(String(call.body.data))]);

// lets requests answer, moves the mocked clock on, and lets what that woke answer too
async function pass(context: TestContext, milliseconds: number): Promise<void> {
  const answered = async (): Promise<void> => {
    for (let turn = 0; turn < 10; turn++) await settle();
  };
  await answered();
  context.mock.timers.tick(milliseconds);
  await answered();
}

describe("a run", () => {
  it("goes with a token made for a fresh nonce, the page's run id and the player's name, and reads the server's score", async (context) => {
    const { server, calls } = fake(context, () => Response.json(counted));
    const answer = await server.submitRun({ game: "echo-lights", runId: "run-1", score: 99 });
    assert.deepEqual(answer, { ok: true, value: counted });
    assert.deepEqual(
      calls.map((call) => call.path),
      ["/nonce", "/run"],
    );
    assert.deepEqual(calls[1]?.body, { game: "echo-lights", runId: "run-1", score: 99, name: "Anna", token: "signed:n1" });
  });

  it("starts a replayed run with the server's run id and seed, and sends no seed of its own", async (context) => {
    const { server, calls } = fake(context, () => Response.json(counted));
    const started = await server.startRun();
    assert.deepEqual(started, { ok: true, value: { runId: "n1", seed: "seed-1" } });
    await server.submitRun({ game: "echo-lights", runId: "n1", inputs: [1, 2] });
    assert.deepEqual(calls.at(-1)?.body, { game: "echo-lights", runId: "n1", inputs: [1, 2], name: "Anna", token: "signed:n2" });
  });

  it("asks once for a fresh nonce and token when the server finds the token expired or its nonce forgotten", async (context) => {
    const refusals = ["token-expired"];
    const { server, calls } = fake(context, () => {
      const code = refusals.shift();
      return code ? refusal(code) : Response.json(counted);
    });
    assert.equal((await server.submitRun({ game: "echo-lights", runId: "run-1", score: 7 })).ok, true);
    const runs = calls.filter((call) => call.path === "/run");
    assert.deepEqual(
      runs.map((call) => [call.body.token, call.body.runId]),
      [
        ["signed:n1", "run-1"],
        ["signed:n2", "run-1"],
      ],
    );
  });

  it("goes up again by itself, under the same run id, when the server can't be reached", async (context) => {
    context.mock.timers.enable({ apis: ["setTimeout"] });
    const outcomes = [down()];
    const { server, calls } = fake(context, () => outcomes.shift() ?? Response.json(counted));
    const answer = server.submitRun({ game: "echo-lights", runId: "run-1", score: 7 });
    await pass(context, RUN_AGAIN_MS[0]!);
    assert.deepEqual(await answer, { ok: true, value: counted });
    const runs = calls.filter((call) => call.path === "/run").map((call) => call.body.runId);
    assert.deepEqual(runs, ["run-1", "run-1"]);
  });

  it("gives up after that one fresh token and explains the refusal", async (context) => {
    const { server, calls, warned } = fake(context, () => refusal("nonce-unknown"));
    const answer = await server.submitRun({ game: "echo-lights", runId: "run-1", score: 7 });
    assert.deepEqual(answer, {
      ok: false,
      reason: "nonce-unknown",
      message: TEXT.scores.refused("nonce-unknown", "nonce-unknown detail", null),
    });
    assert.equal(calls.filter((call) => call.path === "/run").length, 2);
    assert.deepEqual(warned, [TEXT.scores.refused("nonce-unknown", "nonce-unknown detail", null)]);
  });
});

describe("what goes wrong", () => {
  it("says plainly that Play mode has no token, once, and keeps the page working", async (context) => {
    const { server, calls, warned, told } = fake(
      context,
      assert.fail,
      () => new Error("role tokens are not available in this build"),
    );
    const first = await server.submitRun({ game: "echo-lights", runId: "run-1", score: 1 });
    await server.readBoard("echo-lights");
    server.save("progress", { level: 2 });
    await server.flushSaves();
    server.save("progress", { level: 3 });
    await server.flushSaves();
    assert.deepEqual(first, { ok: false, reason: "play-mode", message: TEXT.scores.playMode });
    assert.deepEqual(warned, [TEXT.scores.playMode]);
    assert.deepEqual(told, [TEXT.scores.saveOffInPlayMode]);
    assert.ok(calls.every((call) => call.path === "/nonce"));
  });

  it("tells a server that can't be reached from one that failed without a reason", async (context) => {
    const down = fake(context, () => new Response("<html>Bad gateway</html>", { status: 502 }));
    assert.deepEqual(await down.server.readBoard("echo-lights"), {
      ok: false,
      reason: "server-error",
      message: TEXT.scores.serverError(502),
    });
    const unreachable = scoreServer(
      { localUser: undefined, GetRoleToken: assert.fail },
      { url: SERVER_URL, tell: assert.fail, fetch: () => Promise.reject(new Error("connection refused")) },
    );
    const answer = await unreachable.loadSave("progress");
    assert.equal(answer.ok, false);
    assert.equal(!answer.ok && answer.reason, "unreachable");
    assert.match(!answer.ok ? answer.message : "", /connection refused/);
  });
});

describe("the board and saves", () => {
  it("reads the board's rows and the player's own place", async (context) => {
    const board = { rows: [{ rank: 1, name: "Ben", score: 12, mine: false }], mine: { rank: null, score: 4 } };
    const { server, calls } = fake(context, () => Response.json(board));
    assert.deepEqual(await server.readBoard("echo-lights", { limit: 5 }), { ok: true, value: board });
    assert.equal(calls[1]?.body.limit, 5);
  });

  it("loads a slot's JSON with when the server saved it and its time now, and nothing for a slot never saved", async (context) => {
    const stored: Record<string, Body> = {
      progress: { data: JSON.stringify({ level: 4 }), savedAt: 1_000, now: 61_000 },
      fresh: { data: null, savedAt: null, now: 61_000 },
    };
    const { server } = fake(context, (_path, body) => Response.json(stored[String(body.slot)]));
    assert.deepEqual(await server.loadSave("progress"), { ok: true, value: { data: { level: 4 }, savedAt: 1_000, now: 61_000 } });
    assert.deepEqual(await server.loadSave("fresh"), { ok: true, value: { data: null, savedAt: null, now: 61_000 } });
  });

  it("refuses a load answer without the server's now as unreadable", async (context) => {
    context.mock.method(console, "warn", () => {});
    const { server } = fake(context, () => Response.json({ data: null }));
    const answer = await server.loadSave("progress");
    assert.equal(!answer.ok && answer.reason, "unreadable-answer");
  });

  it("sends a burst of saves as one, after the quiet spell, with the newest data", async (context) => {
    context.mock.timers.enable({ apis: ["setTimeout"] });
    const { server, calls } = fake(context, () => Response.json({ savedAt: 1 }));
    server.save("progress", { level: 1 });
    server.save("progress", { level: 2 });
    context.mock.timers.tick(SAVE_AFTER_MS - 1);
    server.save("progress", { level: 3 });
    context.mock.timers.tick(SAVE_AFTER_MS);
    for (let step = 0; step < 5; step++) await settle();
    const saves = calls.filter((call) => call.path === "/save");
    assert.deepEqual(
      saves.map((call) => call.body.data),
      [JSON.stringify({ level: 3 })],
    );
  });

  it("sends saves made closer together than the quiet spell within the longest wait, again and again", async (context) => {
    context.mock.timers.enable({ apis: ["setTimeout", "Date"] });
    const { server, calls } = fake(context, () => Response.json({ savedAt: 1 }));
    const step = SAVE_AFTER_MS / 2;
    for (let elapsed = 0; elapsed <= 3 * SAVE_WITHIN_MS; elapsed += step) {
      server.save("progress", { elapsed });
      context.mock.timers.tick(step);
      for (let turn = 0; turn < 5; turn++) await settle();
    }
    const saves = calls.filter((call) => call.path === "/save").map((call) => JSON.parse(String(call.body.data)).elapsed);
    assert.equal(saves.length, 3);
    assert.ok(saves[0] < SAVE_WITHIN_MS);
  });

  it("never sends a failed save after a newer one of its slot already on its way", async (context) => {
    for (const newerFails of [false, true]) {
      let failFirst = (): void => undefined;
      const down = (): Response => new Response("", { status: 503 });
      const outcomes = [
        () => new Promise<Response>((resolve) => (failFirst = () => resolve(down()))),
        ...(newerFails ? [down] : []),
      ];
      const { server, calls } = fake(context, () => outcomes.shift()?.() ?? Response.json({ savedAt: 1 }));
      server.save("progress", { level: 1 });
      void server.flushSaves();
      for (let turn = 0; turn < 5; turn++) await settle();
      server.save("progress", { level: 2 });
      const newer = server.flushSaves();
      failFirst();
      await newer;
      server.save("settings", { volume: 0.5 });
      await server.flushSaves();
      const progress = calls
        .filter((call) => call.path === "/save" && call.body.slot === "progress")
        .map((call) => call.body.data);
      assert.deepEqual(
        progress,
        (newerFails ? [1, 2, 2] : [1, 2]).map((level) => JSON.stringify({ level })),
      );
    }
  });

  it("tells the player once when saves fail, and sends the unsaved data with the next save", async (context) => {
    const outcomes = [503, 503];
    const { server, calls, told } = fake(context, () => {
      const status = outcomes.shift();
      return status ? new Response("", { status }) : Response.json({ savedAt: 1 });
    });
    server.save("progress", { level: 1 });
    await server.flushSaves();
    server.save("settings", { volume: 0.5 });
    await server.flushSaves();
    server.save("settings", { volume: 0.6 });
    await server.flushSaves();
    assert.deepEqual(told, [TEXT.scores.saveFailed]);
    const saved = calls.filter((call) => call.path === "/save").map((call) => [call.body.slot, call.body.data]);
    assert.deepEqual(saved.slice(-2), [
      ["progress", JSON.stringify({ level: 1 })],
      ["settings", JSON.stringify({ volume: 0.6 })],
    ]);
  });

  it("sends a failed save again by itself with what the page holds then, waiting longer each time", async (context) => {
    context.mock.timers.enable({ apis: ["setTimeout", "Date"] });
    const outcomes = [down(), down()];
    let level = 1;
    const { server, calls } = fake(context, () => outcomes.shift() ?? kept(), undefined, undefined, {
      latestSave: () => ({ level }),
    });
    server.save("progress", { level });
    void server.flushSaves();
    await pass(context, 0);
    level = 2;
    await pass(context, SAVE_AGAIN_MS);
    level = 3;
    await pass(context, SAVE_AGAIN_MS);
    assert.equal(sentSaves(calls).length, 2);
    for (let again = 0; again < 4; again++) await pass(context, SAVE_AGAIN_MS);
    assert.deepEqual(
      sentSaves(calls),
      [1, 2, 3].map((sent) => ["progress", { level: sent }]),
    );
  });

  it("leaves a failed save for the page's next one where the page can't say what it holds now", async (context) => {
    context.mock.timers.enable({ apis: ["setTimeout", "Date"] });
    const { server, calls } = fake(context, down);
    server.save("progress", { level: 1 });
    void server.flushSaves();
    for (let again = 0; again < 2; again++) await pass(context, SAVE_AGAIN_MS);
    assert.equal(sentSaves(calls).length, 1);
  });

  it("still sends a failed save when the page's latestSave throws", async (context) => {
    context.mock.method(console, "error", () => {});
    const outcomes = [down()];
    const latestSave = (): never => assert.fail("latestSave broke");
    const { server, calls } = fake(context, () => outcomes.shift() ?? kept(), undefined, undefined, { latestSave });
    server.save("progress", { level: 1 });
    await server.flushSaves();
    await server.flushSaves();
    assert.deepEqual(sentSaves(calls), Array(2).fill(["progress", { level: 1 }]));
  });

  const RATE = boundedGain("coins", { perSecond: 1, allowance: 0 });
  const rules: Record<string, SaveCheck> = {
    "today's rules": RATE,
    "the rules of a server not updated yet": (held, heldAt, sent, now) => RATE(held, heldAt, sent, now),
  };
  for (const [whose, check] of Object.entries(rules))
    for (const [how, savesEverySeconds, retries] of [
      ["every three minutes", 180, false],
      ["every three minutes and again after a failure", 180, true],
      ["without a pause", 1, true],
    ] as const)
      for (const outage of ["refuses", "never answers"])
        it(`keeps every save by ${whose} after a server ${outage} for minutes, from a page saving ${how}`, async (context) => {
          context.mock.timers.enable({ apis: ["setTimeout", "Date"] });
          let second = 0;
          let held: { data: { coins: number }; at: number; spare: SpareTime } | null = null;
          const answers: number[] = [];
          const save = (body: Body): Response => {
            const data = JSON.parse(String(body.data)) as { coins: number };
            const spare: SpareTime = { before: held?.spare.after ?? {}, after: {} };
            const problem = check(held?.data ?? null, held?.at ?? null, data, second * 1_000, spare);
            answers.push(problem ? 422 : 200);
            if (problem) return refusal("save-implausible", 422);
            held = { data, at: second * 1_000, spare };
            return kept();
          };
          const { server } = fake(
            context,
            (_path, body) => {
              if (second < 175 || second >= 300) return save(body);
              return outage === "refuses" ? down() : never;
            },
            undefined,
            undefined,
            retries ? { latestSave: () => ({ coins: second }) } : {},
          );
          server.save("progress", { coins: 0 });
          await server.flushSaves();
          for (second = 1; second <= 900; second++) {
            context.mock.timers.tick(1_000);
            if (second % savesEverySeconds === 0) server.save("progress", { coins: second });
            for (let turn = 0; turn < 8; turn++) await settle();
          }
          assert.ok(answers.length > 3);
          assert.deepEqual(new Set(answers), new Set([200]));
        });

  it("drops a save made before the slot's first load, which may be a blank start", async (context) => {
    const { server, calls, told } = fake(context, (path) => (path === "/load" ? down() : kept()));
    server.save("progress", { level: 0 });
    await server.loadSave("progress");
    await server.flushSaves();
    assert.deepEqual(sentSaves(calls), []);
    assert.deepEqual(told, [TEXT.scores.saveBeforeLoad]);
  });

  for (const fault of ["no-token", "token-expired", "nonce-unknown", "token-invalid", "secret-unset", "rules-invalid"])
    it(`keeps a save that fails with ${fault} and sends it with the next one`, async (context) => {
      let failing = true;
      const { server, calls } = fake(
        context,
        () => (failing ? refusal(fault) : kept()),
        (nonce) => (failing && fault === "no-token" ? new Error("the space is still loading") : nonce),
      );
      server.save("progress", { level: 1 });
      await server.flushSaves();
      failing = false;
      calls.length = 0;
      server.save("settings", { volume: 1 });
      await server.flushSaves();
      assert.deepEqual(sentSaves(calls), [
        ["progress", { level: 1 }],
        ["settings", { volume: 1 }],
      ]);
    });

  for (const silent of ["server", "app's token"])
    it(`carries on with later saves when the ${silent} never answers`, async (context) => {
      context.mock.timers.enable({ apis: ["setTimeout", "Date"] });
      const silences = [silent];
      const once = (who: string): boolean => silences[0] === who && silences.pop() !== undefined;
      const { server, calls } = fake(
        context,
        () => (once("server") ? never : kept()),
        (nonce) => (once("app's token") ? never : nonce),
      );
      server.save("progress", { level: 1 });
      void server.flushSaves();
      await pass(context, 0);
      server.save("progress", { level: 2 });
      void server.flushSaves();
      await pass(context, SERVER_WAIT_MS);
      assert.deepEqual(sentSaves(calls).at(-1), ["progress", { level: 2 }]);
    });

  it("saves every slot of a batch though the page's onSaved throws on the first", async (context) => {
    context.mock.method(console, "error", () => {});
    const onSaved = (): never => assert.fail("onSaved broke");
    const { server, calls } = fake(context, kept, undefined, undefined, { onSaved });
    server.save("progress", { level: 1 });
    server.save("settings", { volume: 1 });
    await server.flushSaves();
    assert.deepEqual(sentSaves(calls), [
      ["progress", { level: 1 }],
      ["settings", { volume: 1 }],
    ]);
  });

  it("never saves over a slot whose stored save hasn't loaded, tells the player, and saves once it has", async (context) => {
    let answers = false;
    const { server, calls, told } = fake(context, (path) => {
      if (path !== "/load") return kept();
      return answers ? Response.json({ data: JSON.stringify({ level: 9 }), savedAt: 1, now: 2 }) : down();
    });
    const unanswered = server.loadSave("progress");
    server.save("progress", { level: 0 });
    await unanswered;
    server.save("progress", { level: 0 });
    await server.flushSaves();
    assert.deepEqual(sentSaves(calls), []);
    assert.deepEqual(told, [TEXT.scores.saveBeforeLoad]);
    answers = true;
    await server.loadSave("progress");
    server.save("progress", { level: 10 });
    await server.flushSaves();
    assert.deepEqual(sentSaves(calls), [["progress", { level: 10 }]]);
    answers = false;
    await server.loadSave("progress");
    server.save("progress", { level: 11 });
    await server.flushSaves();
    assert.deepEqual(sentSaves(calls).at(-1), ["progress", { level: 11 }]);
  });

  it("drops a save the server refuses for its data, rather than sending it again with every later save", async (context) => {
    const outcomes = [refusal("too-many-slots", 422)];
    const { server, calls } = fake(context, () => outcomes.shift() ?? Response.json({ savedAt: 1 }));
    server.save("slot-17", { level: 1 });
    await server.flushSaves();
    server.save("progress", { level: 2 });
    await server.flushSaves();
    const saved = calls.filter((call) => call.path === "/save").map((call) => call.body.slot);
    assert.deepEqual(saved, ["slot-17", "progress"]);
  });

  it("keeps a save the server's per-player limit refuses and sends it with the next save", async (context) => {
    const outcomes = [refusal("player-rate-limited", 429)];
    const { server, calls } = fake(context, () => outcomes.shift() ?? Response.json({ savedAt: 1 }));
    server.save("progress", { level: 1 });
    await server.flushSaves();
    server.save("settings", { volume: 0.5 });
    await server.flushSaves();
    const saved = calls.filter((call) => call.path === "/save").map((call) => call.body.slot);
    assert.deepEqual(saved, ["progress", "progress", "settings"]);
  });

  it("sends the player's name with a save and hands the page its place on each board the save feeds", async (context) => {
    const places: unknown[] = [];
    const boards = { "progress-level": { rank: 3, score: 12 } };
    const { server, calls } = fake(context, () => Response.json({ savedAt: 1, boards }), undefined, undefined, {
      onSaved: (slot, placed) => void places.push([slot, placed]),
    });
    server.save("progress", { level: 12 });
    await server.flushSaves();
    assert.equal(calls.find((call) => call.path === "/save")?.body.name, "Anna");
    assert.deepEqual(places, [["progress", boards]]);
  });

  it("tells the player the world turned a save down, logs the world's reason and doesn't send it again", async (context) => {
    const reason = "coins rose past 90, the most the time since the last save allows";
    const outcomes = [Response.json({ refused: "save-implausible", detail: "kept the old save", reason }, { status: 422 })];
    const { server, calls, told, warned } = fake(context, () => outcomes.shift() ?? Response.json({ savedAt: 1 }));
    server.save("progress", { coins: 500 });
    await server.flushSaves();
    await server.flushSaves();
    assert.deepEqual(told, [TEXT.scores.saveRefused]);
    assert.deepEqual(warned, [TEXT.scores.refused("save-implausible", "kept the old save", reason)]);
    assert.equal(calls.filter((call) => call.path === "/save").length, 1);
  });

  it("reads a save board with no token, and refuses an answer it can't read", async (context) => {
    const rows = [{ rank: 1, name: "Ben", score: 8 }];
    const answers = [Response.json({ rows, refreshedAt: 5 }), Response.json({ rows: [{ rank: 1 }], refreshedAt: 5 })];
    const { server, calls } = fake(context, () => answers.shift() ?? assert.fail());
    assert.deepEqual(await server.readSaveBoard("progress-level", { limit: 3 }), { ok: true, value: { rows, refreshedAt: 5 } });
    assert.deepEqual(calls, [{ path: "/save-board", body: { board: "progress-level", limit: 3 } }]);
    const unreadable = await server.readSaveBoard("progress-level");
    assert.equal(!unreadable.ok && unreadable.reason, "unreadable-answer");
  });

  it("sends nothing for data with no JSON form, and says why", async (context) => {
    const { server, calls, warned } = fake(context, assert.fail);
    server.save("progress", undefined);
    await server.flushSaves();
    assert.equal(calls.length, 0);
    assert.deepEqual(warned, [TEXT.scores.unsavable("progress")]);
  });

  it("keeps later saves going after one fails on an error, and logs it once", async (context) => {
    const errors: string[] = [];
    context.mock.method(console, "error", (line: string) => void errors.push(line));
    const outcomes = [503, 503];
    const { server, calls } = fake(
      context,
      () => {
        const status = outcomes.shift();
        return status ? new Response("", { status }) : Response.json({ savedAt: 1 });
      },
      undefined,
      () => {
        throw new Error("tell broke");
      },
    );
    for (const level of [1, 2, 3]) {
      server.save("progress", { level });
      await server.flushSaves();
    }
    assert.deepEqual(
      calls.filter((call) => call.path === "/save").map((call) => call.body.data),
      [1, 2, 3].map((level) => JSON.stringify({ level })),
    );
    assert.deepEqual(errors, [TEXT.scores.savingCrashed("tell broke")]);
  });
});
