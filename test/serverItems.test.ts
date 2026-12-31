import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, it, mock } from "node:test";
import { type ItemEvent, type ServerItems, wireServerItems } from "../src/features/index.ts";
import { ASK_EVERY_MS, ITEMS_AGAIN_MS, REFRESH_AGAIN_MS, STALE_AFTER_MS } from "../src/features/items/serverItems.ts";
import { countOf, type ItemPlace, OWN_HOLDER, type ServerKept, slotsOf } from "../src/math/index.ts";
import { TEXT } from "../src/text.ts";
import { ROLE_TOKEN_ISSUER } from "../template/score-server/src/core/claims.ts";
import { sqlBackup } from "../template/score-server/src/core/backupStore.ts";
import { itemsProblem, MOST_HELD_BYTES } from "../template/score-server/src/core/items.ts";
import { sqlItems } from "../template/score-server/src/core/itemStore.ts";
import { scoreKeeper } from "../template/score-server/src/core/keeper.ts";
import { nonceBook } from "../template/score-server/src/core/nonces.ts";
import { sqlSpentNonces, sqlStore } from "../template/score-server/src/core/store.ts";
import { fileSql } from "../template/score-server/src/node/server.ts";
import { EXAMPLE_ITEMS } from "./support/exampleItems.ts";
import { TRADING } from "./support/tradingItems.ts";
import { type Body, NONCE_SECRET, ORIGIN, WORLD_ID } from "./support/scoreServerRig.ts";

const ADMIN_SECRET = "an-admin-secret-of-at-least-32-characters";
const DAY_MS = 24 * 60 * 60 * 1000;
const KEEPSAKES = EXAMPLE_ITEMS.keepsakes!;
const mine = (container: string): ItemPlace => ({ holder: OWN_HOLDER, container });
const SHELF: ItemPlace = { holder: "shop", container: "shelf" };

// what stands between a page and the server: null for a request that never arrives
type Way = (path: string, deliver: () => Promise<Response>) => Promise<Response | null>;

interface World {
  open(player: string, way?: Way, role?: string, isLoaded?: () => boolean): ServerItems;
  post(player: string, path: string, body: Body, bearer?: string): Promise<Body>;
  // the same storage under a server started afresh
  restart(items?: Record<string, ServerKept>): void;
}

const claimsOf = (player: string, nonce: string, role: string): object => ({
  iss: ROLE_TOKEN_ISSUER,
  aud: `sq-world:${WORLD_ID}`,
  sub: player,
  exp: Date.now() / 1000 + 300,
  role,
  nonce,
});

function world(items: Record<string, ServerKept> = { ...EXAMPLE_ITEMS }): World {
  const sql = fileSql(new DatabaseSync(":memory:"));
  const serverWith = (kept: Record<string, ServerKept>): ReturnType<typeof scoreKeeper> =>
    scoreKeeper({
      worldId: WORLD_ID,
      worldOrigin: ORIGIN,
      games: {},
      store: sqlStore(sql),
      ledger: { startBalance: 0, mostBalance: 1, topUp: { amount: 0, mostPerDay: 0, below: 0 }, games: {} },
      ledgerStore: {} as never,
      deals: {},
      dealStore: {} as never,
      saves: {},
      accessStore: {} as never,
      accessAdminSecret: ADMIN_SECRET,
      items: kept,
      itemStore: sqlItems(sql),
      stopStore: {} as never,
      backups: sqlBackup(sql),
      nonces: nonceBook(NONCE_SECRET, sqlSpentNonces(sql)),
      verifySignature: async (token) => JSON.parse(token) as unknown,
      playerLimits: { burst: 1000, perSecond: 1000, mostCallers: 100 },
    });
  let handle = serverWith(items);
  const request = async (path: string, body: string, bearer = ""): Promise<Response> => {
    answering += 1;
    const headers = { Authorization: `Bearer ${bearer}` };
    const response = await handle(new Request(`https://scores.test${path}`, { method: "POST", body, headers }));
    answering -= 1;
    return response;
  };
  return {
    open(player, way = (_path, deliver) => deliver(), role = "visitor", isLoaded = () => true) {
      const send = async (url: string, { body }: { body: string }): Promise<Response> => {
        const { pathname } = new URL(url);
        const response = await way(pathname, () => request(pathname, body));
        if (!response) throw new TypeError("fetch failed");
        return response;
      };
      const scene = {
        async GetRoleToken(nonce = "") {
          if (!isLoaded()) throw new Error("the space is still loading");
          return { token: JSON.stringify(claimsOf(player, nonce, role)) };
        },
      };
      const page = wireServerItems(scene as never, {
        url: "https://scores.test",
        fetch: send as never,
        name: Object.keys(items)[0]!,
        ...Object.values(items)[0]!,
      });
      pages.push(page);
      return page;
    },
    async post(player, path, body, bearer) {
      const { nonce } = (await (await request("/nonce", "{}")).json()) as { nonce: string };
      const token = JSON.stringify(claimsOf(player, nonce, "visitor"));
      return (await (await request(path, JSON.stringify({ token, ...body }), bearer)).json()) as Body;
    },
    restart(next = items) {
      handle = serverWith(next);
    },
  };
}

let pages: ServerItems[] = [];
// requests the server is still working on, its signatures checked off this thread
let answering = 0;
beforeEach(() => {
  mock.timers.enable({ apis: ["setTimeout", "Date"], now: Date.UTC(2026, 0, 1) });
  mock.method(console, "warn", () => undefined);
});
afterEach(() => {
  for (const page of pages) page.dispose();
  pages = [];
  mock.timers.reset();
  mock.restoreAll();
});

const QUIET_TURNS = 5;
const quiet = async (): Promise<void> => {
  for (let turns = 0; turns < QUIET_TURNS; turns = answering === 0 ? turns + 1 : 0)
    await new Promise((resolve) => setImmediate(resolve));
};
const passed = async (milliseconds: number): Promise<void> => {
  mock.timers.tick(milliseconds);
  await quiet();
};
// long enough for what waits its turn to go up and be answered
const settled = async (): Promise<void> => {
  await quiet();
  await passed(ASK_EVERY_MS);
};
async function refreshed(page: ServerItems): Promise<void> {
  const fresh = page.refresh();
  await settled();
  assert.ok((await fresh).ok);
}
async function ready(page: ServerItems): Promise<ServerItems> {
  await settled();
  assert.ok(page.account());
  return page;
}
const refusalsOf = (page: ServerItems): (string | null)[] => {
  const heard: (string | null)[] = [];
  page.onAction(({ refused }: ItemEvent) => heard.push(refused));
  return heard;
};
const coins = (page: ServerItems): number => countOf(page.holdings(), mine("purse"), "coin");
const hats = (page: ServerItems): number => countOf(page.holdings(), mine("bag"), "straw_hat");

describe("items the world's server keeps", () => {
  it("are there on the next visit and after a restart, starting things given once", async () => {
    const shop = world();
    const first = await ready(shop.open("ann"));
    assert.equal(coins(first), 60);
    assert.deepEqual(first.act("buyHat"), { sent: true });
    assert.deepEqual([coins(first), hats(first)], [10, 1], "shown before the server answers");
    await settled();
    first.dispose();
    shop.restart();
    const next = await ready(shop.open("ann"));
    assert.deepEqual([coins(next), hats(next), countOf(next.holdings(), SHELF, "straw_hat")], [10, 1, 0]);
  });

  it("aren't ready, and say so, until the server has answered", async () => {
    const page = world().open("ann");
    const answer = page.act("buyHat");
    assert.equal(!answer.sent && answer.refusal, "notReady");
    const heard: number[] = [];
    page.subscribe((holdings) => heard.push(countOf(holdings, mine("purse"), "coin")));
    await settled();
    assert.deepEqual(heard, [60]);
    assert.equal(page.reset(), false);
    const change = page.change([{ do: "add", to: mine("purse"), kind: "coin", count: 1 }]);
    assert.equal(!change.sent && change.refusal, "notKeptHere");
  });

  it("go to one of two players after the last one, and the other keeps their coins", async () => {
    const shop = world();
    const [ann, ben] = [await ready(shop.open("ann")), await ready(shop.open("ben"))];
    const heard = refusalsOf(ben);
    ann.act("buyHat");
    await settled();
    assert.ok(ben.act("buyHat").sent, "ben's page hasn't heard the shelf is empty");
    await settled();
    assert.deepEqual([hats(ann), hats(ben), coins(ben)], [1, 0, 60]);
    assert.equal(heard.length, 1);
    assert.ok(heard[0]);
  });

  it("move to another player whole or not at all, and only what the action allows", async () => {
    const shop = world();
    const [ann, ben] = [await ready(shop.open("ann")), await ready(shop.open("ben"))];
    const heard = refusalsOf(ann);
    ann.act("buyHat");
    ann.act("give", { slot: 0, to: "nobody" });
    ann.act("give", { slot: 0, to: "ann" });
    ann.act("give", { slot: 0, to: "shop" });
    await settled();
    assert.equal(hats(ann), 1);
    ann.act("give", { slot: 0, to: ben.account()! });
    await settled();
    assert.deepEqual(
      heard.map((refused) => refused === null),
      [true, false, false, false, true],
    );
    assert.deepEqual([hats(ann), hats(ben)], [0, 0], "ben's page hears of it when it asks");
    assert.ok(!("ben" in ann.holdings()), "what ben holds stays ben's");
    await refreshed(ben);
    assert.equal(hats(ben), 1);
  });

  it("are changed once when the answer is lost and the page asks again, refusals told too", async () => {
    let losing = false;
    const shop = world();
    const page = await ready(
      shop.open("ann", async (path, deliver) => {
        const response = await deliver();
        return losing && path === "/items" ? null : response;
      }),
    );
    const heard = refusalsOf(page);
    losing = true;
    page.act("daily");
    page.act("give", { slot: 0, to: "nobody" });
    await settled();
    assert.equal(coins(page), 70);
    losing = false;
    page.act("daily");
    await passed(ITEMS_AGAIN_MS[0]!);
    assert.equal(coins(page), 70);
    assert.deepEqual([heard.length, heard[0], typeof heard[1]], [2, null, "string"]);
    page.dispose();
    assert.equal(coins(await ready(shop.open("ann"))), 70);
  });

  it("go back when the server stays silent, and turn away a late copy of what the page gave up", async () => {
    let isDown = false;
    const late: (() => Promise<Response>)[] = [];
    const shop = world();
    const page = await ready(
      shop.open("ann", async (path, deliver) => {
        if (!isDown) return deliver();
        if (path !== "/nonce") late.push(deliver);
        return path === "/nonce" ? deliver() : null;
      }),
    );
    const heard = refusalsOf(page);
    isDown = true;
    page.act("daily");
    await settled();
    for (const wait of ITEMS_AGAIN_MS) await passed(wait);
    assert.deepEqual([coins(page), heard], [60, [TEXT.items.serverSilent]]);
    assert.equal(page.act("daily").sent, false);
    isDown = false;
    await passed(REFRESH_AGAIN_MS);
    assert.ok(late.length > 0);
    for (const deliver of late) await deliver();
    await refreshed(page);
    assert.equal(coins(page), 60, "the late copies changed nothing");
    assert.ok(page.act("daily").sent);
    await settled();
    assert.equal(coins(page), 70);
  });

  it("count one account's two devices together", async () => {
    const shop = world();
    const [headset, desktop] = [await ready(shop.open("ann")), await ready(shop.open("ann"))];
    const heard = refusalsOf(desktop);
    headset.act("buyHat");
    await settled();
    assert.ok(desktop.act("buyHat").sent);
    desktop.act("daily");
    await settled();
    assert.deepEqual([coins(desktop), hats(desktop), heard.map((refused) => refused === null)], [20, 1, [false, true]]);
    await refreshed(headset);
    assert.equal(coins(headset), 20);
  });

  it("go by the server's clock, whatever the device's says", async () => {
    const shop = world();
    const page = await ready(shop.open("ann"));
    page.act("daily");
    await settled();
    const again = page.act("daily");
    assert.equal(!again.sent && again.refusal, "notAllowed");
    await passed(DAY_MS);
    assert.ok(page.act("daily").sent);
    await settled();
    assert.equal(coins(page), 80);
  });

  it("come once the space has loaded, though the app gives no token before", async () => {
    const shop = world();
    let isLoaded = false;
    const page = shop.open("ann", undefined, "visitor", () => isLoaded);
    await settled();
    assert.equal(page.act("daily").sent, false);
    isLoaded = true;
    await passed(REFRESH_AGAIN_MS);
    await ready(page);
    assert.ok(page.act("daily").sent);
  });

  it("are asked for again when a press is refused from an old copy", async () => {
    const shop = world();
    const [ann, olga] = [await ready(shop.open("ann")), await ready(shop.open("olga", undefined, "owner"))];
    ann.act("buyHat");
    await settled();
    await refreshed(olga);
    ann.act("give", { slot: 0, to: "olga" });
    await settled();
    assert.equal(olga.act("wear", { slot: 0 }).sent, false);
    await passed(STALE_AFTER_MS);
    assert.equal(olga.act("wear", { slot: 0 }).sent, false);
    await settled();
    assert.ok(olga.act("wear", { slot: 0 }).sent);
  });

  it("still go up when the page is done with them, and take nothing more", async () => {
    const shop = world();
    const page = await ready(shop.open("ann"));
    page.act("buyHat");
    page.act("daily");
    page.dispose();
    assert.equal(page.act("daily").sent, false);
    await settled();
    assert.equal(coins(await ready(shop.open("ann"))), 20);
  });

  it("send many quick asks in a few requests, in order", async () => {
    let requests = 0;
    const endless: ServerKept = {
      rules: { kinds: { coin: {} }, containers: { purse: {} } },
      actions: { find: ({ by }) => [{ do: "add", to: { holder: by, container: "purse" }, kind: "coin", count: 1 }] },
    };
    const shop = world({ finds: endless });
    const page = await ready(
      shop.open("ann", (path, deliver) => {
        if (path === "/items") requests += 1;
        return deliver();
      }),
    );
    requests = 0;
    for (let press = 0; press < 45; press += 1) assert.ok(page.act("find").sent);
    assert.equal(coins(page), 45);
    for (let turn = 0; turn < 4; turn += 1) await settled();
    assert.equal(requests, 4);
    page.dispose();
    assert.equal(coins(await ready(shop.open("ann"))), 45);
  });
});

describe("trading on the server", () => {
  const market = (): World => world({ market: TRADING });
  const offered = (page: ServerItems): number => countOf(page.holdings(), mine("stall"), "straw_hat");

  it("sells to a merchant for the shop's price, once, and puts the item back on the shelf", async () => {
    const shop = market();
    const ann = await ready(shop.open("ann"));
    ann.act("buy", { kind: "straw_hat" });
    assert.ok(ann.act("sell", { slot: 0, kind: "straw_hat", price: 9999 }).sent);
    assert.equal(ann.act("sell", { slot: 0, kind: "straw_hat" }).sent, false, "the only hat is gone");
    for (const kind of ["coin", "toString"]) assert.equal(ann.act("sell", { slot: 0, kind }).sent, false);
    await settled();
    assert.deepEqual([coins(ann), hats(ann), countOf(ann.holdings(), SHELF, "straw_hat")], [30, 0, 1]);
  });

  it("passes an offer and its price between two players once", async () => {
    const shop = market();
    const [ann, ben, cat] = [await ready(shop.open("ann")), await ready(shop.open("ben")), await ready(shop.open("cat"))];
    const [bens, cats] = [refusalsOf(ben), refusalsOf(cat)];
    ann.act("buy", { kind: "straw_hat" });
    for (const price of [-5, 0, 1.5, "lots"]) assert.equal(ann.act("offer", { slot: 0, price }).sent, false);
    ann.act("offer", { slot: 0, price: 40 });
    await settled();
    assert.deepEqual([coins(ann), hats(ann), offered(ann)], [10, 0, 1]);
    const seen = { seller: ann.account()!, slot: 0, kind: "straw_hat", count: 1, price: 40 };
    ben.act("buyFrom", { ...seen, price: 1 });
    ben.act("buyFrom", { ...seen, data: { ribbon: "gold" } });
    await settled();
    await settled();
    ben.act("buyFrom", seen);
    await settled();
    assert.ok(cat.act("buyFrom", seen).sent, "cat's page still shows the hat for sale");
    await settled();
    await refreshed(ann);
    assert.deepEqual([coins(ann), offered(ann)], [50, 0]);
    assert.deepEqual([coins(ben), hats(ben), coins(cat), hats(cat)], [20, 1, 60, 0]);
    assert.deepEqual(
      [bens.map((refused) => refused === null), cats.map((refused) => refused === null)],
      [[false, false, true], [false]],
    );
    assert.equal(ann.act("takeBack", { slot: 0 }).sent, false);
    ben.act("offer", { slot: 0, price: 5 });
    ben.act("takeBack", { slot: 0 });
    await settled();
    assert.deepEqual(slotsOf(ben.holdings(), mine("bag")), [{ kind: "straw_hat", count: 1 }], "as it was before");
  });
});

describe("a page that was changed to cheat", () => {
  const ask = (action: string, details: Body = {}, number = 1, visit = "cheat"): Body => ({
    items: "keepsakes",
    visit,
    settled: 0,
    asks: [{ number, action, details }],
  });
  const refusedIn = ({ turnedDown }: Body): unknown => turnedDown;

  it("gets nothing by naming what it wants, who it is or that it owns the world", async () => {
    const shop = world();
    const answer = await shop.post("eve", "/items", {
      ...ask("restock"),
      owner: true,
      account: "ann",
      held: { me: { purse: [["coin", 9999]] } },
    });
    assert.equal((refusedIn(answer) as unknown[]).length, 1);
    assert.deepEqual((answer.held as Record<string, unknown>).me, { purse: [["coin", 60]] });
    assert.equal(answer.account, "eve");
    const invented = await shop.post("eve", "/items", ask("addCoins", { count: 5 }, 2));
    assert.equal((refusedIn(invented) as unknown[]).length, 2, "the first, not yet settled, and this one");
  });

  it("can't reach another player's things through an action that doesn't say it does", async () => {
    const loose: ServerKept = {
      ...KEEPSAKES,
      actions: {
        raid: ({ by, details }) => [
          { do: "moveAll", from: { holder: String(details.who) }, to: { holder: by, container: "purse" } },
        ],
        plant: ({ by, details }) => [
          {
            do: "move",
            from: { holder: by, container: "purse" },
            kind: "coin",
            to: { holder: String(details.who), container: "purse" },
          },
        ],
      },
      partners: {},
    };
    const shop = world({ keepsakes: loose });
    const ann = await ready(shop.open("ann"));
    await shop.post("eve", "/items", ask("raid", { who: "ann" }));
    const planted = await shop.post("eve", "/items", ask("plant", { who: "ann" }, 2));
    assert.deepEqual((planted.held as Record<string, unknown>).me, { purse: [["coin", 60]] });
    await refreshed(ann);
    assert.equal(coins(ann), 60);
    const eve = await ready(shop.open("eve"));
    const answer = eve.act("plant", { who: "ann" });
    assert.equal(!answer.sent && answer.refusal, "badRequest");
  });

  it("is turned away with asks out of order, too many or too long", async () => {
    const shop = world();
    const two = (first: number, second: number): Body => ({
      ...ask("daily"),
      asks: [first, second].map((number) => ({ number, action: "daily", details: {} })),
    });
    const broken: Body[] = [
      two(2, 1),
      two(1, 1),
      {
        ...ask("daily"),
        asks: Array.from({ length: 21 }, (_ask, index) => ({ number: index + 1, action: "daily", details: {} })),
      },
      ask("daily", { note: "x".repeat(300) }),
      ask("x".repeat(100)),
      { ...ask("daily"), settled: 5 },
      { ...ask("daily"), visit: "not a visit" },
    ];
    for (const body of broken) assert.equal((await shop.post("eve", "/items", body)).refused, "bad-request");
    assert.equal((await shop.post("eve", "/items", { ...ask("daily"), items: "toString" })).refused, "unknown-items");
  });

  it("can't fill the server with refusals", async () => {
    const shop = world();
    let answer: Body = {};
    for (let start = 1; start <= 81; start += 20) {
      const asks = Array.from({ length: 20 }, (_ask, index) => ({ number: start + index, action: "nothing", details: {} }));
      answer = await shop.post("eve", "/items", { ...ask("daily"), asks });
    }
    assert.equal((refusedIn(answer) as unknown[]).length, 20);
  });

  it("can't fill the server with items", async () => {
    const hoard: ServerKept = {
      rules: { kinds: { note: { most: 1 } }, containers: { box: {} } },
      actions: {
        write: ({ by, details, now }) =>
          Array.from({ length: 100 }, (_note, index) => ({
            do: "add" as const,
            to: { holder: by, container: "box" },
            kind: "note",
            count: 1,
            data: [details.text, index, now],
          })),
      },
    };
    const shop = world({ keepsakes: hoard });
    let answer: Body = {};
    for (let number = 1; number <= 9; number += 1)
      answer = await shop.post("eve", "/items", { ...ask("write", { text: "x".repeat(100) }, number), settled: number - 1 });
    assert.equal((refusedIn(answer) as unknown[]).length, 1);
    assert.ok(JSON.stringify(answer.held).length < MOST_HELD_BYTES + 100);
  });
});

describe("the server's items as the creator keeps them", () => {
  it("are dropped for one account by the host's secret alone", async () => {
    const shop = world();
    const ann = await ready(shop.open("ann"));
    ann.act("buyHat");
    await settled();
    assert.equal((await shop.post("ann", "/items/forget", { account: "ann" })).refused, "admin-refused");
    assert.deepEqual(await shop.post("ann", "/items/forget", { account: "ann" }, ADMIN_SECRET), { forgotten: 1 });
    await refreshed(ann);
    assert.deepEqual([coins(ann), hats(ann)], [60, 0]);
  });

  it("let the world's owner alone restock", async () => {
    const shop = world();
    const [owner, visitor] = [await ready(shop.open("olga", undefined, "owner")), await ready(shop.open("ann"))];
    assert.equal(visitor.act("restock").sent, false);
    assert.ok(owner.act("restock").sent);
    await settled();
    await refreshed(visitor);
    assert.equal(slotsOf(visitor.holdings(), SHELF).length, 2);
  });

  it("stop the server when a definition can't work", () => {
    const problemOf = (kept: Partial<ServerKept>, name = "keepsakes"): string | null =>
      itemsProblem({ [name]: { ...KEEPSAKES, ...kept } });
    assert.equal(problemOf({}), null);
    assert.match(problemOf({}, "my things")!, /name/);
    assert.match(problemOf({ shared: ["me"] })!, /shared/);
    assert.match(problemOf({ starts: { ann: {} } })!, /ann/);
    assert.match(problemOf({ partners: { gift: "to" } })!, /gift/);
    assert.match(problemOf({ rules: { kinds: { coin: { most: 0 } }, containers: {} } })!, /coin/);
    const scene = {} as never;
    assert.throws(() => wireServerItems(scene, { ...KEEPSAKES, url: "", name: "keepsakes", shared: ["me"] }), /shared/);
  });
});
