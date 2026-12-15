import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import { scoreServer } from "../src/features/scoreServer.ts";
import { accessProblem } from "../template/score-server/src/core/access.ts";
import { accessRoutes } from "../template/score-server/src/core/accessRoutes.ts";
import type { AccessStore } from "../template/score-server/src/core/accessStore.ts";
import { DEALS } from "../template/score-server/src/deals.ts";
import { LEDGER } from "../template/score-server/src/ledger.ts";
import { type RunningServer, startServer } from "../template/score-server/src/node/server.ts";
import type { AccessList } from "../template/score-server/src/world/access.ts";
import { appScene, type Body, localSigner, NONCE_SECRET, ORIGIN, postTo, WORLD_ID } from "./support/scoreServerRig.ts";

const ADMIN_SECRET = "an-admin-secret-of-at-least-32-characters";
const LISTS: Record<string, AccessList> = {
  vip: { roles: ["owner", "moderator"] },
  supporters: { accounts: ["account-founder"] },
  backstage: {},
};

describe("access lists on the Node score server", () => {
  const dataDirs: string[] = [];
  let signer: Awaited<ReturnType<typeof localSigner>>;
  let server: RunningServer;
  let unsecured: RunningServer;
  let clock = Date.now();

  const freshDataDir = (): string => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "score-server-access-"));
    dataDirs.push(dataDir);
    return dataDir;
  };
  const start = (adminSecret: string | undefined, access = LISTS, dataDir = freshDataDir()): Promise<RunningServer> =>
    startServer({
      worldId: WORLD_ID,
      worldOrigin: ORIGIN,
      games: {},
      ledger: LEDGER,
      deals: DEALS,
      saves: {},
      access,
      accessAdminSecret: adminSecret,
      verifySignature: signer.verifySignature,
      dataDir,
      port: 0,
      nonceSecret: NONCE_SECRET,
      limits: { burst: 10_000 },
      now: () => clock,
    });
  const tokenFor = async (subject: string, role = "visitor"): Promise<string> =>
    signer.sign(subject, String((await postTo(server, "/nonce", {})).body.nonce), undefined, role);
  const ask = async (subject: string, body: Body, role?: string): Promise<Body> =>
    (await postTo(server, "/access", { ...body, token: await tokenFor(subject, role) })).body;
  const admin = async (body: Body, authorization: string | null = `Bearer ${ADMIN_SECRET}`, at = server) => {
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (authorization !== null) headers.Authorization = authorization;
    const response = await fetch(`${at.url}/access/admin`, { method: "POST", headers, body: JSON.stringify(body) });
    return { status: response.status, body: (await response.json()) as Body };
  };

  before(async () => {
    signer = await localSigner();
    server = await start(ADMIN_SECRET);
    unsecured = await start(undefined);
  });
  after(async () => {
    await server.close();
    await unsecured.close();
    for (const dataDir of dataDirs) fs.rmSync(dataDir, { recursive: true, force: true });
  });

  it("answers a player on no list as not allowed, and a list the world never named as unknown", async () => {
    assert.deepEqual(await ask("account-nobody", { list: "backstage" }), { list: "backstage", allowed: false, until: null });
    const unknown = await postTo(server, "/access", { list: "secret-room", token: await tokenFor("account-nobody") });
    assert.deepEqual([unknown.status, unknown.body.refused], [404, "unknown-list"]);
  });

  it("refuses a token it can't verify, so no answer goes to a page that hasn't proved its player", async () => {
    const forged = await postTo(server, "/access", { list: "vip", token: "not-a-token" });
    assert.deepEqual([forged.status, forged.body.refused], [401, "token-invalid"]);
    const nonce = String((await postTo(server, "/nonce", {})).body.nonce);
    const elsewhere = await postTo(server, "/access", {
      list: "vip",
      token: await signer.sign("account-ann", nonce, "sq-world:9", "owner"),
    });
    assert.deepEqual([elsewhere.status, elsewhere.body.refused], [401, "token-wrong-world"]);
  });

  it("takes no change without the host's secret, a wrong one or one the host never set", async () => {
    const change = { list: "backstage", account: "account-intruder", action: "add" };
    assert.deepEqual((await admin(change, null)).body.refused, "admin-refused");
    assert.deepEqual((await admin(change, "Bearer a-guess-at-the-secret")).body.refused, "admin-refused");
    assert.deepEqual((await admin(change, ADMIN_SECRET)).body.refused, "admin-refused");
    const unset = await admin(change, `Bearer ${ADMIN_SECRET}`, unsecured);
    assert.deepEqual([unset.status, unset.body.refused], [503, "admin-unset"]);
    assert.equal((await ask("account-intruder", { list: "backstage" })).allowed, false);
  });

  it("allows an account once the admin adds it, refuses it once removed, and answers no page that names it", async () => {
    const added = await admin({ list: "backstage", account: "account-cleo", action: "add" });
    assert.deepEqual(added.body, { list: "backstage", account: "account-cleo", listed: true, until: null, duplicate: false });
    assert.deepEqual(await ask("account-cleo", { list: "backstage" }), { list: "backstage", allowed: true, until: null });
    const namingCleo = { list: "backstage", account: "account-cleo", player: "account-cleo", sub: "account-cleo" };
    assert.equal((await ask("account-dan", namingCleo)).allowed, false);
    await admin({ list: "backstage", account: "account-cleo", action: "remove" });
    assert.equal((await ask("account-cleo", { list: "backstage" })).allowed, false);
  });

  it("lets a place lapse at its until, by the server's clock", async () => {
    const until = clock + 60_000;
    await admin({ list: "backstage", account: "account-eve", action: "add", until });
    assert.deepEqual(await ask("account-eve", { list: "backstage" }), { list: "backstage", allowed: true, until });
    clock += 60_000;
    assert.deepEqual(await ask("account-eve", { list: "backstage" }), { list: "backstage", allowed: false, until: null });
    const renewed = await admin({ list: "backstage", account: "account-eve", action: "add", until: clock + 60_000 });
    assert.equal(renewed.body.listed, true);
  });

  it("admits the roles a list names without listing them, and nobody else by role", async () => {
    assert.deepEqual(await ask("account-owner", { list: "vip" }, "owner"), { list: "vip", allowed: true, until: null });
    assert.equal((await ask("account-mod", { list: "vip" }, "moderator")).allowed, true);
    assert.equal((await ask("account-mod", { list: "backstage" }, "moderator")).allowed, false);
    assert.equal((await ask("account-visitor", { list: "vip" })).allowed, false);
  });

  it("answers every list a player is on in one request", async () => {
    await admin({ list: "backstage", account: "account-founder", action: "add", until: clock + 5_000 });
    assert.deepEqual(await ask("account-founder", {}), {
      lists: { supporters: { until: null }, backstage: { until: clock + 5_000 } },
      now: clock,
    });
    assert.deepEqual(await ask("account-stranger", {}), { lists: {}, now: clock });
  });

  it("keeps an account the world's source names, and says to edit the source to remove it", async () => {
    const removed = await admin({ list: "supporters", account: "account-founder", action: "remove" });
    assert.deepEqual([removed.status, removed.body.refused], [409, "listed-in-source"]);
    assert.equal((await ask("account-founder", { list: "supporters" })).allowed, true);
  });

  it("applies an event delivered twice once, so a retried add never undoes a later remove", async () => {
    const add = { list: "backstage", account: "account-fay", action: "add", eventId: "evt_1" };
    assert.equal((await admin(add)).body.duplicate, false);
    await admin({ list: "backstage", account: "account-fay", action: "remove", eventId: "evt_2" });
    const retried = await admin(add);
    assert.deepEqual([retried.body.duplicate, retried.body.listed], [true, false]);
    assert.equal((await ask("account-fay", { list: "backstage" })).allowed, false);
  });

  it("remembers an add acknowledged while the source names the account, so its retry restores nothing once revoked", async () => {
    const dataDir = freshDataDir();
    const add = { list: "supporters", account: "account-founder", action: "add", eventId: "evt_sourced" };
    const sourced = await start(ADMIN_SECRET, LISTS, dataDir);
    assert.equal((await admin(add, undefined, sourced)).body.duplicate, false);
    await sourced.close();
    const unsourced = await start(ADMIN_SECRET, { ...LISTS, supporters: {} }, dataDir);
    await admin(
      { list: "supporters", account: "account-founder", action: "remove", eventId: "evt_revoked" },
      undefined,
      unsourced,
    );
    const retried = await admin(add, undefined, unsourced);
    await unsourced.close();
    assert.deepEqual([retried.body.duplicate, retried.body.listed], [true, false]);
  });

  it("serves the page helper's access checks with the app's token", async () => {
    await admin({ list: "backstage", account: "account-gus", action: "add" });
    const page = scoreServer(appScene(signer.sign, "account-gus", "Gus"), { url: server.url, tell: assert.fail });
    assert.deepEqual(await page.hasAccess("backstage"), { ok: true, value: { allowed: true, until: null } });
    assert.deepEqual(await page.hasAccess("vip"), { ok: true, value: { allowed: false, until: null } });
    assert.deepEqual(await page.accessLists(), { ok: true, value: { lists: { backstage: { until: null } }, now: clock } });
  });
});

describe("access list names that objects inherit", () => {
  const plainStore: AccessStore = { grant: () => null, grants: () => ({}), change: () => true, remember: () => true };
  const routes = accessRoutes(
    { lists: { constructor: {}, toString: {} }, store: plainStore, adminSecret: undefined, now: () => 0 },
    async () => ({ player: "account-nobody", role: "visitor", staff: false }),
  );

  it("refuses a list named like a property every object inherits, before the host serves it", () => {
    assert.match(accessProblem({ constructor: {} }) ?? "", /"constructor"/);
    assert.match(accessProblem({ toString: {} }) ?? "", /"toString"/);
  });

  it("holds no player on such a list by the store's inherited property", async () => {
    assert.deepEqual(await routes["/access"]!({ list: "constructor", token: "t" }, new Headers()), {
      list: "constructor",
      allowed: false,
      until: null,
    });
    assert.deepEqual(await routes["/access"]!({ token: "t" }, new Headers()), { lists: {}, now: 0 });
  });
});
