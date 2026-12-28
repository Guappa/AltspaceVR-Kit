import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, it, type TestContext } from "node:test";
import { latestBackup, readBackup, takeBackup, takeSafetyCopy } from "../template/score-server/scripts/backupFiles.ts";
import {
  type AskServer,
  askServer,
  type BackupServer,
  readServer,
  serverFile,
} from "../template/score-server/scripts/backupServer.ts";
import { backupProblems } from "../template/score-server/scripts/checkBackup.ts";
import { type Chosen, inBatches, savesToRestore } from "../template/score-server/scripts/restorePlan.ts";
import { BACKUP_PAGE_ROWS } from "../template/score-server/src/core/backupStore.ts";
import { MOST_BODY_BYTES, SAVE_CAP_BYTES } from "../template/score-server/src/core/requests.ts";
import type { SaveDefinitions } from "../template/score-server/src/core/saves.ts";
import { type ScoreStore, sqlStore } from "../template/score-server/src/core/store.ts";
import { fileSql, startServer } from "../template/score-server/src/node/server.ts";
import { boundedGain } from "../template/score-server/src/world/saveRules.ts";
import { localSigner, NONCE_SECRET, ORIGIN, postTo, tokenFrom, WORLD_ID } from "./support/scoreServerRig.ts";

const SECRET = "b".repeat(64);
const COINS: SaveDefinitions = { progress: { check: boundedGain("coins", { perSecond: 1, allowance: 10 }) } };

interface Rig {
  store: ScoreStore;
  server: Awaited<ReturnType<typeof startServer>>;
  ask: AskServer;
  folder: string;
  sign: Awaited<ReturnType<typeof localSigner>>["sign"];
  at(now: number): void;
}

async function rig(context: TestContext, backupSecret: string | undefined = SECRET, limits = { burst: 10_000 }): Promise<Rig> {
  const { sign, verifySignature } = await localSigner();
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "score-backups-"));
  let clock = Date.now();
  const server = await startServer({
    worldId: WORLD_ID,
    worldOrigin: ORIGIN,
    games: {},
    ledger: { startBalance: 0, mostBalance: 1, topUp: { amount: 1, below: 1, mostPerDay: 1 }, games: {} },
    deals: {},
    saves: COINS,
    verifySignature,
    dataDir: folder,
    port: 0,
    nonceSecret: NONCE_SECRET,
    backupSecret,
    limits,
    now: () => clock,
  });
  const database = new DatabaseSync(path.join(folder, "scores.sqlite"));
  context.after(async () => {
    database.close();
    await server.close();
    fs.rmSync(folder, { recursive: true, force: true });
  });
  return {
    store: sqlStore(fileSql(database)),
    server,
    ask: askServer({ url: server.url, secret: SECRET }, async () => undefined),
    folder: path.join(folder, "backups"),
    sign,
    at(now) {
      clock = now;
    },
  };
}

async function restore({ ask }: Rig, file: string, chosen: Chosen): Promise<void> {
  for (const saves of inBatches(savesToRestore(readBackup(file), chosen), SAVE_CAP_BYTES))
    await ask("/backup/restore", { saves });
}

describe("the score server's backups", () => {
  it("stay shut to a missing or wrong secret, and wholly where the host set none", async (context) => {
    const { server, store } = await rig(context);
    store.keepSave("ada", "progress", "{}", 1, "Ada");
    for (const route of ["/backup/tables", "/backup/export", "/backup/restore"]) {
      assert.deepEqual(
        [(await postTo(server, route, {})).status, (await postTo(server, route, {})).body.refused],
        [401, "backup-refused"],
      );
      const wrong = askServer({ url: server.url, secret: "c".repeat(64) });
      await assert.rejects(wrong(route), { code: "backup-refused" });
    }
    const unset = await rig(context, "");
    for (const route of ["/backup/tables", "/backup/export", "/backup/restore"])
      await assert.rejects(unset.ask(route), { code: "backup-unset" });
  });

  it("copy every table past one page, the spent nonces left out, and take no table name the server doesn't have", async (context) => {
    const { store, ask, folder } = await rig(context);
    const count = BACKUP_PAGE_ROWS * 2 + 3;
    for (let index = 0; index < count; index++)
      store.keepSave(`player-${index}`, "progress", `{"coins":${index}}`, index, `P${index}`);
    const { file, backup } = await takeBackup(folder, ask);
    assert.equal(new Set(backup.tables.saves.map(({ player }) => player)).size, count);
    assert.equal(backup.tables.save_names.length, count);
    assert.ok("ledger_accounts" in backup.tables && !("spent_nonces" in backup.tables));
    assert.equal(latestBackup(folder), file);
    await assert.rejects(ask("/backup/export", { table: 'saves"; DROP TABLE saves; --' }), { code: "bad-request" });
    assert.equal(store.slotCount("player-0"), 1);
  });

  it("put one player back, found by name, without touching anyone else", async (context) => {
    const world = await rig(context);
    const { store, ask, folder, at } = world;
    store.keepSave("ada", "progress", '{"coins":50}', 1, "Ada", { coins: 5 });
    store.keepSave("ben", "progress", '{"coins":70}', 1, "Ben");
    const { file, backup } = await takeBackup(folder, ask);
    store.keepSave("ada", "progress", '{"coins":0}', 2, "Ada the Great");
    store.keepSave("ben", "progress", '{"coins":90}', 2, "Ben");
    at(5_000);
    await restore(world, file, { player: "ada" });
    const { saveId, ...restored } = store.loadSave("ada", "progress")!;
    assert.deepEqual(restored, { data: '{"coins":50}', savedAt: 5_000, spare: { coins: 5 } });
    assert.ok(!backup.tables.saves.some((save) => save.save_id === saveId));
    assert.equal(store.savedName("ada"), "Ada the Great");
    assert.equal(store.loadSave("ben", "progress")?.data, '{"coins":90}');
  });

  it("put everyone back after a loss, and keep whoever joined since", async (context) => {
    const world = await rig(context);
    const { store, ask, folder } = world;
    const filler = "x".repeat(SAVE_CAP_BYTES / 2);
    for (const player of ["ada", "ben", "cleo"])
      store.keepSave(player, "progress", JSON.stringify({ coins: 5, filler }), 1, player);
    const { file } = await takeBackup(folder, ask);
    for (const player of ["ada", "ben", "cleo"]) store.keepSave(player, "progress", "{}", 2, player);
    store.keepSave("dan", "progress", '{"coins":1}', 2, "Dan");
    await restore(world, file, { everyone: true });
    const coins = [...store.slotSaves("progress")].map(({ player, data }) => [player, JSON.parse(data).coins]);
    assert.deepEqual(coins.sort(), [
      ["ada", 5],
      ["ben", 5],
      ["cleo", 5],
      ["dan", 1],
    ]);
  });

  it("turn down a request with one broken save whole", async (context) => {
    const { store, ask } = await rig(context);
    store.keepSave("ada", "progress", '{"coins":1}', 1, "Ada");
    const good = { player: "ada", slot: "progress", data: '{"coins":5}', name: "Ada", spare: {} };
    for (const broken of [
      { ...good, slot: "no such slot" },
      { ...good, data: "x".repeat(SAVE_CAP_BYTES + 1) },
      { ...good, spare: { coins: "9" } },
      null,
    ])
      await assert.rejects(ask("/backup/restore", { saves: [good, broken] }), { code: "bad-request" });
    assert.equal(store.loadSave("ada", "progress")?.data, '{"coins":1}');
  });

  it("let a player play on from a restored save, and refuse a page still open on richer progress", async (context) => {
    const world = await rig(context);
    const { store, server, sign, ask, folder, at } = world;
    const save = async (coins: number): Promise<unknown> => {
      const token = await tokenFrom(server, sign, "ada");
      return (await postTo(server, "/save", { token, slot: "progress", data: JSON.stringify({ coins }), name: "Ada" })).status;
    };
    const start = Date.now();
    at(start);
    assert.equal(await save(10), 200);
    const { file } = await takeBackup(folder, ask);
    at(start + 240_000);
    assert.equal(await save(240), 200);
    await restore(world, file, { player: "Ada" });
    at(start + 250_000);
    assert.equal(await save(250), 422);
    assert.equal(await save(20), 200);
    assert.equal(store.loadSave("ada", "progress")?.data, '{"coins":20}');
  });

  it("stop when saves have gone missing since the last one, and still allow the copy a restore starts with", async (context) => {
    const { store, ask, folder } = await rig(context);
    store.keepSave("ada", "progress", "{}", 1, "Ada");
    const { file } = await takeBackup(folder, ask);
    const empty = await rig(context);
    await assert.rejects(takeBackup(folder, empty.ask), /holds 0 saves and the last backup 1/);
    const { file: safety } = await takeSafetyCopy(folder, empty.ask);
    assert.ok(fs.existsSync(safety));
    assert.equal(latestBackup(folder), file);
  });

  it("wait and go on when the address limit turns a request away", async (context) => {
    const { server } = await rig(context, SECRET, { burst: 1 });
    let waits = 0;
    const backupServer: BackupServer = { url: server.url, secret: SECRET };
    const patient = askServer(backupServer, async () => {
      waits += 1;
      await new Promise((resolve) => setTimeout(resolve, 600));
    });
    await patient("/backup/tables");
    await patient("/backup/tables");
    assert.ok(waits > 0);
  });
});

it("asks for the account id when two players share a name, and says when nobody has it", () => {
  const save = (player: string) => ({ player, slot: "progress", data: "{}", saved_at: 1, spare: "{}" });
  const names = [
    { player: "a1", name: "Sam" },
    { player: "a2", name: "sam" },
  ];
  const backup = { exportedAt: 1, tables: { saves: [save("a1"), save("a2")], save_names: names } };
  assert.throws(() => savesToRestore(backup, { player: "Sam" }), /a1, a2/);
  assert.throws(() => savesToRestore(backup, { player: "Kim" }), /Nobody called/);
  assert.equal(savesToRestore(backup, { player: "a2" }).length, 1);
});

it("fits every restore request in what the server reads, the largest save alone included", () => {
  const save = (length: number, player: string) => ({ player, slot: "progress", data: "x".repeat(length), name: "", spare: {} });
  const saves = [
    save(SAVE_CAP_BYTES, "p0"),
    ...Array.from({ length: 40 }, (_item, index) => save(index * 900, `player-${index + 1}`)),
  ];
  const batches = inBatches(saves, SAVE_CAP_BYTES);
  assert.deepEqual(batches.flat(), saves);
  for (const batch of batches) assert.ok(JSON.stringify({ saves: batch }).length <= MOST_BODY_BYTES);
});

it("finds the saves a new build would refuse, break on or can't score, and counts them without names", () => {
  const save = (player: string, data: string) => ({ player, slot: "progress", data, saved_at: 1, spare: "{}" });
  const saves = [save("a", '{"coins":5}'), save("b", '{"coins":-1}'), save("c", '{"coins":-2}'), save("d", "{")];
  const backup = { exportedAt: 1, tables: { saves, save_names: [] } };
  const build = (check: NonNullable<SaveDefinitions[string]["check"]>): SaveDefinitions => ({ progress: { check } });
  const problems = backupProblems(
    backup,
    build((_held, _at, next) => ((next as { coins: number }).coins < 0 ? "coins fell below 0" : null)),
  );
  assert.deepEqual(
    [...problems],
    [
      ["slot progress would be refused when it saves again: coins fell below 0", 2],
      ["slot progress isn't valid JSON", 1],
    ],
  );
  const breaks = backupProblems(
    backup,
    build(() => assert.fail("no coins")),
  );
  assert.equal(breaks.get("slot progress breaks the build's rules: no coins"), 3);
  const unscored = backupProblems(backup, { progress: { boards: { richest: () => Number.NaN } } });
  assert.equal(unscored.get('slot progress gets no usable score on board "richest"'), 3);
});

it("reads no server before a secret was set on this computer", (context) => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "score-servers-"));
  context.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  assert.equal(readServer(folder), null);
  const server: BackupServer = { url: "https://scores.example.com", secret: SECRET };
  fs.writeFileSync(serverFile(folder), JSON.stringify(server));
  assert.deepEqual(readServer(folder), server);
});
