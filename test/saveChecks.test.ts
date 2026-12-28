import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { after, before, describe, it } from "node:test";
import { BOARD_SIZE } from "../template/score-server/src/core/board.ts";
import { type GameDefinition, gamesProblem } from "../template/score-server/src/core/runs.ts";
import { SAVE_BOARD_REFRESH_MS, saveBoards } from "../template/score-server/src/core/saveBoards.ts";
import { savesProblem } from "../template/score-server/src/core/saves.ts";
import { type KeptSave, sqlStore } from "../template/score-server/src/core/store.ts";
import { fileSql, type RunningServer } from "../template/score-server/src/node/server.ts";
import { worldCopyProblems } from "../template/score-server/scripts/check-world-copy.ts";
import {
  boundedGain,
  MOST_SPARE_MS,
  numberAt,
  onlyGrows,
  type SaveCheck,
  type SpareTime,
} from "../template/score-server/src/world/saveRules.ts";
import { SAVES } from "../template/score-server/src/world/saves.ts";
import { type Body, clockedServer, localSigner, type Posted, postTo, type Signer, tokenFrom } from "./support/scoreServerRig.ts";

const HOUR_MS = 60 * 60 * 1000;
const progress = (coins: number): string => JSON.stringify({ coins });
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

  it("keeps an honest save and refuses a gain past the time since the last save, keeping the stored save", async () => {
    await fresh();
    assert.equal((await save("account-ada", progress(10))).status, 200);
    clock += 60_000;
    // 10 stored, 60 s at one a second and the minute a field starts with make 130 the most
    const greedy = await save("account-ada", progress(131));
    assert.deepEqual([greedy.status, greedy.body.refused], [422, "save-implausible"]);
    assert.match(String(greedy.body.reason), /coins/);
    assert.equal((await load("account-ada")).data, progress(10));
    assert.equal((await save("account-ada", progress(130))).status, 200);
    assert.equal((await load("account-ada")).data, progress(130));
  });

  it("keeps every save of a player earning at the full rate, though an earlier one took seconds to arrive", async () => {
    await fresh();
    const earned = { coins: 0 };
    const play = async (seconds: number, travelSeconds: number): Promise<number> => {
      clock += seconds * 1000;
      earned.coins += seconds;
      const token = await tokenFrom(at(), sign, "account-eve");
      const data = progress(earned.coins);
      clock += travelSeconds * 1000;
      earned.coins += travelSeconds;
      return (await postTo(at(), "/save", { token, slot: "progress", data, name: "Eve" })).status;
    };
    const statuses = [await play(0, 12)];
    for (const travel of [8, 0, 0.2, 9, 0, 0.1]) statuses.push(await play(20, travel));
    assert.deepEqual(statuses, Array(7).fill(200));
  });

  it("keeps the board name of a player whose page saves before it knows who they are", async () => {
    await fresh();
    await save("account-bob", progress(10), "Bob");
    await save("account-bob", progress(20), "");
    assert.deepEqual((await top("progress-coins")).rows, [{ rank: 1, name: "Bob", score: 20 }]);
    clock += SAVE_BOARD_REFRESH_MS;
    const [row] = (await top("progress-coins")).rows as Body[];
    assert.equal(row?.name, "Bob");
  });

  it("ranks a level worked out from the bounded coins, so a level rises as fast as the coins allow and no faster", async () => {
    await fresh();
    assert.deepEqual((await save("account-gus", progress(20))).body.boards, {
      "progress-level": { rank: 1, score: 2 },
      "progress-coins": { rank: 1, score: 20 },
    });
    for (const level of [3, 4]) {
      clock += 10_000;
      const levelledUp = await save("account-gus", progress(level * 10));
      assert.deepEqual(
        [levelledUp.status, levelledUp.body.boards],
        [200, { "progress-level": { rank: 1, score: level }, "progress-coins": { rank: 1, score: level * 10 } }],
      );
    }
    clock += 9_000;
    // the starting minute is still unused, so 40 stored and 69 s make 109 the most
    assert.equal((await save("account-gus", progress(110))).status, 422);
  });

  it("grants the allowance and the starting minute once, so saves at one server time can't step a number up", async () => {
    await fresh();
    assert.equal((await save("account-fay", progress(21))).status, 422);
    assert.equal((await save("account-fay", progress(20))).status, 200);
    assert.equal((await save("account-fay", progress(80))).status, 200);
    for (const coins of [100, 81]) {
      const again = await save("account-fay", progress(coins));
      assert.deepEqual([again.status, again.body.refused], [422, "save-implausible"]);
    }
    assert.equal((await save("account-fay", progress(80))).status, 200);
    clock += 5_000;
    assert.equal((await save("account-fay", progress(86))).status, 422);
    assert.equal((await save("account-fay", progress(85))).status, 200);
    assert.equal((await load("account-fay")).data, progress(85));
  });

  it("ranks a kept save on its boards and answers the player's own place, while a refused save moves nothing", async () => {
    await fresh();
    const first = await save("account-anna", progress(10), "Anna");
    assert.deepEqual(first.body.boards, { "progress-level": { rank: 1, score: 1 }, "progress-coins": { rank: 1, score: 10 } });
    const second = await save("account-ben", progress(20), "Ben");
    assert.deepEqual(second.body.boards, { "progress-level": { rank: 1, score: 2 }, "progress-coins": { rank: 1, score: 20 } });
    const ranked = [
      { rank: 1, name: "Ben", score: 2 },
      { rank: 2, name: "Anna", score: 1 },
    ];
    assert.deepEqual((await top("progress-level")).rows, ranked);
    assert.equal((await save("account-ben", progress(81), "Ben")).status, 422);
    assert.deepEqual((await top("progress-level")).rows, ranked);
  });

  it("promotes the next player when a listed leader's score drops past the top list, in the save's answer and on the board", async () => {
    await fresh();
    for (const [index, player] of PLAYER_IDS.entries()) await save(player, progress(20 - index / 10));
    const [leader] = PLAYER_IDS;
    const dropped = await save(leader!, progress(0));
    assert.deepEqual(dropped.body.boards, {
      "progress-level": { rank: null, score: 0 },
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

  it("answers no more of a save board than its slot shows, whatever limit a caller asks", async () => {
    await server?.close();
    const podium = {
      podium: { boards: { "podium-score": (save: unknown) => numberAt(save, "score") }, shown: { "podium-score": 2 } },
    };
    server = await clockedServer(verifySignature, () => clock, podium);
    for (const [place, subject] of ["account-first", "account-second", "account-third"].entries()) {
      const token = await tokenFrom(at(), sign, subject);
      const saved = await postTo(at(), "/save", {
        token,
        slot: "podium",
        data: JSON.stringify({ score: 10 - place }),
        name: subject,
      });
      assert.equal(saved.status, 200);
    }
    const rows = (await postTo(at(), "/save-board", { board: "podium-score", limit: BOARD_SIZE })).body.rows;
    assert.deepEqual(rows, [
      { rank: 1, name: "account-first", score: 10 },
      { rank: 2, name: "account-second", score: 9 },
    ]);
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
    await save("account-dev", progress(10), "Dev");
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
    await save("account-eve", progress(1), "Eve");
    assert.notEqual(version(), unwritten);
    assert.equal((await load("account-dev")).data, progress(10));
    database.close();
  });
});

describe("a save board's top list in memory", () => {
  const SCORED = { slot: { boards: { board: (save: unknown) => numberAt(save, "score") } } };
  const scoreOf = (score: number): string => JSON.stringify({ score });

  // a board over saves the test keeps, each saved a second after the one before
  const boardOverSaves = (): {
    keep: (player: string, data: string) => number | null;
    listed: () => string[];
    clock: { now: number; reads: number };
  } => {
    const kept = new Map<string, KeptSave>();
    const clock = { now: 0, reads: 0 };
    const slotSaves = (): Iterable<KeptSave> => {
      clock.reads++;
      return kept.values();
    };
    const boards = saveBoards(SCORED, { slotSaves }, () => clock.now);
    const keep = (player: string, data: string): number | null => {
      clock.now += 1000;
      kept.set(player, { player, name: player, data, savedAt: clock.now });
      return boards.placed("slot", player, player, data, clock.now).board!.rank;
    };
    const listed = (): string[] => boards.top("board")!.entries.map((entry) => entry.player);
    return { keep, listed, clock };
  };

  it("refills a full list from the store when a listed player's save leaves the board", () => {
    const { keep, listed } = boardOverSaves();
    for (const [index, player] of PLAYER_IDS.entries()) keep(player, scoreOf(PLAYER_IDS.length - index));
    assert.equal(keep(PLAYER_IDS[0]!, "{}"), null);
    assert.deepEqual(listed(), PLAYER_IDS.slice(1));
  });

  it("reads the store only once while the last listed player's saves keep them at or above the list's end", () => {
    const { keep, clock } = boardOverSaves();
    const listed = PLAYER_IDS.slice(0, BOARD_SIZE);
    for (const [index, player] of listed.entries()) keep(player, scoreOf(2 * (BOARD_SIZE - index)));
    const last = listed.at(-1)!;
    const before = clock.reads;
    for (const score of [2, 2, 3]) assert.equal(keep(last, scoreOf(score)), BOARD_SIZE);
    assert.equal(clock.reads, before);
  });

  it("lists equal scores by player id, the same before and after a rebuild", () => {
    const { keep, listed, clock } = boardOverSaves();
    for (const player of ["account-a", "account-b", "account-a"]) keep(player, scoreOf(10));
    const kept = listed();
    clock.now += SAVE_BOARD_REFRESH_MS;
    assert.deepEqual(
      [kept, listed()],
      [
        ["account-a", "account-b"],
        ["account-a", "account-b"],
      ],
    );
  });

  it("ranks a slot's saves as the store yields them, scoring each before the next is read", () => {
    const scores = [...Array(10 * BOARD_SIZE).keys()].map((index) => (index * 7919) % (10 * BOARD_SIZE));
    let yielded = 0;
    let scored = 0;
    function* slotSaves(): Generator<KeptSave> {
      for (const [index, score] of scores.entries()) {
        assert.equal(scored, yielded);
        yielded++;
        yield { player: `player-${index}`, name: "", data: scoreOf(score), savedAt: 0 };
      }
    }
    const countedScore = (save: unknown): number | null => {
      scored++;
      return numberAt(save, "score");
    };
    const counted = { slot: { boards: { board: countedScore } } };
    const { entries } = saveBoards(counted, { slotSaves }, () => 0).top("board")!;
    assert.equal(yielded, scores.length);
    assert.deepEqual(
      entries.map((entry) => entry.score),
      [...Array(BOARD_SIZE).keys()].map((place) => scores.length - 1 - place),
    );
  });

  it("reads a slot's kept saves from SQLite as a cursor, not a list", () => {
    const store = sqlStore(fileSql(new DatabaseSync(":memory:")));
    for (const player of ["account-a", "account-b"]) store.keepSave(player, "progress", scoreOf(1), 0, player);
    const saves = store.slotSaves("progress");
    assert.equal(Array.isArray(saves), false);
    assert.deepEqual([...saves].map((kept) => kept.player).sort(), ["account-a", "account-b"]);
  });
});

describe("how much of a board the world shows", () => {
  const feeding = { boards: { board: (save: unknown) => numberAt(save, "score") } };

  it("stops a host on a shown outside 1 to the board's size, or one for a board the slot doesn't feed", () => {
    assert.equal(savesProblem({ slot: { ...feeding, shown: { board: 10 } } }), null);
    for (const shown of [0, 2.5, BOARD_SIZE + 1])
      assert.match(savesProblem({ slot: { ...feeding, shown: { board: shown } } }) ?? "", /shown/);
    assert.match(savesProblem({ slot: { ...feeding, shown: { elsewhere: 10 } } }) ?? "", /doesn't feed/);
    const game = (shown: number): GameDefinition => ({
      bounds: { maxScorePerRun: 1, maxRunsPerMinute: 1, maxGainPerDay: 1 },
      ranking: "best",
      shown,
    });
    assert.equal(gamesProblem({ game: game(10) }), null);
    assert.match(gamesProblem({ game: game(0) }) ?? "", /shown/);
  });
});

describe("the common save rules", () => {
  it("refuses a value that fell with onlyGrows, so an older save can't roll it back", () => {
    const grows = onlyGrows("level");
    assert.equal(grows({ level: 3 }, 0, { level: 3 }, 0), null);
    assert.match(grows({ level: 3 }, 0, { level: 2 }, 0) ?? "", /level fell below 3/);
  });

  // saves one after another through a rule, each with what the one before left, as the server keeps them
  const saver = (check: SaveCheck): ((data: unknown, now: number) => boolean) => {
    let held: { data: unknown; savedAt: number | null; spare: SpareTime["before"] } = { data: null, savedAt: null, spare: {} };
    return (data, now) => {
      const spare: SpareTime = { before: held.spare, after: {} };
      if (check(held.data, held.savedAt, data, now, spare) !== null) return false;
      held = { data, savedAt: now, spare: spare.after };
      return true;
    };
  };

  it("never lets boundedGain pay more than the time passed and the starting minute, however a page spends and saves", () => {
    const saves = saver(boundedGain("coins", { perSecond: 1, allowance: 0 }));
    assert.ok(saves({ coins: 0 }, 0));
    const hourMs = 60 * MOST_SPARE_MS;
    assert.ok(saves({ coins: 0 }, hourMs));
    let gained = 0;
    for (let step = 0; step < 10; step++) {
      if (saves({ coins: 40 }, hourMs)) gained += 40;
      assert.ok(saves({ coins: 0 }, hourMs));
    }
    assert.equal(gained, 40);
  });

  it("starts a bounded field at its allowance for a player whose earlier saves lack it", () => {
    const gems = boundedGain("gems", { perSecond: 0.001, allowance: 5 });
    assert.equal(gems({ coins: 9 }, 0, { coins: 9, gems: 5 }, 1000), null);
    assert.match(gems({ coins: 9 }, 0, { coins: 9, gems: 6 }, 1000) ?? "", /gems rose past 5/);
  });
});

describe("a server deployed before saves kept their spare time and an id", () => {
  it("keeps its saves through the update and takes new ones", () => {
    const database = fileSql(new DatabaseSync(":memory:"));
    database.run(
      "CREATE TABLE saves (player TEXT NOT NULL, slot TEXT NOT NULL, data TEXT NOT NULL, saved_at INTEGER NOT NULL, PRIMARY KEY (player, slot))",
    );
    database.run("INSERT INTO saves VALUES ('account-ada', 'progress', '{}', 5)");
    sqlStore(database);
    const store = sqlStore(database);
    assert.deepEqual(store.loadSave("account-ada", "progress"), { data: "{}", savedAt: 5, spare: {}, saveId: "" });
    store.keepSave("account-ada", "progress", "[]", 6, "Ada", { coins: 7 }, "visit.1");
    assert.deepEqual(store.loadSave("account-ada", "progress"), {
      data: "[]",
      savedAt: 6,
      spare: { coins: 7 },
      saveId: "visit.1",
    });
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
      `import { scoreServer } from ${JSON.stringify("altspacevr-kit/features")};`,
      `import ${JSON.stringify("altspacevr-kit/math/random")};`,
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
      `import { seededRandom, fairRandomInt, shuffled } from ${JSON.stringify("altspacevr-kit/math")};`,
      `export { seededRandom } from ${JSON.stringify("altspacevr-kit/math")};`,
      `const math = import(${JSON.stringify("altspacevr-kit/math")});`,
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
