import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { type ItemEvent, type Items, wireOwnItems, wireRoomItems } from "../src/features/index.ts";
import {
  countOf,
  type Holdings,
  type ItemActions,
  type ItemChange,
  type ItemPlace,
  type ItemRules,
  type ItemsOptions,
  itemsAfter,
  OWN_HOLDER,
  packHoldings,
  readHoldings,
  roomFor,
  slotsOf,
} from "../src/math/index.ts";
import { bag as tradingBag, clearedStall, purse, SHELF, stall, TRADING } from "./support/tradingItems.ts";
import { arcadeRoom, BUILD, playerOf } from "./support/arcadeRoom.ts";
import { advance, asScene, closeRooms, crash, type FakePage, join, logLines, type Network, runAs } from "./support/fakeRoom.ts";

afterEach(closeRooms);

const RULES: ItemRules = {
  kinds: {
    potion: { most: 3, categories: ["supply"], heals: 25 },
    arrow: { most: 20, categories: ["supply"] },
    bow: { most: 1, categories: ["tool"] },
    hat: { most: 1, categories: ["head"] },
    coin: {},
  },
  containers: {
    bag: { slots: 3, mostOf: { bow: 2 } },
    head: { slots: 1, accepts: ["head"] },
    purse: {},
    crate: {},
  },
};
const bag = (holder: string): ItemPlace => ({ holder, container: "bag" });
const CRATE: ItemPlace = { holder: "crate-1", container: "crate" };

const heldAfter = (changes: readonly ItemChange[], holdings: Holdings = {}): Holdings => {
  const result = itemsAfter(RULES, holdings, changes);
  assert.ok(result.ok, result.ok ? "" : result.explanation);
  return result.holdings;
};
const refusalOf = (changes: readonly ItemChange[], holdings: Holdings = {}): string | null => {
  const result = itemsAfter(RULES, holdings, changes);
  return result.ok ? null : result.refusal;
};

describe("item changes", () => {
  it("fill stacks already begun, then empty slots, and stop at a full bag", () => {
    const held = heldAfter([
      { do: "add", to: bag("ann"), kind: "potion", count: 2 },
      { do: "add", to: bag("ann"), kind: "bow", count: 1 },
      { do: "add", to: bag("ann"), kind: "potion", count: 3 },
    ]);
    assert.deepEqual(slotsOf(held, bag("ann")), [
      { kind: "potion", count: 3 },
      { kind: "bow", count: 1 },
      { kind: "potion", count: 2 },
    ]);
    assert.equal(roomFor(RULES, held, bag("ann"), { kind: "potion" }), 1);
    assert.equal(refusalOf([{ do: "add", to: bag("ann"), kind: "potion", count: 2 }], held), "full");
  });

  it("keep items with different data apart, and each its own", () => {
    const held = heldAfter([
      { do: "add", to: bag("ann"), kind: "bow", count: 1, data: { wear: 1 } },
      { do: "add", to: bag("ann"), kind: "bow", count: 1, data: { wear: 5 } },
      { do: "alter", at: bag("ann"), slot: 1, data: { wear: 6 } },
      { do: "move", from: bag("ann"), slot: 1, to: CRATE },
    ]);
    assert.deepEqual(slotsOf(held, CRATE), [{ kind: "bow", count: 1, data: { wear: 6 } }]);
    assert.deepEqual(slotsOf(held, bag("ann")), [{ kind: "bow", count: 1, data: { wear: 1 } }]);
    const arrows = heldAfter([
      { do: "add", to: bag("ann"), kind: "arrow", count: 5, data: { tip: "ice" } },
      { do: "add", to: bag("ann"), kind: "arrow", count: 5 },
      { do: "add", to: bag("ann"), kind: "arrow", count: 5, data: { tip: "ice" } },
    ]);
    assert.deepEqual(
      slotsOf(arrows, bag("ann")).map((stack) => stack?.count),
      [10, 5],
    );
  });

  it("do all or nothing, also between two players", () => {
    const before = heldAfter([
      { do: "add", to: bag("ann"), kind: "bow", count: 1 },
      { do: "add", to: { holder: "ben", container: "purse" }, kind: "coin", count: 5 },
    ]);
    const trade = (price: number): ItemChange[] => [
      { do: "move", from: bag("ann"), kind: "bow", count: 1, to: bag("ben") },
      {
        do: "move",
        from: { holder: "ben", container: "purse" },
        kind: "coin",
        count: price,
        to: { holder: "ann", container: "purse" },
      },
    ];
    assert.equal(refusalOf(trade(6), before), "notEnough");
    assert.equal(countOf(before, bag("ann"), "bow"), 1);
    const after = heldAfter(trade(5), before);
    assert.equal(countOf(after, bag("ben"), "bow"), 1);
    assert.equal(countOf(after, { holder: "ann", container: "purse" }, "coin"), 5);
  });

  it("keep to what a container takes and how many of a kind it holds", () => {
    assert.equal(refusalOf([{ do: "add", to: { holder: "ann", container: "head" }, kind: "bow", count: 1 }]), "notAccepted");
    assert.equal(refusalOf([{ do: "add", to: bag("ann"), kind: "bow", count: 3 }]), "atLimit");
    assert.equal(roomFor(RULES, {}, bag("ann"), { kind: "bow" }), 2);
    assert.equal(roomFor(RULES, {}, { holder: "ann", container: "head" }, { kind: "bow" }), 0);
    const rich = heldAfter([
      { do: "add", to: { holder: "ann", container: "purse" }, kind: "coin", count: Number.MAX_SAFE_INTEGER },
    ]);
    assert.equal(refusalOf([{ do: "add", to: { holder: "ann", container: "purse" }, kind: "coin", count: 1 }], rich), "atLimit");
  });

  it("swap two slots, one of them empty too, and keep a gap in a row of slots", () => {
    const held = heldAfter([
      { do: "add", to: bag("ann"), toSlot: 0, kind: "bow", count: 1 },
      { do: "add", to: bag("ann"), toSlot: 2, kind: "potion", count: 1 },
    ]);
    assert.deepEqual(slotsOf(held, bag("ann")), [{ kind: "bow", count: 1 }, null, { kind: "potion", count: 1 }]);
    const swapped = heldAfter(
      [
        { do: "swap", from: bag("ann"), slot: 0, to: bag("ann"), toSlot: 2 },
        { do: "swap", from: bag("ann"), slot: 1, to: bag("ann"), toSlot: 2 },
      ],
      held,
    );
    assert.deepEqual(slotsOf(swapped, bag("ann")), [
      { kind: "potion", count: 1 },
      { kind: "bow", count: 1 },
    ]);
    assert.equal(refusalOf([{ do: "swap", from: bag("bo"), slot: 0, to: bag("bo"), toSlot: 1 }]), "nothingThere");
    assert.deepEqual(heldAfter([{ do: "swap", from: bag("ann"), slot: 0, to: bag("ann"), toSlot: 0 }], held), held);
  });

  it("move everything a player has, and nothing from one who has nothing", () => {
    const held = heldAfter([
      { do: "add", to: bag("ann"), kind: "potion", count: 4 },
      { do: "add", to: { holder: "ann", container: "head" }, kind: "hat", count: 1 },
      { do: "moveAll", from: { holder: "ann" }, to: CRATE },
      { do: "moveAll", from: { holder: "ann" }, to: CRATE },
    ]);
    assert.deepEqual(Object.keys(held), ["crate-1"]);
    assert.equal(countOf(held, CRATE, "potion"), 4);
  });

  it("turn down what a changed page could send", () => {
    const held = heldAfter([{ do: "add", to: bag("ann"), kind: "potion", count: 2 }]);
    const sent = (change: unknown): string | null => refusalOf([change as ItemChange], held);
    for (const count of [0, -1, 1.5, "2", null, Number.NaN]) {
      assert.equal(sent({ do: "add", to: bag("ann"), kind: "potion", count }), "badRequest");
      assert.equal(sent({ do: "move", from: bag("ann"), to: CRATE, slot: 0, count }), "badRequest");
    }
    for (const slot of ["length", "constructor", -1, 0.5, null])
      assert.equal(sent({ do: "take", from: bag("ann"), slot }), "nothingThere");
    assert.equal(sent({ do: "add", to: bag("ann"), kind: "constructor", count: 1 }), "badRequest");
    assert.equal(sent({ do: "add", to: bag("ann"), kind: ["potion"], count: 1 }), "badRequest");
    assert.equal(sent({ do: "add", to: { holder: "ann", container: "toString" }, kind: "potion", count: 1 }), "badRequest");
    assert.equal(sent({ do: "move", from: bag("ann"), slot: 0, to: { holder: ["ann"], container: "bag" } }), "badRequest");
    assert.equal(sent({ do: "moveAll", from: { holder: "ann", container: ["bag"] }, to: CRATE }), "badRequest");
  });

  it("come back from a save, kinds and containers the world has dropped since included", () => {
    const held = heldAfter([
      { do: "add", to: bag("ann"), toSlot: 1, kind: "bow", count: 1, data: { wear: 2 } },
      { do: "add", to: { holder: "ann", container: "purse" }, kind: "coin", count: 7 },
    ]);
    assert.deepEqual(readHoldings(JSON.parse(JSON.stringify(packHoldings(held)))), held);
    const old = readHoldings({ ann: { satchel: [["lamp", 1]], bag: [["potion", 9], ["potion", -1], "torn"] } });
    assert.deepEqual(old, { ann: { satchel: [{ kind: "lamp", count: 1 }], bag: [{ kind: "potion", count: 9 }] } });
    for (const broken of [null, "text", [], { ann: 3 }, { ann: { bag: {} } }]) assert.equal(readHoldings(broken), null);
  });
});

const ACTIONS: ItemActions = {
  open: ({ by, details }) => [{ do: "move", from: CRATE, kind: String(details.kind), count: 1, to: bag(by) }],
  drink: ({ by, holdings }) =>
    countOf(holdings, bag(by), "potion") === 0
      ? { refuse: "You have no potion to drink." }
      : [{ do: "take", from: bag(by), kind: "potion", count: 1 }],
  peek: ({ holdings }) => [{ do: "take", from: CRATE, kind: slotsOf(holdings, CRATE)[5]!.kind, count: 1 }],
  stock: ({ owner }) => (owner ? [{ do: "add", to: CRATE, kind: "potion", count: 1 }] : { refuse: "Only the owner may." }),
  give: ({ by, details }) => [{ do: "move", from: bag(by), slot: Number(details.slot), to: bag(String(details.to)) }],
};

describe("items on the player's own page", () => {
  it("are used, refused and reset without a room", () => {
    const items = wireOwnItems({
      rules: RULES,
      actions: ACTIONS,
      starts: heldAfter([{ do: "add", to: bag(OWN_HOLDER), kind: "potion", count: 1 }]),
    });
    const events: ItemEvent[] = [];
    const counts: number[] = [];
    items.onAction((event) => events.push(event));
    items.subscribe((holdings) => counts.push(countOf(holdings, bag(OWN_HOLDER), "potion")));
    assert.deepEqual(items.act("drink"), { sent: true });
    assert.deepEqual(items.act("drink"), { sent: false, refusal: "notAllowed", explanation: "You have no potion to drink." });
    const misspelled = items.act("drnk");
    assert.equal(!misspelled.sent && misspelled.refusal, "badRequest");
    assert.deepEqual(events, [{ by: OWN_HOLDER, action: "drink", details: {}, refused: null }]);
    assert.equal(items.reset(), true);
    assert.deepEqual(counts, [1, 0, 1]);
  });

  it("tell every listener the changes in order, also those a listener makes itself", () => {
    const items = wireOwnItems({
      rules: RULES,
      actions: {
        wear: () => [{ do: "move", from: bag(OWN_HOLDER), kind: "hat", to: { holder: OWN_HOLDER, container: "head" } }],
      },
    });
    items.subscribe((holdings) => {
      if (countOf(holdings, bag(OWN_HOLDER), "hat") > 0) items.act("wear");
    });
    const inBag: number[] = [];
    items.subscribe((holdings) => inBag.push(countOf(holdings, bag(OWN_HOLDER), "hat")));
    items.change([{ do: "add", to: bag(OWN_HOLDER), kind: "hat", count: 1 }]);
    assert.deepEqual(inBag, [0, 1, 0]);
  });

  it("turn down an action that names no place", () => {
    const items = wireOwnItems({
      rules: RULES,
      actions: {
        lose: ({ details }) => [{ do: "take", from: details.from as ItemPlace, kind: "hat" }],
        idle: () => undefined as unknown as ItemChange[],
      },
    });
    for (const action of ["lose", "idle"]) assert.equal(items.act(action).sent, false);
  });

  it("don't start from rules that can't hold", () => {
    const rules = { kinds: { potion: { most: 0 } }, containers: { bag: { slots: 1.5 } } };
    assert.throws(() => wireOwnItems({ rules, actions: {} }), /potion's most is 0.*bag's slots is 1\.5/);
  });
});

interface Hall {
  network: Network;
  pages: FakePage[];
  items: Items[];
  events: ItemEvent[][];
}

const STARTS = heldAfter([
  { do: "add", to: CRATE, kind: "potion", count: 6 },
  { do: "add", to: CRATE, kind: "hat", count: 1 },
]);

const CRATE_ITEMS: ItemsOptions = { rules: RULES, actions: ACTIONS, starts: STARTS };

async function wireHere(hall: Hall, page: FakePage, { rules, actions, starts }: ItemsOptions = CRATE_ITEMS): Promise<Items> {
  const items = await wireRoomItems(asScene(page.scene), page.store, page.game, {
    path: "hall.items",
    tag: "hall-items",
    rules,
    actions,
    starts,
  });
  const events: ItemEvent[] = [];
  items.onAction((event) => events.push(event));
  hall.pages.push(page);
  hall.items.push(items);
  hall.events.push(events);
  return items;
}

async function hallOf(count: number, kept?: ItemsOptions): Promise<Hall> {
  const hall: Hall = { network: await arcadeRoom(count), pages: [], items: [], events: [] };
  for (let index = 0; index < count; index += 1) {
    const page = hall.network.page(playerOf(index).uid);
    await runAs(page, () => wireHere(hall, page, kept));
  }
  await advance(1000);
  return hall;
}

const act = (hall: Hall, index: number, action: string, details?: Record<string, unknown>) =>
  runAs(hall.pages[index]!, () => hall.items[index]!.act(action, details));
const potionsOf = (hall: Hall, index: number, seenBy = index): number =>
  countOf(hall.items[seenBy]!.holdings(), bag(hall.pages[index]!.uid), "potion");

describe("items the room's host keeps", () => {
  it("show at once to the player who asks and soon to everyone, told once to each page", async () => {
    const hall = await hallOf(3);
    assert.deepEqual(await act(hall, 1, "open", { kind: "potion" }), { sent: true });
    assert.equal(potionsOf(hall, 1), 1);
    assert.equal(potionsOf(hall, 1, 2), 0);
    await advance(10_000);
    assert.deepEqual(
      [0, 1, 2].map((seenBy) => potionsOf(hall, 1, seenBy)),
      [1, 1, 1],
    );
    const { uid } = hall.pages[1]!;
    for (const events of hall.events)
      assert.deepEqual(events, [{ by: uid, action: "open", details: { kind: "potion" }, refused: null }]);
  });

  it("go to one of two players who take the same thing in the same moment", async () => {
    const hall = await hallOf(3);
    assert.deepEqual(await act(hall, 1, "open", { kind: "hat" }), { sent: true });
    assert.deepEqual(await act(hall, 2, "open", { kind: "hat" }), { sent: true });
    await advance(3000);
    const hats = [1, 2].map((index) => countOf(hall.items[0]!.holdings(), bag(hall.pages[index]!.uid), "hat"));
    assert.equal(hats[0]! + hats[1]!, 1);
    const late = hats[0] === 1 ? 2 : 1;
    assert.deepEqual(hall.items[late]!.holdings(), hall.items[0]!.holdings());
    const refused = hall.events[late]!.filter((event) => event.refused !== null);
    assert.equal(refused.length, 1);
    assert.match(refused[0]!.refused!, /isn't enough left/);
    assert.equal(hall.events[0]!.length, 1);
  });

  it("are used once for each press, however quick the presses and however often one is sent", async () => {
    const hall = await hallOf(2);
    let lost = 0;
    // the host's answers to the first asks are held up, so the page sends them again
    hall.network.stateDelays = (page) => (page === hall.pages[1] && lost++ < 3 ? 2500 : 0);
    for (let press = 0; press < 3; press += 1) assert.equal((await act(hall, 1, "open", { kind: "potion" })).sent, true);
    assert.equal(potionsOf(hall, 1), 3);
    for (let press = 0; press < 2; press += 1) assert.equal((await act(hall, 1, "drink")).sent, true);
    assert.equal(potionsOf(hall, 1), 1);
    await advance(30_000);
    assert.deepEqual([potionsOf(hall, 1), potionsOf(hall, 1, 0)], [1, 1]);
    assert.equal(countOf(hall.items[0]!.holdings(), CRATE, "potion"), 3);
    assert.equal(hall.events[0]!.length, 5);
  });

  it("are there for a late joiner, who hears nothing of what was done before", async () => {
    const hall = await hallOf(2);
    await act(hall, 1, "open", { kind: "potion" });
    await advance(1000);
    const late = playerOf(5);
    const page = await join(hall.network, late, BUILD);
    await runAs(page, () => wireHere(hall, page));
    await advance(1000);
    assert.equal(potionsOf(hall, 1, 2), 1);
    assert.deepEqual(hall.events[2], []);
  });

  it("carry on under the next host, an ask still on its way included", async () => {
    const hall = await hallOf(3);
    await act(hall, 1, "open", { kind: "potion" });
    await advance(1000);
    crash(hall.network, hall.pages[0]!.uid);
    await act(hall, 2, "open", { kind: "potion" });
    await advance(20_000);
    assert.deepEqual([potionsOf(hall, 1, 2), potionsOf(hall, 2, 1)], [1, 1]);
    assert.equal(countOf(hall.items[1]!.holdings(), CRATE, "potion"), 4);
  });

  it("go back to what the player had when nobody answers", async () => {
    const hall = await hallOf(2);
    hall.network.drops = ({ message }) => message.tag === "hall-items";
    await act(hall, 1, "open", { kind: "potion" });
    await act(hall, 1, "drink");
    await advance(40_000);
    assert.equal(potionsOf(hall, 1), 0);
    assert.equal(countOf(hall.items[1]!.holdings(), CRATE, "potion"), 6);
    assert.deepEqual(
      hall.events[1]!.map(({ action, refused }) => [action, refused?.startsWith("The room didn't answer")]),
      [
        ["open", true],
        ["drink", true],
      ],
    );
    hall.network.drops = () => false;
    await act(hall, 1, "open", { kind: "potion" });
    await advance(1000);
    assert.equal(potionsOf(hall, 1, 0), 1);
  });

  it("count on for a player whose page loads again", async () => {
    const hall = await hallOf(2);
    const [, player] = hall.pages;
    await act(hall, 1, "open", { kind: "potion" });
    await advance(1000);
    crash(hall.network, player!.uid);
    const back = await join(hall.network, { ...playerOf(1), skew: -3_600_000 }, BUILD);
    await runAs(back, () => wireHere(hall, back));
    await advance(1000);
    await act(hall, 2, "open", { kind: "potion" });
    await advance(5000);
    assert.equal(potionsOf(hall, 2, 0), 2);
  });

  it("are the host's alone to change and reset outside an action", async () => {
    const hall = await hallOf(2);
    const kit: ItemChange[] = hall.pages.map(({ uid }) => ({ do: "add", to: bag(uid), kind: "bow", count: 1 }));
    const guest = await runAs(hall.pages[1]!, () => hall.items[1]!.change(kit));
    assert.equal(!guest.sent && guest.refusal, "notKeptHere");
    assert.equal(await runAs(hall.pages[1]!, () => hall.items[1]!.reset()), false);
    assert.deepEqual(await runAs(hall.pages[0]!, () => hall.items[0]!.change(kit)), { sent: true });
    await advance(500);
    assert.equal(countOf(hall.items[1]!.holdings(), bag(hall.pages[1]!.uid), "bow"), 1);
    assert.equal(await runAs(hall.pages[0]!, () => hall.items[0]!.reset()), true);
    await advance(500);
    assert.deepEqual(hall.items[1]!.holdings(), STARTS);
  });

  it("tell the others of every action the host's own player makes in one moment", async () => {
    const hall = await hallOf(2);
    await runAs(hall.pages[0]!, () => {
      hall.items[0]!.act("open", { kind: "potion" });
      hall.items[0]!.act("drink");
    });
    await advance(1000);
    for (const events of hall.events)
      assert.deepEqual(
        events.map(({ action }) => action),
        ["open", "drink"],
      );
  });

  it("serve a press once though many others are served before its answer arrives", async () => {
    const hall = await hallOf(12);
    const host = hall.pages[0]!;
    // Player 1 hears nothing of the room for a while, so they ask again after everyone else was served
    hall.network.stateDelays = (page) => (page === hall.pages[1] ? 5000 : 0);
    await act(hall, 1, "open", { kind: "potion" });
    await advance(200);
    for (let index = 2; index < 12; index += 1) await act(hall, index, "open", { kind: "hat", note: "n".repeat(150) });
    await advance(20_000);
    assert.equal(potionsOf(hall, 1), 1);
    assert.equal(countOf(hall.items[0]!.holdings(), CRATE, "potion"), 5);
    assert.equal(hall.events[1]!.filter(({ by }) => by === hall.pages[1]!.uid).length, 1);
    assert.ok(host.game.isHost());
  });

  it("serve a press once in a crowd that pushes it out of the record", async () => {
    const hall = await hallOf(3);
    hall.network.stateDelays = (page) => (page === hall.pages[1] ? 4000 : 0);
    await act(hall, 1, "open", { kind: "potion" });
    await advance(200);
    // sixty more players' asks, as their own pages would send them
    const [host] = hall.pages;
    for (let index = 0; index < 60; index += 1) {
      const member = { uid: `crowd-${index}-${"0".repeat(28)}`, name: "", sessionId: `crowd-${index}`, skew: 0 };
      host!.view.set(member.uid, member);
      const data = JSON.stringify({ tag: "hall-items", pressId: "a.1", visit: 1, number: 1, action: "drink", details: {} });
      await runAs(host!, () => host!.scene.emit("one-shot", { data, fromId: member.sessionId, fromAdmin: false }));
    }
    await advance(15_000);
    assert.equal(countOf(hall.items[0]!.holdings(), CRATE, "potion"), 5);
    assert.deepEqual(
      hall.events[1]!.filter(({ by }) => by === hall.pages[1]!.uid).map(({ refused }) => refused),
      [null],
    );
  });

  it("keep working when a listener or an action throws", async () => {
    const hall = await hallOf(2);
    hall.items[1]!.subscribe((_holdings, previous) => {
      if (previous) throw new Error("torn menu");
    });
    await act(hall, 1, "open", { kind: "potion" });
    const failed = await act(hall, 1, "peek");
    assert.equal(!failed.sent && failed.refusal, "notAllowed");
    await act(hall, 1, "open", { kind: "hat" });
    await advance(3000);
    assert.equal(potionsOf(hall, 1, 0), 1);
    assert.equal(countOf(hall.items[0]!.holdings(), bag(hall.pages[1]!.uid), "hat"), 1);
    assert.ok(logLines.some(({ line }) => line.includes("torn menu")));
  });

  it("don't tell the owner no while the app hasn't said who they are", async () => {
    const network = await arcadeRoom(1);
    const page = network.page(playerOf(0).uid);
    const hall: Hall = { network, pages: [], items: [], events: [] };
    page.scene.GetRoomInfo = () => new Promise(() => undefined);
    await runAs(page, () => wireHere(hall, page));
    const early = await act(hall, 0, "stock");
    assert.equal(!early.sent && early.refusal, "ownerUnknown");
  });

  it("don't take a request with a name longer than any action's", async () => {
    const hall = await hallOf(2);
    await runAs(hall.pages[1]!, () =>
      asScene(hall.pages[1]!.scene).OneShot({ tag: "hall-items", visit: 1, number: 1, action: '"'.repeat(1800), details: {} }),
    );
    await advance(1000);
    assert.equal(hall.network.writes.filter(({ path }) => path === "hall.items").length, 0);
  });

  it("don't start with more than the record can carry", async () => {
    const full: Holdings = { ...STARTS, vault: { crate: Array.from({ length: 900 }, () => ({ kind: "arrow", count: 1 })) } };
    await assert.rejects(hallOf(1, { ...CRATE_ITEMS, starts: full }), /starts takes \d+ bytes/);
  });

  it("stop growing before the record is too big to send, and can still shrink", async () => {
    const hall = await hallOf(2, { ...CRATE_ITEMS, starts: {} });
    const fill = (count: number): ItemChange[] =>
      [...Array(count).keys()].map((index) => ({ do: "add", to: CRATE, kind: "bow", count: 1, data: { number: index } }));
    const [host] = hall.pages;
    assert.equal((await runAs(host!, () => hall.items[0]!.change(fill(330)))).sent, true);
    assert.ok(logLines.some(({ line }) => line.includes("Clear what nobody needs")));
    const refused = await runAs(host!, () => hall.items[0]!.change(fill(400)));
    assert.equal(!refused.sent && refused.refusal, "tooMuch");
    await advance(500);
    assert.equal(slotsOf(hall.items[1]!.holdings(), CRATE).length, 330);
    assert.ok(hall.network.writes.every(({ value }) => JSON.stringify(value).length < 16_000));
    const wordy = await act(hall, 1, "open", { kind: "x".repeat(300) });
    assert.equal(!wordy.sent && wordy.refusal, "badRequest");
  });
});

describe("trading in a room", () => {
  const COINS = 100;
  const coinsOf = (holdings: Holdings, uid: string): number => countOf(holdings, purse(uid), "coin");
  const hatsOf = (holdings: Holdings, uid: string): number => countOf(holdings, tradingBag(uid), "straw_hat");
  async function market(): Promise<{ hall: Hall; uids: string[]; held: () => Holdings }> {
    const hall = await hallOf(3, { ...TRADING, starts: { shop: TRADING.starts!.shop! } });
    const uids = hall.pages.map(({ uid }) => uid);
    await runAs(hall.pages[0]!, () =>
      hall.items[0]!.change(uids.map((uid) => ({ do: "add", to: purse(uid), kind: "coin", count: COINS }))),
    );
    await advance(3000);
    return { hall, uids, held: () => hall.items[0]!.holdings() };
  }

  it("sells back to the merchant, who has it for the next buyer", async () => {
    const { hall, uids, held } = await market();
    await act(hall, 1, "buy", { kind: "straw_hat" });
    await act(hall, 1, "sell", { slot: 0, kind: "straw_hat" });
    await advance(5000);
    assert.deepEqual([coinsOf(held(), uids[1]!), countOf(held(), SHELF, "straw_hat")], [70, 1]);
    assert.ok((await act(hall, 2, "buy", { kind: "straw_hat" })).sent);
    await advance(5000);
    assert.deepEqual([coinsOf(held(), uids[2]!), hatsOf(held(), uids[2]!)], [50, 1]);
  });

  it("sells the item the player pressed, not another of its kind", async () => {
    const { hall, uids, held } = await market();
    const bagged = tradingBag(uids[1]!);
    await runAs(hall.pages[0]!, () =>
      hall.items[0]!.change([
        { do: "add", to: bagged, kind: "straw_hat", count: 1 },
        { do: "add", to: bagged, kind: "straw_hat", count: 1, data: { name: "Ann" } },
      ]),
    );
    await advance(3000);
    assert.ok((await act(hall, 1, "sell", { slot: 0, kind: "straw_hat" })).sent);
    await advance(3000);
    assert.deepEqual(slotsOf(held(), bagged)[1], { kind: "straw_hat", count: 1, data: { name: "Ann" } });
  });

  it("keeps equal offers apart, and clears a stall to what the items were", async () => {
    const { hall, uids, held } = await market();
    const seller = uids[1]!;
    const arrows = { kind: "arrow", count: 5, data: { tip: "ice" } };
    for (let offers = 0; offers < 2; offers += 1) {
      await runAs(hall.pages[0]!, () => hall.items[0]!.change([{ do: "add", to: tradingBag(seller), ...arrows }]));
      await advance(3000);
      assert.ok((await act(hall, 1, "offer", { slot: 0, price: 30 })).sent);
      await advance(3000);
    }
    assert.deepEqual(
      slotsOf(held(), stall(seller)).map((stack) => stack?.count),
      [5, 5],
    );
    const offer = { seller, slot: 1, kind: "arrow", count: 5, price: 30 };
    assert.equal((await act(hall, 2, "buyFrom", offer)).sent, false, "the tips aren't what the buyer saw");
    assert.ok((await act(hall, 2, "buyFrom", { ...offer, data: arrows.data })).sent);
    await advance(3000);
    assert.deepEqual(slotsOf(held(), tradingBag(uids[2]!)), [arrows]);
    await runAs(hall.pages[0]!, () => hall.items[0]!.change(clearedStall(held(), seller, SHELF)));
    assert.deepEqual([slotsOf(held(), SHELF)[1], slotsOf(held(), stall(seller))], [arrows, []]);
  });

  it("gives an offer to one player when the seller takes it back as another buys it", async () => {
    const { hall, uids, held } = await market();
    const [host, seller, buyer] = uids as [string, string, string];
    await act(hall, 1, "buy", { kind: "straw_hat" });
    await act(hall, 1, "offer", { slot: 0, price: 30 });
    await advance(5000);
    const seen = { seller, slot: 0, kind: "straw_hat", count: 1, price: 30 };
    assert.ok((await act(hall, 2, "buyFrom", seen)).sent);
    assert.ok((await act(hall, 1, "takeBack", { slot: 0 })).sent);
    await advance(5000);
    const isSold = hatsOf(held(), buyer) === 1;
    assert.equal(hatsOf(held(), seller), isSold ? 0 : 1);
    assert.deepEqual([coinsOf(held(), seller), coinsOf(held(), buyer)], isSold ? [80, 70] : [50, 100]);
    assert.deepEqual(slotsOf(held(), stall(seller)), []);
    assert.equal(coinsOf(held(), host), COINS);
    assert.equal(hall.events[isSold ? 1 : 2]!.filter(({ refused }) => refused !== null).length, 1);
  });
});
