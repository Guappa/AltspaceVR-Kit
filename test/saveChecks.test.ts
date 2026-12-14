import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { after, before, describe, it } from "node:test";
import { SAVE_BOARD_REFRESH_MS } from "../template/score-server/src/core/saveBoards.ts";
import type { RunningServer } from "../template/score-server/src/node/server.ts";
import { worldCopyProblems } from "../template/score-server/scripts/check-world-copy.ts";
import { SAVES } from "../template/score-server/src/world/saves.ts";
import { type Body, clockedServer, localSigner, type Posted, postTo, type Signer, tokenFrom } from "./support/scoreServerRig.ts";

const HOUR_MS = 60 * 60 * 1000;
const garden = (seeds: number, harvests: number): string => JSON.stringify({ seeds, harvests });

describe("a world's save checks and the boards its saves feed, over real HTTP", () => {
  let sign: Signer;
  let verifySignature: Parameters<typeof clockedServer>[0];
  let clock = Date.now();
  let server: (RunningServer & { dataDir: string }) | undefined;
  const at = (): RunningServer & { dataDir: string } => server ?? assert.fail("no server started");

  const save = async (subject: string, data: string, name = subject): Promise<Posted> =>
    postTo(at(), "/save", { token: await tokenFrom(at(), sign, subject), slot: "garden", data, name });
  const load = async (subject: string): Promise<Body> =>
    (await postTo(at(), "/load", { token: await tokenFrom(at(), sign, subject), slot: "garden" })).body;
  const top = async (board: string): Promise<Body> => (await postTo(at(), "/save-board", { board })).body;

  before(async () => {
    ({ sign, verifySignature } = await localSigner());
  });

  // each test on a server of its own, so one test's saves never rank in another's boards
  const fresh = async (): Promise<void> => {
    await server?.close();
    clock = Date.now();
    server = await clockedServer(verifySignature, () => clock);
  };
  after(() => server?.close());

  it("keeps an honest save and refuses a gain past the time since the last save, or a count that fell, keeping the stored save", async () => {
    await fresh();
    assert.equal((await save("account-ada", garden(10, 1))).status, 200);
    clock += 60_000;
    // 10 stored, 60 s at one a second and the allowance of 20 make 90 the most
    const greedy = await save("account-ada", garden(91, 1));
    assert.deepEqual([greedy.status, greedy.body.refused], [422, "save-implausible"]);
    assert.match(String(greedy.body.reason), /seeds/);
    assert.equal((await load("account-ada")).data, garden(10, 1));
    assert.equal((await save("account-ada", garden(90, 1))).status, 200);
    const rolledBack = await save("account-ada", garden(90, 0));
    assert.deepEqual([rolledBack.status, rolledBack.body.refused], [422, "save-implausible"]);
    assert.match(String(rolledBack.body.reason), /harvests/);
    assert.equal((await load("account-ada")).data, garden(90, 1));
  });

  it("ranks a kept save on its boards and answers the player's own place, while a refused save moves nothing", async () => {
    await fresh();
    const first = await save("account-anna", garden(10, 5), "Anna");
    assert.deepEqual(first.body.boards, { "garden-harvests": { rank: 1, score: 5 }, "garden-seeds": { rank: 1, score: 10 } });
    const second = await save("account-ben", garden(4, 8), "Ben");
    assert.deepEqual(second.body.boards, { "garden-harvests": { rank: 1, score: 8 }, "garden-seeds": { rank: 2, score: 4 } });
    const ranked = [
      { rank: 1, name: "Ben", score: 8 },
      { rank: 2, name: "Anna", score: 5 },
    ];
    assert.deepEqual((await top("garden-harvests")).rows, ranked);
    assert.equal((await save("account-ben", garden(4, 3), "Ben")).status, 422);
    assert.deepEqual((await top("garden-harvests")).rows, ranked);
  });

  it("lets no route set a save board's score: runs and the token board don't know it", async () => {
    await fresh();
    const token = (): Promise<string> => tokenFrom(at(), sign, "account-cat");
    const run = await postTo(at(), "/run", { token: await token(), game: "garden-harvests", runId: "run-1", score: 999 });
    assert.deepEqual([run.status, run.body.refused], [404, "unknown-game"]);
    const board = await postTo(at(), "/board", { token: await token(), game: "garden-harvests" });
    assert.deepEqual([board.status, board.body.refused], [404, "unknown-game"]);
    assert.deepEqual((await postTo(at(), "/save-board", { board: "nothing-feeds-this" })).body.refused, "unknown-game");
  });

  it("rebuilds a board no more often than its refresh, writes nothing on a read, and projects an absent player's total up to the cap", async () => {
    await fresh();
    const savedAt = clock;
    await save("account-dev", garden(10, 1), "Dev");
    const database = new DatabaseSync(path.join(at().dataDir, "scores.sqlite"), { readOnly: true });
    const version = (): unknown => database.prepare("PRAGMA data_version").get()?.data_version;
    const unwritten = version();
    clock += 60_000;
    assert.deepEqual(await top("garden-seeds"), { rows: [{ rank: 1, name: "Dev", score: 10 }], refreshedAt: savedAt });
    clock += SAVE_BOARD_REFRESH_MS;
    const refreshed = await top("garden-seeds");
    assert.deepEqual(refreshed, { rows: [{ rank: 1, name: "Dev", score: 10 + (clock - savedAt) / 1000 }], refreshedAt: clock });
    clock += 9 * HOUR_MS;
    assert.deepEqual((await top("garden-seeds")).rows, [{ rank: 1, name: "Dev", score: 10 + (8 * HOUR_MS) / 1000 }]);
    assert.equal(version(), unwritten);
    clock = Date.now();
    await save("account-eve", garden(1, 0), "Eve");
    assert.notEqual(version(), unwritten);
    assert.equal((await load("account-dev")).data, garden(10, 1));
    database.close();
  });
});

describe("the world's shared save code, copied between the page and the server", () => {
  const folders = (): [string, string] => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "world-copy-"));
    const [server, page] = [path.join(root, "server"), path.join(root, "page")];
    for (const folder of [server, page]) {
      fs.mkdirSync(folder);
      fs.writeFileSync(path.join(folder, "saves.ts"), 'import { allOf } from "./saveRules.ts";\n');
      fs.writeFileSync(path.join(folder, "saveRules.ts"), "export const allOf = 1;\n");
    }
    return [server, page];
  };

  it("passes two copies alike byte for byte", () => {
    assert.deepEqual(worldCopyProblems(...folders()), []);
  });

  it("names a file that differs, one missing on either side, and an import that leaves the folder", () => {
    const [server, page] = folders();
    fs.writeFileSync(path.join(page, "saveRules.ts"), "export const allOf = 2;\n");
    fs.writeFileSync(path.join(server, "extra.ts"), 'import { GAMES } from "../games.ts";\n');
    fs.writeFileSync(path.join(page, "pageOnly.ts"), "\n");
    const problems = worldCopyProblems(server, page).join("\n");
    assert.match(problems, /saveRules\.ts differs/);
    assert.match(problems, /extra\.ts imports \.\.\/games\.ts, outside the folder/);
    assert.match(problems, /extra\.ts is missing from/);
    assert.match(problems, /pageOnly\.ts is only in/);
  });

  it("ships the template listing no slots, so a world's saves keep as before until it lists its own", () => {
    assert.deepEqual(SAVES, {});
  });

  it("passes the template's own world folder: it imports nothing outside itself", () => {
    const world = path.join(import.meta.dirname, "..", "template", "score-server", "src", "world");
    assert.deepEqual(worldCopyProblems(world, world), []);
  });
});
