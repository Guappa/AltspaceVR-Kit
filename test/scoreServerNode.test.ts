import assert from "node:assert/strict";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import { dropAndMergeGame } from "../src/features/dropAndMerge/game.ts";
import { scoreServer } from "../src/features/scoreServer.ts";
import type { GameDefinition } from "../template/score-server/src/core/runs.ts";
import { DEALS } from "../template/score-server/src/deals.ts";
import { DROP_AND_MERGE_RULES, GAMES as TEMPLATE_GAMES } from "../template/score-server/src/games.ts";
import { LEDGER } from "../template/score-server/src/ledger.ts";
import { SAVES } from "../template/score-server/src/world/saves.ts";
import { addressKey } from "../template/score-server/src/core/addresses.ts";
import { type BucketLimits, bucketLimiter } from "../template/score-server/src/core/rateLimit.ts";
import {
  callerAddress,
  hopsWarning,
  listenHost,
  type NodeLimits,
  type RunningServer,
  startServer,
} from "../template/score-server/src/node/server.ts";
import {
  appScene,
  type Body,
  clockedServer,
  localSigner,
  NONCE_SECRET,
  ORIGIN,
  type Posted,
  postTo,
  tokenFrom,
  WORLD_ID,
} from "./support/scoreServerRig.ts";

const BOUNDS = { maxScorePerRun: 50, maxRunsPerMinute: 10, maxGainPerDay: 500 };
const replays = { tight: 0 };
const GAMES: Record<string, GameDefinition> = {
  // scored by the server alone: one point per input that names the run's seed
  stack: { bounds: BOUNDS, ranking: "best", replay: (seed, inputs) => inputs.filter((input) => input === seed).length },
  sprint: { bounds: BOUNDS, ranking: "total" },
  podium: { bounds: BOUNDS, ranking: "best", shown: 2 },
  "drop-and-merge": TEMPLATE_GAMES["drop-and-merge"]!,
  tight: {
    bounds: { maxScorePerRun: 1, maxRunsPerMinute: 2, maxGainPerDay: 1 },
    ranking: "best",
    replay: (seed, inputs) => {
      replays.tight += 1;
      return inputs.filter((input) => input === seed).length;
    },
  },
};

describe("the Node score server, over real HTTP", () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "score-server-"));
  let signer: Awaited<ReturnType<typeof localSigner>>;
  let server: RunningServer;

  const start = async (limits: Partial<NodeLimits> = { burst: 10_000 }, playerLimits?: BucketLimits): Promise<RunningServer> =>
    startServer({
      worldId: WORLD_ID,
      worldOrigin: ORIGIN,
      games: GAMES,
      ledger: LEDGER,
      deals: DEALS,
      saves: SAVES,
      verifySignature: signer.verifySignature,
      dataDir,
      port: 0,
      nonceSecret: NONCE_SECRET,
      limits,
      playerLimits,
    });
  const post = (route: string, body: Body, at: RunningServer = server): Promise<Posted> => postTo(at, route, body);
  const nonce = async (): Promise<string> => String((await post("/nonce", {})).body.nonce);
  const tokenFor = async (subject: string): Promise<string> => signer.sign(subject, await nonce());
  const startRun = async (): Promise<{ runId: string; seed: string }> => {
    const { nonce: runId, seed } = (await post("/nonce", {})).body;
    return { runId: String(runId), seed: String(seed) };
  };

  before(async () => {
    signer = await localSigner();
    server = await start();
  });
  after(async () => {
    await server.close();
    fs.rmSync(dataDir, { recursive: true, force: true });
  });

  it("answers a preflight for the world's own address only", async () => {
    const response = await fetch(`${server.url}/run`, { method: "OPTIONS", headers: { Origin: ORIGIN } });
    assert.equal(response.status, 204);
    assert.equal(response.headers.get("access-control-allow-origin"), ORIGIN);
  });

  it("scores a replayed run itself and keys it by the token's subject, whatever the body claims", async () => {
    const token = await tokenFor("account-anna");
    const { runId, seed } = await startRun();
    const inputs = [seed, seed, seed, seed, "chosen"];
    const run = { token, game: "stack", runId, score: 50, inputs, name: "Anna" };
    const answer = await post("/run", { ...run, seed: "chosen", sub: "account-ben", player: "account-ben" });
    assert.deepEqual(answer.body, { score: 4, best: 4, total: 4, rank: 1, duplicate: false });
    assert.equal(answer.origin, ORIGIN);
    const board = await post("/board", { token: await tokenFor("account-ben"), game: "stack" });
    assert.deepEqual(board.body, { rows: [{ rank: 1, name: "Anna", score: 4, mine: false }], mine: { rank: null, score: null } });
  });

  it("answers no more of a board than its game shows, whatever limit a caller asks, and the caller's own place past it", async () => {
    for (const [place, subject] of ["account-first", "account-second", "account-third"].entries()) {
      const run = { token: await tokenFor(subject), game: "podium", runId: `podium-${place}`, score: 10 - place, name: subject };
      assert.equal((await post("/run", run)).status, 200);
    }
    const board = await post("/board", { token: await tokenFor("account-third"), game: "podium", limit: 100 });
    assert.deepEqual(board.body, {
      rows: [
        { rank: 1, name: "account-first", score: 10, mine: false },
        { rank: 2, name: "account-second", score: 9, mine: false },
      ],
      mine: { rank: 3, score: 8 },
    });
  });

  it("replays a drop-and-merge run with its own copy of the kit's code to the score the page's game made", async () => {
    const { runId, seed } = await startRun();
    const page = dropAndMergeGame(DROP_AND_MERGE_RULES);
    const state = page.newGame(seed);
    const inputs: [number, number][] = [];
    // drops at alternate sides every half second fill the container until a piece stays above the line
    while (!state.over && state.tick < 60_000) {
      if (state.tick % 30 === 0) {
        const drop = (inputs.length % 2) * DROP_AND_MERGE_RULES.width;
        inputs.push([state.tick, drop]);
        page.applyInput(state, drop);
      }
      page.step(state);
    }
    assert.ok(state.over && state.score > 0, `the run ended at tick ${state.tick} with ${state.score}`);
    const run = { token: await tokenFor("account-dora"), game: "drop-and-merge", runId, score: 1, inputs };
    const answer = await post("/run", run);
    assert.deepEqual([answer.status, answer.body.score], [200, state.score]);
  });

  it("replays only a run the server started, once across every player", async () => {
    const pageMade = { token: await tokenFor("account-ben"), game: "stack", runId: "run-made-up", inputs: ["s"] };
    assert.deepEqual((await post("/run", { ...pageMade, seed: "s" })).body.refused, "run-not-started");
    const { runId, seed } = await startRun();
    const first = await post("/run", { token: await tokenFor("account-ben"), game: "stack", runId, inputs: [seed] });
    assert.equal(first.body.score, 1);
    const borrowed = await post("/run", { token: await tokenFor("account-cleo"), game: "stack", runId, inputs: [seed] });
    assert.deepEqual([borrowed.status, borrowed.body.refused], [422, "run-not-started"]);
    const retried = await post("/run", { token: await tokenFor("account-ben"), game: "stack", runId, inputs: [seed] });
    assert.deepEqual([retried.body.score, retried.body.duplicate], [1, true]);
  });

  it("replays a run id once even when it is refused, and replays nothing for a player past the minute's runs or the day's gain", async () => {
    const tight = async (subject: string, runId: string, inputs: string[]): Promise<Posted> =>
      post("/run", { token: await tokenFor(subject), game: "tight", runId, inputs });
    const outOfBounds = await startRun();
    const refusedOnce = await tight("account-eve", outOfBounds.runId, [outOfBounds.seed, outOfBounds.seed]);
    assert.deepEqual([refusedOnce.status, refusedOnce.body.refused], [422, "score-out-of-bounds"]);
    for (let again = 0; again < 3; again++) {
      const resent = await tight("account-eve", outOfBounds.runId, [outOfBounds.seed, outOfBounds.seed]);
      assert.deepEqual([resent.status, resent.body.refused], [422, "run-not-started"]);
    }
    assert.equal(replays.tight, 1);
    const second = await startRun();
    assert.equal((await tight("account-eve", second.runId, [second.seed, second.seed])).body.refused, "score-out-of-bounds");
    const third = await startRun();
    assert.deepEqual((await tight("account-eve", third.runId, [third.seed])).body.refused, "too-many-runs");
    assert.equal(replays.tight, 2);
    const eveBoard = await post("/board", { token: await tokenFor("account-eve"), game: "tight" });
    assert.deepEqual(eveBoard.body, { rows: [], mine: { rank: null, score: null } });
    const scored = await startRun();
    assert.equal((await tight("account-finn", scored.runId, [scored.seed])).body.score, 1);
    const pastTheDay = await startRun();
    assert.deepEqual((await tight("account-finn", pastTheDay.runId, [pastTheDay.seed])).body.refused, "daily-gain-exceeded");
    assert.equal(replays.tight, 3);
  });

  it("answers an inherited name as no such game, and a body naming a refusal as the request it is", async () => {
    for (const game of ["constructor", "toString", "__proto__"]) {
      const answer = await post("/run", { token: "t", game, runId: "run-1", score: 1 });
      assert.deepEqual([answer.status, answer.body.refused], [404, "unknown-game"]);
    }
    const posing = await post("/load", { refused: "busy" });
    assert.deepEqual([posing.status, posing.body.refused, posing.body.field], [400, "bad-request", "token"]);
  });

  it("keeps up to 16 slots a player, refuses a new one past them and still overwrites one held", async () => {
    const save = async (slot: string): Promise<{ status: number; body: Body }> =>
      post("/save", { token: await tokenFor("account-slots"), slot, data: "{}" });
    for (let slot = 0; slot < 16; slot++) assert.equal((await save(`slot-${slot}`)).status, 200);
    const past = await save("slot-16");
    assert.deepEqual([past.status, past.body.refused], [422, "too-many-slots"]);
    assert.equal((await save("slot-3")).status, 200);
  });

  it("stamps each save with the server's clock and answers it with the server's now, null for a slot never saved", async () => {
    let clock = Date.now();
    const clocked = await clockedServer(signer.verifySignature, () => clock);
    try {
      const call = async (route: string, body: Body): Promise<Body> =>
        (await postTo(clocked, route, { ...body, token: await tokenFrom(clocked, signer.sign, "account-gus") })).body;
      assert.deepEqual(await call("/load", { slot: "journal" }), { data: null, savedAt: null, saveId: null, now: clock });
      const firstSave = clock;
      assert.deepEqual(await call("/save", { slot: "journal", data: '{"pages":2}', saveId: "visit.1" }), {
        savedAt: firstSave,
        boards: {},
      });
      clock += 90_000;
      assert.deepEqual(await call("/load", { slot: "journal" }), {
        data: '{"pages":2}',
        savedAt: firstSave,
        saveId: "visit.1",
        now: clock,
      });
      assert.deepEqual(await call("/save", { slot: "journal", data: '{"pages":5}' }), { savedAt: clock, boards: {} });
      clock += 30_000;
      const loaded = await call("/load", { slot: "journal" });
      assert.deepEqual([loaded.savedAt, Number(loaded.now) - Number(loaded.savedAt)], [firstSave + 90_000, 30_000]);
    } finally {
      await clocked.close();
    }
  });

  it("refuses the same token twice, and a token for another world", async () => {
    const token = await tokenFor("account-anna");
    assert.equal((await post("/load", { token, slot: "progress" })).status, 200);
    const again = await post("/load", { token, slot: "progress" });
    assert.deepEqual([again.status, again.body.refused], [401, "nonce-unknown"]);
    const elsewhere = await post("/load", {
      token: await signer.sign("account-anna", await nonce(), "sq-world:9999"),
      slot: "progress",
    });
    assert.deepEqual([elsewhere.status, elsewhere.body.refused], [401, "token-wrong-world"]);
  });

  it("keeps runs, boards and saves through a restart, without counting a run twice or taking a spent nonce, and takes an unspent one issued before it", async () => {
    const first = await post("/run", { token: await tokenFor("account-cleo"), game: "sprint", runId: "run-7", score: 30 });
    assert.equal(first.body.total, 30);
    assert.equal(
      (await post("/save", { token: await tokenFor("account-cleo"), slot: "progress", data: '{"level":3}' })).status,
      200,
    );
    const issuedBefore = await nonce();
    const spentBefore = await tokenFor("account-cleo");
    assert.equal((await post("/load", { token: spentBefore, slot: "progress" })).status, 200);
    await server.close();
    server = await start();
    const retried = await post("/run", { token: await tokenFor("account-cleo"), game: "sprint", runId: "run-7", score: 30 });
    assert.deepEqual([retried.body.total, retried.body.duplicate, retried.body.rank], [30, true, 1]);
    const woken = await post("/load", { token: await signer.sign("account-cleo", issuedBefore), slot: "progress" });
    assert.equal(woken.body.data, '{"level":3}');
    assert.ok(
      typeof woken.body.savedAt === "number" && typeof woken.body.now === "number" && woken.body.now >= woken.body.savedAt,
    );
    const replayed = await post("/load", { token: spentBefore, slot: "progress" });
    assert.deepEqual([replayed.status, replayed.body.refused], [401, "nonce-unknown"]);
  });

  it("refuses a save too large for a slot and a body too large to read, each with its reason", async () => {
    const tooBig = await post("/save", { token: await tokenFor("account-anna"), slot: "progress", data: "x".repeat(65 * 1024) });
    assert.deepEqual([tooBig.status, tooBig.body.refused], [413, "save-too-large"]);
    const huge = await post("/save", { token: "t", slot: "progress", data: "x".repeat(200 * 1024) });
    assert.deepEqual([huge.status, huge.body.refused], [413, "too-large"]);
    assert.equal(typeof huge.body.detail, "string");
  });

  it("serves the kit's page helper end to end, with the app's token made for each nonce", async () => {
    const page = scoreServer(appScene(signer.sign, "account-dev", "Dev"), { url: server.url, tell: assert.fail });
    const started = await page.startRun();
    assert.ok(started.ok);
    const { runId, seed } = started.value;
    const run = await page.submitRun({ game: "stack", runId, inputs: Array(6).fill(seed) });
    assert.deepEqual(run, { ok: true, value: { score: 6, best: 6, total: 6, rank: 1, duplicate: false } });
    page.save("progress", { level: 9 });
    await page.flushSaves();
    const loaded = await page.loadSave("progress");
    assert.ok(loaded.ok && typeof loaded.value.savedAt === "number" && loaded.value.now >= loaded.value.savedAt);
    assert.deepEqual(loaded.value.data, { level: 9 });
    const empty = await page.loadSave("never-saved");
    assert.deepEqual(empty.ok && [empty.value.data, empty.value.savedAt], [null, null]);
    const board = await page.readBoard("stack", { limit: 1 });
    assert.deepEqual(board.ok && board.value, {
      rows: [{ rank: 1, name: "Dev", score: 6, mine: true }],
      mine: { rank: 1, score: 6 },
    });
  });

  it("turns away an address past its burst before reading the body, with its reason", async () => {
    const limited = await start({ burst: 2, perSecond: 0.001 });
    try {
      const statuses = [];
      for (let ask = 0; ask < 3; ask++) statuses.push((await post("/nonce", {}, limited)).status);
      assert.deepEqual(statuses, [200, 200, 429]);
      const refused = await post("/nonce", {}, limited);
      assert.deepEqual([refused.body.refused, refused.origin], ["rate-limited", ORIGIN]);
    } finally {
      await limited.close();
    }
  });

  it("turns away a player past their burst on every route that takes a token, while another player is still served", async () => {
    const limited = await start({ burst: 10_000 }, { burst: 2, perSecond: 0.001, mostCallers: 100 });
    try {
      const ask = async (subject: string, route: string, body: Body = {}): Promise<Posted> =>
        post(
          route,
          { ...body, token: await signer.sign(subject, String((await post("/nonce", {}, limited)).body.nonce)) },
          limited,
        );
      assert.equal((await ask("account-busy", "/account")).status, 200);
      assert.equal((await ask("account-busy", "/ledger/balance")).status, 200);
      const refused = await ask("account-busy", "/access");
      assert.deepEqual([refused.status, refused.body.refused], [429, "player-rate-limited"]);
      assert.equal((await ask("account-calm", "/access")).status, 200);
    } finally {
      await limited.close();
    }
  });

  it("refuses a method it never serves before reading the body, and counts a preflight against the limit", async () => {
    const limited = await start({ burst: 2, perSecond: 0.001 });
    try {
      const put = await fetch(`${limited.url}/save`, { method: "PUT", headers: { Origin: ORIGIN }, body: "x".repeat(100_000) });
      assert.deepEqual([put.status, ((await put.json()) as Body).refused], [404, "no-such-route"]);
      const preflight = (): Promise<number> =>
        fetch(`${limited.url}/run`, { method: "OPTIONS", headers: { Origin: ORIGIN } }).then((response) => response.status);
      assert.deepEqual([await preflight(), await preflight(), await preflight()], [204, 204, 429]);
    } finally {
      await limited.close();
    }
  });

  it("closes a connection whose body arrives too slowly", async () => {
    const slow = await start({ requestTimeoutMs: 600 });
    try {
      const socket = net.connect(Number(new URL(slow.url).port), "localhost");
      socket.write("POST /save HTTP/1.1\r\nHost: localhost\r\nContent-Type: application/json\r\nContent-Length: 100\r\n\r\n{");
      const answer = await new Promise<string>((resolve) => {
        let heard = "";
        socket.on("data", (chunk) => (heard += String(chunk)));
        socket.on("close", () => resolve(heard));
      });
      assert.match(answer, /^HTTP\/1\.1 408/);
    } finally {
      await slow.close();
    }
  });
});

describe("the Node host's address limit", () => {
  it("serves a burst, refills over time, and forgets the address heard from longest ago past its cap", () => {
    const allow = bucketLimiter({ burst: 2, perSecond: 1, mostCallers: 1 });
    assert.deepEqual([allow("a", 0), allow("a", 0), allow("a", 0)], [true, true, false]);
    assert.equal(allow("a", 1_000), true);
    assert.equal(allow("a", 1_000), false);
    assert.equal(allow("b", 1_000), true);
    assert.equal(allow("a", 1_000), true);
  });
});

describe("the Node host's front door", () => {
  it("listens on loopback alone behind a proxy, so nothing but the proxy can name a caller's address", async () => {
    assert.equal(listenHost({ trustProxy: true }), "127.0.0.1");
    assert.equal(listenHost({ trustProxy: true, host: "0.0.0.0" }), "0.0.0.0");
    assert.equal(listenHost({}), undefined);
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "score-server-proxied-"));
    const { verifySignature } = await localSigner();
    const proxied = await startServer({
      worldId: WORLD_ID,
      worldOrigin: ORIGIN,
      games: GAMES,
      ledger: LEDGER,
      deals: DEALS,
      saves: SAVES,
      verifySignature,
      dataDir,
      port: 0,
      nonceSecret: NONCE_SECRET,
      trustProxy: true,
    });
    try {
      assert.equal(new URL(proxied.url).hostname, "127.0.0.1");
    } finally {
      await proxied.close();
      fs.rmSync(dataDir, { recursive: true, force: true });
    }
  });

  it("reads X-Forwarded-For only from a nearby proxy, the entry the trusted hops say", () => {
    assert.equal(callerAddress("10.0.0.9", "203.0.113.7", 1), "203.0.113.7");
    assert.equal(callerAddress("10.0.0.9", "::ffff:203.0.113.7", 1), "::ffff:203.0.113.7");
    assert.equal(callerAddress("6.6.6.6, 198.51.100.2", "127.0.0.1", 1), "198.51.100.2");
    assert.equal(callerAddress("6.6.6.6, 198.51.100.2, 172.20.0.3", "::ffff:10.1.2.3", 2), "198.51.100.2");
    assert.equal(callerAddress("198.51.100.2", "192.168.1.4", 2), "192.168.1.4");
    assert.equal(callerAddress("198.51.100.2", "127.0.0.1", 0), "127.0.0.1");
  });

  it("warns that more than one trusted hop is safe only behind a proxy locked to the one in front", () => {
    assert.match(hopsWarning(true, 2) ?? "", /TRUSTED_HOPS is 2.*solely from the one in front/);
    assert.equal(hopsWarning(true, 1), null);
    assert.equal(hopsWarning(false, 2), null);
  });

  it("counts an IPv6 caller by its /64 and an IPv4 one whole", () => {
    assert.equal(addressKey("2001:db8:0:1:aaaa::1"), "2001:db8:0:1::/64");
    assert.equal(addressKey("2001:DB8:0:1:ffff:ffff:ffff:ffff"), "2001:db8:0:1::/64");
    assert.equal(addressKey("2001:db8::7"), "2001:db8:0:0::/64");
    assert.equal(addressKey("fe80::1%eth0"), "fe80:0:0:0::/64");
    assert.equal(addressKey("::ffff:198.51.100.2"), "198.51.100.2");
    assert.equal(addressKey("198.51.100.2"), "198.51.100.2");
  });

  it("counts an IPv4-mapped IPv6 caller by its IPv4 address, in any spelling", () => {
    assert.equal(addressKey("::ffff:c633:6402"), "198.51.100.2");
    assert.equal(addressKey("::FFFF:C633:6403"), "198.51.100.3");
    assert.equal(addressKey("0:0:0:0:0:ffff:198.51.100.4"), "198.51.100.4");
    assert.equal(addressKey("::ffff:0:c633:6402"), "0:0:0:0::/64");
    assert.equal(addressKey("2001:db8::198.51.100.2"), "2001:db8:0:0::/64");
  });
});
