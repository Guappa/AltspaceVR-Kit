import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { after, before, describe, it } from "node:test";
import { BOARD_SIZE } from "../template/score-server/src/core/board.ts";
import { SAVE_BOARD_REFRESH_MS, saveBoards } from "../template/score-server/src/core/saveBoards.ts";
import type { KeptSave } from "../template/score-server/src/core/store.ts";
import type { RunningServer } from "../template/score-server/src/node/server.ts";
import { worldCopyProblems } from "../template/score-server/scripts/check-world-copy.ts";
import { numberAt } from "../template/score-server/src/world/saveRules.ts";
import { SAVES } from "../template/score-server/src/world/saves.ts";
import { type Body, clockedServer, localSigner, type Posted, postTo, type Signer, tokenFrom } from "./support/scoreServerRig.ts";

const HOUR_MS = 60 * 60 * 1000;
const progress = (coins: number, level: number): string => JSON.stringify({ coins, level });
// one more player than a board shows, so the best is always one past the top list
const PLAYER_IDS = [...Array(BOARD_SIZE + 1).keys()].map((index) => `player-${index}`);

describe("a world's save checks and the boards its saves feed, over real HTTP", () => {
  let sign: Signer;
  let verifySignature: Parameters<typeof clockedServer>[0];
  let clock = Date.now();
  let server: (RunningServer & { dataDir: string }) | undefined;
  const at = (): RunningServer & { dataDir: string } => server ?? assert.fail("no server started");

  const save = async (subject: string, data: string, name = subject): Promise<Posted> =>
    postTo(at(), "/save", { token: await tokenFrom(at(), sign, subject), slot: "progress", data, name });
  const load = async (subject: string): Promise<Body> =>
    (await postTo(at(), "/load", { token: await tokenFrom(at(), sign, subject), slot: "progress" })).body;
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
    assert.equal((await save("account-ada", progress(10, 1))).status, 200);
    clock += 60_000;
    // 10 stored and 60 s at one a second make 70 the most
    const greedy = await save("account-ada", progress(71, 1));
    assert.deepEqual([greedy.status, greedy.body.refused], [422, "save-implausible"]);
    assert.match(String(greedy.body.reason), /coins/);
    assert.equal((await load("account-ada")).data, progress(10, 1));
    assert.equal((await save("account-ada", progress(70, 1))).status, 200);
    const rolledBack = await save("account-ada", progress(70, 0));
    assert.deepEqual([rolledBack.status, rolledBack.body.refused], [422, "save-implausible"]);
    assert.match(String(rolledBack.body.reason), /level/);
    assert.equal((await load("account-ada")).data, progress(70, 1));
  });

  it("grants the allowance to a slot's first save only, so saves at one server time can't step a number up", async () => {
    await fresh();
    assert.equal((await save("account-fay", progress(21, 0))).status, 422);
    assert.equal((await save("account-fay", progress(20, 0))).status, 200);
    for (const coins of [40, 21]) {
      const again = await save("account-fay", progress(coins, 0));
      assert.deepEqual([again.status, again.body.refused], [422, "save-implausible"]);
    }
    assert.equal((await save("account-fay", progress(20, 0))).status, 200);
    clock += 5_000;
    assert.equal((await save("account-fay", progress(26, 0))).status, 422);
    assert.equal((await save("account-fay", progress(25, 0))).status, 200);
    assert.equal((await load("account-fay")).data, progress(25, 0));
  });

  it("ranks a kept save on its boards and answers the player's own place, while a refused save moves nothing", async () => {
    await fresh();
    const first = await save("account-anna", progress(10, 5), "Anna");
    assert.deepEqual(first.body.boards, { "progress-level": { rank: 1, score: 5 }, "progress-coins": { rank: 1, score: 10 } });
    const second = await save("account-ben", progress(4, 8), "Ben");
    assert.deepEqual(second.body.boards, { "progress-level": { rank: 1, score: 8 }, "progress-coins": { rank: 2, score: 4 } });
    const ranked = [
      { rank: 1, name: "Ben", score: 8 },
      { rank: 2, name: "Anna", score: 5 },
    ];
    assert.deepEqual((await top("progress-level")).rows, ranked);
    assert.equal((await save("account-ben", progress(4, 3), "Ben")).status, 422);
    assert.deepEqual((await top("progress-level")).rows, ranked);
  });

  it("promotes the next player when a listed leader's score drops past the top list, in the save's answer and on the board", async () => {
    await fresh();
    for (const [index, player] of PLAYER_IDS.entries()) await save(player, progress(20 - index / 10, 0));
    const [leader] = PLAYER_IDS;
    const dropped = await save(leader!, progress(0, 0));
    assert.deepEqual(dropped.body.boards, {
      "progress-level": { rank: 1, score: 0 },
      "progress-coins": { rank: null, score: 0 },
    });
    const rows = (await postTo(at(), "/save-board", { board: "progress-coins", limit: BOARD_SIZE })).body.rows as Array<{
      name: string;
    }>;
    assert.deepEqual(
      [rows.length, rows.at(-1)?.name, rows.some((row) => row.name === leader)],
      [BOARD_SIZE, PLAYER_IDS.at(-1), false],
    );
  });

  it("lets no route set a save board's score: runs and the token board don't know it", async () => {
    await fresh();
    const token = (): Promise<string> => tokenFrom(at(), sign, "account-cat");
    const run = await postTo(at(), "/run", { token: await token(), game: "progress-level", runId: "run-1", score: 999 });
    assert.deepEqual([run.status, run.body.refused], [404, "unknown-game"]);
    const board = await postTo(at(), "/board", { token: await token(), game: "progress-level" });
    assert.deepEqual([board.status, board.body.refused], [404, "unknown-game"]);
    assert.deepEqual((await postTo(at(), "/save-board", { board: "nothing-feeds-this" })).body.refused, "unknown-game");
  });

  it("rebuilds a board no more often than its refresh, writes nothing on a read, and projects an absent player's total up to the cap", async () => {
    await fresh();
    const savedAt = clock;
    await save("account-dev", progress(10, 1), "Dev");
    const database = new DatabaseSync(path.join(at().dataDir, "scores.sqlite"), { readOnly: true });
    const version = (): unknown => database.prepare("PRAGMA data_version").get()?.data_version;
    const unwritten = version();
    clock += 60_000;
    assert.deepEqual(await top("progress-coins"), { rows: [{ rank: 1, name: "Dev", score: 10 }], refreshedAt: savedAt });
    clock += SAVE_BOARD_REFRESH_MS;
    const refreshed = await top("progress-coins");
    assert.deepEqual(refreshed, { rows: [{ rank: 1, name: "Dev", score: 10 + (clock - savedAt) / 1000 }], refreshedAt: clock });
    clock += 9 * HOUR_MS;
    assert.deepEqual((await top("progress-coins")).rows, [{ rank: 1, name: "Dev", score: 10 + (8 * HOUR_MS) / 1000 }]);
    assert.equal(version(), unwritten);
    clock = Date.now();
    await save("account-eve", progress(1, 0), "Eve");
    assert.notEqual(version(), unwritten);
    assert.equal((await load("account-dev")).data, progress(10, 1));
    database.close();
  });
});

describe("a save board's top list in memory", () => {
  it("refills a full list from the store when a listed player's save leaves the board", () => {
    const kept = new Map<string, KeptSave>();
    const boards = saveBoards(
      { slot: { boards: { board: (save) => numberAt(save, "score") } } },
      { slotSaves: () => [...kept.values()] },
      () => 0,
    );
    const keep = (player: string, data: string): number | null => {
      kept.set(player, { player, name: player, data, savedAt: 0 });
      return boards.placed("slot", player, player, data, 0).board!.rank;
    };
    for (const [index, player] of PLAYER_IDS.entries()) keep(player, JSON.stringify({ score: PLAYER_IDS.length - index }));
    assert.equal(keep(PLAYER_IDS[0]!, "{}"), null);
    const listed = boards.top("board")!.entries.map((entry) => entry.player);
    assert.deepEqual(listed, PLAYER_IDS.slice(1));
  });

  it("reads the store only once while the last listed player's saves keep them at or above the list's end", () => {
    const kept = new Map<string, KeptSave>();
    let reads = 0;
    let clock = 0;
    const boards = saveBoards(
      { slot: { boards: { board: (save) => numberAt(save, "score") } } },
      { slotSaves: () => (reads++, [...kept.values()]) },
      () => clock,
    );
    const keep = (player: string, score: number): number | null => {
      clock += 1000;
      const data = JSON.stringify({ score });
      kept.set(player, { player, name: player, data, savedAt: clock });
      return boards.placed("slot", player, player, data, clock).board!.rank;
    };
    const listed = PLAYER_IDS.slice(0, BOARD_SIZE);
    for (const [index, player] of listed.entries()) keep(player, 2 * (BOARD_SIZE - index));
    const last = listed.at(-1)!;
    const before = reads;
    for (const score of [2, 2, 3]) assert.equal(keep(last, score), BOARD_SIZE);
    assert.equal(reads, before);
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

  it("names every import or export that leaves the folder, in any form, and passes the ones that stay inside", () => {
    const [server, page] = folders();
    const leaving = [
      'import "../setup.ts";',
      'import fs from "node:fs";',
      'import { decodeJwt } from "jose";',
      'import {\n  type Game,\n  GAMES,\n} from "../games.ts";',
      'import { from } from "../from.ts";',
      'import * as games from "../games.ts";',
      'export * from "../games.ts";',
      'export { GAMES } from "../games.ts";',
      'export type { Game } from "../games.ts";',
      'const later = await import("../later.ts");',
      `const named = await import(\`./\${"later"}.ts\`);`,
      "const chosen = (name: string) => import(name);",
      'import legacy = require("legacy");',
      'const quote = /"/;\nimport "../after-regex.ts";',
      `const shown = \`\${await import("../in-template.ts")}\`;`,
    ];
    const staying = [
      'import "./saveRules.ts";',
      'export * from "./saveRules.ts";',
      'export { allOf as every } from "./saveRules.ts";',
      'const rules = import("./saveRules.ts");',
      '// import "../comment.ts";\n/* export * from "../block.ts"; */',
      'const words = "import \\"../string.ts\\"";',
      'const pattern = /import "..\\/regex.ts"/;',
      "const where = import.meta.url;",
      'const named = { import: "../key.ts", from: "../key.ts" };',
      "export const from = 1;",
    ];
    const lines = [...leaving, ...staying];
    for (const [index, line] of lines.entries())
      for (const folder of [server, page]) fs.writeFileSync(path.join(folder, `form${index}.ts`), `${line}\n`);
    const flagged = worldCopyProblems(server, page).map((problem) => problem.split(" ")[0]);
    assert.deepEqual(flagged.sort(), [...leaving.keys()].map((index) => `form${index}.ts`).sort());
  });

  it("passes the template's own world folder: it imports nothing outside itself", () => {
    const world = path.join(import.meta.dirname, "..", "template", "score-server", "src", "world");
    assert.deepEqual(worldCopyProblems(world, world), []);
  });
});
