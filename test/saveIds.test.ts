import assert from "node:assert/strict";
import { after, before, beforeEach, describe, it } from "node:test";
import { type ScoreServer, type ScoreServerOptions, scoreServer } from "../src/features/scoreServer.ts";
import { TEXT } from "../src/text.ts";
import type { RunningServer } from "../template/score-server/src/node/server.ts";
import { clockedServer, localSigner, ORIGIN, type Posted, postTo, type Signer, tokenFrom } from "./support/scoreServerRig.ts";

const SLOT = "progress";

interface Device {
  server: ScoreServer;
  told: string[];
  // what the server answered to each save the device sent
  statuses: number[];
}

interface DeviceFaults {
  // the server handles the save and its answer never reaches the page
  loseReply?: () => boolean;
  // the server doesn't see the save until this resolves
  holdSave?: () => Promise<void> | undefined;
}

describe("one player's saves from two devices, over real HTTP", () => {
  let sign: Signer;
  let verifySignature: Parameters<typeof clockedServer>[0];
  let running: RunningServer;

  before(async () => {
    ({ sign, verifySignature } = await localSigner());
  });
  beforeEach(async (context) => {
    if ("mock" in context) context.mock.method(console, "warn", () => {});
    await running?.close();
    running = await clockedServer(verifySignature, Date.now, {});
  });
  after(() => running.close());

  const device = (faults: DeviceFaults = {}, options: Partial<ScoreServerOptions> = {}): Device => {
    const told: string[] = [];
    const statuses: number[] = [];
    const scene = {
      localUser: { uid: "uid-ada", id: "1", name: "Ada", isLocal: true },
      GetRoleToken: async (nonce?: string) => ({
        token: await sign("account-ada", nonce ?? ""),
        role: "visitor" as const,
        staff: false,
        expiresAt: "",
      }),
    };
    const fetchFaulty = async (url: string | URL | Request, init?: RequestInit): Promise<Response> => {
      const headers = { ...(init?.headers as Record<string, string>), Origin: ORIGIN };
      const isSave = String(url).endsWith("/save");
      if (isSave) await faults.holdSave?.();
      const response = await fetch(url, { ...init, headers });
      if (isSave) statuses.push(response.status);
      if (isSave && faults.loseReply?.()) throw new Error("connection reset");
      return response;
    };
    const server = scoreServer(scene, {
      url: running.url,
      tell: (line) => void told.push(line),
      fetch: fetchFaulty,
      ...options,
    });
    return { server, told, statuses };
  };
  const loadedLevel = async ({ server }: Device): Promise<unknown> => {
    const answer = await server.loadSave(SLOT);
    assert.ok(answer.ok);
    return (answer.value.data as { level: number } | null)?.level;
  };
  const saveLevel = async ({ server }: Device, level: number): Promise<void> => {
    server.save(SLOT, { level });
    await server.flushSaves();
  };
  const storedLevel = async (): Promise<unknown> => loadedLevel(device());

  it("keeps the newer save, stops the device behind it and lets it play on once it has loaded again", async () => {
    const [headset, desktop] = [device(), device()];
    await loadedLevel(headset);
    await saveLevel(headset, 1);
    assert.equal(await loadedLevel(desktop), 1);
    await saveLevel(desktop, 5);
    await saveLevel(headset, 2);
    await saveLevel(headset, 3);
    assert.equal(await storedLevel(), 5);
    assert.deepEqual(headset.statuses, [200, 409]);
    assert.deepEqual(headset.told, [TEXT.scores.saveBehind]);
    assert.equal(await loadedLevel(headset), 5);
    await saveLevel(headset, 6);
    assert.equal(await storedLevel(), 6);
    assert.deepEqual(desktop.told, []);
  });

  it("stops the second of two devices that both started from an empty slot", async () => {
    const [headset, desktop] = [device(), device()];
    await loadedLevel(headset);
    await loadedLevel(desktop);
    await saveLevel(headset, 4);
    await saveLevel(desktop, 1);
    assert.equal(await storedLevel(), 4);
    assert.deepEqual(desktop.told, [TEXT.scores.saveBehind]);
  });

  it("leaves what the player sees to the world's onSaveBehind, once, and still saves other slots", async () => {
    const behind: string[] = [];
    const headset = device({}, { onSaveBehind: (slot) => void behind.push(slot), latestSave: () => ({ level: 0 }) });
    const desktop = device();
    await loadedLevel(headset);
    await loadedLevel(desktop);
    await saveLevel(desktop, 5);
    for (const level of [1, 2]) await saveLevel(headset, level);
    headset.server.save("settings", { volume: 1 });
    await headset.server.flushSaves();
    assert.deepEqual([behind, headset.told, headset.statuses], [[SLOT], [], [409, 200]]);
  });

  it("carries on after saves whose answers were lost, though the server had kept them", async () => {
    let losing = true;
    const headset = device({ loseReply: () => losing });
    await loadedLevel(headset);
    await saveLevel(headset, 1);
    await saveLevel(headset, 2);
    losing = false;
    await saveLevel(headset, 3);
    assert.deepEqual(headset.statuses, [200, 200, 200]);
    assert.equal(await storedLevel(), 3);
    assert.deepEqual(headset.told, [TEXT.scores.saveFailed]);
  });

  it("stops a device whose lost save another device has already built on", async () => {
    let losing = true;
    const headset = device({ loseReply: () => losing });
    const desktop = device();
    await loadedLevel(headset);
    await saveLevel(headset, 1);
    assert.equal(await loadedLevel(desktop), 1);
    await saveLevel(desktop, 7);
    losing = false;
    await saveLevel(headset, 2);
    assert.equal(await storedLevel(), 7);
    assert.equal(headset.told.at(-1), TEXT.scores.saveBehind);
  });

  it("refuses a save that was on its way when the page loaded newer progress, and saves the newer play", async () => {
    let release = (): void => undefined;
    let held: Promise<void> | undefined = new Promise((resolve) => (release = resolve));
    const headset = device({ holdSave: () => held });
    const desktop = device();
    await loadedLevel(headset);
    await loadedLevel(desktop);
    headset.server.save(SLOT, { level: 1 });
    const late = headset.server.flushSaves();
    await saveLevel(desktop, 5);
    assert.equal(await loadedLevel(headset), 5);
    headset.server.save(SLOT, { level: 6 });
    held = undefined;
    release();
    await late;
    await headset.server.flushSaves();
    assert.deepEqual(headset.statuses, [409, 200]);
    assert.equal(await storedLevel(), 6);
    assert.deepEqual(headset.told, []);
  });

  it("tells the player when a save handed over while another was on its way falls behind, and tells them again next time", async () => {
    const [headset, desktop] = [device(), device()];
    await loadedLevel(headset);
    headset.server.save(SLOT, { level: 1 });
    const first = headset.server.flushSaves();
    await new Promise((resolve) => setImmediate(resolve));
    headset.server.save(SLOT, { level: 2 });
    await first;
    for (const times of [1, 2]) {
      await loadedLevel(desktop);
      await saveLevel(desktop, 10 * times);
      await headset.server.flushSaves();
      assert.deepEqual(headset.told, Array(times).fill(TEXT.scores.saveBehind));
      await loadedLevel(headset);
      headset.server.save(SLOT, { level: 3 });
    }
    assert.deepEqual(headset.statuses, [200, 409, 409]);
  });

  it("doesn't take a page's own save, sent before its first load and landing after it, for another device's", async () => {
    let release = (): void => undefined;
    let held: Promise<void> | undefined = new Promise((resolve) => (release = resolve));
    const headset = device({ holdSave: () => held });
    headset.server.save(SLOT, { level: 1 });
    const early = headset.server.flushSaves();
    await new Promise((resolve) => setTimeout(resolve, 50));
    assert.equal(await loadedLevel(headset), undefined);
    held = undefined;
    release();
    await early;
    await saveLevel(headset, 2);
    assert.deepEqual([headset.statuses, headset.told], [[200, 200], []]);
    assert.equal(await storedLevel(), 2);
  });

  it("replaces what is held for a page that never loaded the slot", async () => {
    await saveLevel(device(), 1);
    const writer = device();
    for (const level of [2, 3]) await saveLevel(writer, level);
    assert.deepEqual(writer.statuses, [200, 200]);
    assert.equal(await storedLevel(), 3);
  });

  describe("sent by hand", () => {
    const send = async (fields: Record<string, unknown>): Promise<Posted> =>
      postTo(running, "/save", { token: await tokenFrom(running, sign, "account-ada"), slot: SLOT, data: "{}", ...fields });

    it("takes a visit's saves in the order they were made, whatever order they arrive in", async () => {
      const statuses = [];
      for (const count of [1, 3, 2, 3, 10]) statuses.push((await send({ saveId: `visit.${count}`, basedOn: null })).status);
      assert.deepEqual(statuses, [200, 200, 409, 409, 200]);
    });

    it("keeps a save without an id as before, and stops a page built on the one it replaced", async () => {
      assert.equal((await send({ saveId: "visit.1", basedOn: null })).status, 200);
      assert.equal((await send({})).status, 200);
      const stale = await send({ saveId: "visit.2", basedOn: "visit.1" });
      assert.deepEqual([stale.status, stale.body.refused], [409, "save-behind"]);
      assert.equal((await send({})).status, 200);
    });

    it("refuses an id of the wrong shape", async () => {
      for (const [field, fields] of [
        ["saveId", { saveId: "visit" }],
        ["saveId", { saveId: 3 }],
        ["basedOn", { saveId: "visit.1", basedOn: "elsewhere" }],
      ] as const) {
        const refused = await send(fields);
        assert.deepEqual([refused.status, refused.body.field], [400, field]);
      }
    });
  });
});
