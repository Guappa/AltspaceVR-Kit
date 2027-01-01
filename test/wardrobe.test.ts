import assert from "node:assert/strict";
import fs from "node:fs";
import { afterEach, beforeEach, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { WARDROBE_DEFAULTS, WARDROBE_WORDS, type Wardrobe, type WardrobeOptions, wireWardrobe } from "../src/features/index.ts";
import { BODY_JOINTS, HEAD_JOINTS } from "../src/features/wardrobe/joints.ts";
import type { DeviceStorage } from "../src/sdk/index.ts";
import { arcadeRoom, playerOf } from "./support/arcadeRoom.ts";
import { advance, asScene, closeRooms, crash, type FakePage, logLines, type Network, runAs } from "./support/fakeRoom.ts";
import { type GraphMessage, recordGraphMessages } from "./support/graphMessages.ts";

const GARMENTS = { Bowler: "head", Beret: "head", Coat: "top", Shirt: "top", Jeans: "legs" } as const;
type Garment = keyof typeof GARMENTS;
const LEFT = 0;
const RIGHT = 1;
const BONES = [...HEAD_JOINTS, ...BODY_JOINTS].map(([, bone]) => bone);

class FakeAttachment {
  readonly point: number;
  constructor({ avatarAttachmentPoint }: { avatarAttachmentPoint: number }) {
    this.point = avatarAttachmentPoint;
  }
}

const previousSdk = Reflect.get(globalThis, "BS");
beforeEach(() =>
  Reflect.set(globalThis, "BS", {
    AttachedObject: FakeAttachment,
    AvatarBoneName: Object.fromEntries(BONES.map((bone, index) => [bone, index])),
    HandSide: { LEFT, RIGHT },
    Vector3: class {},
  }),
);
afterEach(() => {
  closeRooms();
  Reflect.set(globalThis, "BS", previousSdk);
});

interface Guest {
  page: FakePage;
  wardrobe: Wardrobe<Garment>;
  // the joints on this page's player, by the bone each hangs from
  carried: Map<string, string>;
  refuses: { attach: boolean };
  sent: GraphMessage[];
  hand(event: "grab" | "drop", side: number): Promise<void>;
  saved: Map<string, unknown>;
}

const memory = (saved: Map<string, unknown>): DeviceStorage => ({
  read: (key) => saved.get(key) ?? null,
  write: (key, value) => void saved.set(key, structuredClone(value)),
  remove: (key) => void saved.delete(key),
});

async function wire(
  page: FakePage,
  { isHeadset = false, saved = new Map(), ...extra }: Partial<WardrobeOptions<Garment>> & Setup = {},
): Promise<Guest> {
  const sent: GraphMessage[] = [];
  const carried = new Map<string, string>();
  const refuses = { attach: false };
  const joint = (name: string) => ({
    name,
    AddComponent: ({ point }: FakeAttachment) =>
      Promise.resolve({
        Attach: () => {
          if (refuses.attach) return Promise.reject({ code: "not_ready" });
          carried.set(name, BONES[point]!);
          return Promise.resolve();
        },
        Detach: () => Promise.resolve(void carried.delete(name)),
      }),
  });
  const hears: Record<string, (event: { detail: { side: number } }) => void> = {};
  const lantern = {
    On: (event: string, handler: (event: { detail: { side: number } }) => void) => {
      hears[event] = handler;
    },
    Off: () => undefined,
  } as unknown as BS.GameObject;
  Object.assign(page.scene, {
    Find: (name: string) => Promise.resolve(joint(name)),
    IsVR: () => Promise.resolve(isHeadset),
    SendToVisualScripting: recordGraphMessages(sent),
  });
  const wardrobe = await runAs(page, () =>
    wireWardrobe<Garment>(asScene(page.scene), page.store, page.game, {
      name: "Closet",
      sets: 2,
      garments: GARMENTS,
      storage: memory(saved),
      carried: [lantern],
      ...extra,
    }),
  );
  return {
    page,
    wardrobe,
    carried,
    refuses,
    sent,
    saved,
    hand: (event, side) => runAs(page, () => hears[event]!({ detail: { side } })),
  };
}

interface Setup {
  isHeadset?: boolean;
  saved?: Map<string, unknown>;
}

async function roomOf(
  count: number,
  extra: Partial<WardrobeOptions<Garment>> & Setup = {},
): Promise<{ network: Network; guests: Guest[] }> {
  const network = await arcadeRoom(count);
  const guests: Guest[] = [];
  for (let index = 0; index < count; index++) guests.push(await wire(network.page(playerOf(index).uid), extra));
  await advance(1000);
  return { network, guests };
}

const lastWords = ({ sent }: Guest): string => String(sent.at(-1)!.data);
const wear = (guest: Guest, garment: Garment) => runAs(guest.page, () => guest.wardrobe.wear(garment));

describe("a wardrobe", () => {
  it("dresses a player for everyone, one garment in each place", async () => {
    const { guests } = await roomOf(2);
    const [host, guest] = guests as [Guest, Guest];
    assert.deepEqual(await wear(guest, "Coat"), { done: true });
    assert.deepEqual(guest.wardrobe.view().wears, ["Coat"], "the board shows a press at once");
    await wear(guest, "Jeans");
    await wear(guest, "Shirt");
    await advance(1000);
    for (const { wardrobe } of guests) assert.deepEqual(wardrobe.wornBy(guest.page.uid), ["Jeans", "Shirt"]);
    assert.deepEqual(host.wardrobe.view().wears, []);
    assert.equal(lastWords(host), "|1:Jeans||1:Shirt||1=1||1^0||1bends|");
    assert.equal(lastWords(guest), "|1:Jeans||1:Shirt||1=1||1^0||1bends||1me||1restsLeft||1restsRight|");
    await runAs(guest.page, () => guest.wardrobe.takeOff("Jeans"));
    await advance(1000);
    assert.deepEqual(host.wardrobe.wornBy(guest.page.uid), ["Shirt"]);
  });

  it("hangs only the joints the garments need, on the wearer's own page", async () => {
    const { guests } = await roomOf(2);
    const [host, guest] = guests as [Guest, Guest];
    await wear(host, "Beret");
    await wear(guest, "Coat");
    await advance(1000);
    assert.deepEqual([...host.carried], [["Closet 1 Head", "HEAD"]]);
    assert.equal(guest.carried.size, BODY_JOINTS.length);
    assert.equal(guest.carried.get("Closet 2 LeftLowerArm"), "LEFTARM_LOWER");
    await wear(guest, "Bowler");
    await runAs(guest.page, () => guest.wardrobe.takeOff("Coat"));
    await advance(1000);
    assert.deepEqual([...guest.carried.keys()], ["Closet 2 Head"]);
    await runAs(guest.page, () => guest.wardrobe.takeOffAll());
    await advance(1000);
    assert.equal(guest.carried.size, 0);
    assert.equal(lastWords(guest), "|1:Beret||1=1||1^0|");
  });

  it("keeps a player's sizes for the next garment and the next visit, and says when a size is the last", async () => {
    const { guests } = await roomOf(2);
    const [host, guest] = guests as [Guest, Guest];
    const resize = (kind: "clothes" | "hat", step: 1 | -1) => runAs(guest.page, () => guest.wardrobe.resize(kind, step));
    assert.deepEqual(await resize("clothes", 1), { done: true });
    await wear(guest, "Coat");
    await resize("clothes", 1);
    await advance(1000);
    assert.match(lastWords(host), /\|1=3\|/);
    const largest = await resize("clothes", 1);
    assert.equal(largest.done === false && largest.refusal, "loosest");
    const smallest = await resize("hat", -1);
    assert.equal(smallest.done === false && smallest.refusal, "tightest");
    const again = await wire(guest.page, { saved: guest.saved });
    assert.deepEqual(again.wardrobe.view().sizes, { clothes: 3, hat: 0 });
  });

  it("turns down who comes when every set is out, until one is free", async () => {
    const { guests } = await roomOf(3);
    const [host, second, third] = guests as [Guest, Guest, Guest];
    await wear(host, "Coat");
    await wear(second, "Coat");
    await advance(1000);
    const answer = await wear(third, "Coat");
    assert.equal(answer.done === false && answer.refusal, "full");
    assert.equal(third.wardrobe.view().isFull, true);
    assert.equal(second.wardrobe.view().isFull, false);
    await runAs(host.page, () => host.wardrobe.takeOffAll());
    await advance(1000);
    assert.deepEqual(await wear(third, "Coat"), { done: true });
    await advance(1000);
    assert.ok(third.carried.has("Closet 1 Hips"));
  });

  it("lets the last set go to the first of two who ask at once, and the other's board goes back", async () => {
    const { guests } = await roomOf(3);
    const [host, second, third] = guests as [Guest, Guest, Guest];
    await wear(host, "Coat");
    await advance(1000);
    await wear(second, "Shirt");
    await wear(third, "Jeans");
    await advance(40_000);
    assert.deepEqual(second.wardrobe.view().wears, ["Shirt"]);
    assert.deepEqual(third.wardrobe.view().wears, []);
    assert.equal(third.carried.size, 0);
  });

  it("changes nothing while the world's own rule says no, on the host's word too", async () => {
    let isOpen = false;
    const { guests } = await roomOf(2, { mayChange: () => isOpen });
    const guest = guests[1]!;
    const answer = await wear(guest, "Coat");
    assert.equal(answer.done === false && answer.refusal, "notNow");
    isOpen = true;
    await wear(guest, "Coat");
    isOpen = false;
    await advance(1000);
    assert.deepEqual(guests[0]!.wardrobe.wornBy(guest.page.uid), []);
  });

  it("frees the set of a player who stays away, and not at once", async () => {
    const { network, guests } = await roomOf(2);
    const [host, guest] = guests as [Guest, Guest];
    await wear(guest, "Coat");
    await advance(1000);
    crash(network, guest.page.uid);
    await advance(8000);
    assert.deepEqual(host.wardrobe.wornBy(guest.page.uid), ["Coat"]);
    await advance(20_000);
    assert.deepEqual(host.wardrobe.wornBy(guest.page.uid), []);
    assert.equal(lastWords(host), "");
  });

  it("carries on under the next host", async () => {
    const { network, guests } = await roomOf(3);
    const [host, second, third] = guests as [Guest, Guest, Guest];
    await wear(third, "Coat");
    await advance(1000);
    crash(network, host.page.uid);
    await advance(25_000);
    assert.deepEqual(second.wardrobe.wornBy(third.page.uid), ["Coat"]);
    await wear(third, "Bowler");
    await advance(1000);
    assert.deepEqual(second.wardrobe.wornBy(third.page.uid), ["Coat", "Bowler"]);
  });

  it("says again what is worn, for a graph that loads late, and hangs again what the app refused", async () => {
    const { guests } = await roomOf(1);
    const guest = guests[0]!;
    guest.refuses.attach = true;
    await wear(guest, "Beret");
    await advance(1000);
    assert.equal(guest.carried.size, 0);
    assert.ok(logLines.some(({ line }) => line.includes('Wardrobe "Closet": this player\'s clothes may hang wrong (not_ready)')));
    guest.refuses.attach = false;
    const before = guest.sent.length;
    await advance(3500);
    assert.equal(guest.carried.size, 1);
    assert.equal(guest.sent.length - before, 2);
    assert.ok(guest.sent.every(({ id }) => id === "Closet:shown"));
  });

  it("lets an arm rest on a flat screen only while its hand is empty, and never in a headset", async () => {
    const { guests } = await roomOf(1);
    const guest = guests[0]!;
    await wear(guest, "Coat");
    await guest.hand("grab", RIGHT);
    await advance(500);
    assert.match(lastWords(guest), /\|1restsLeft\|$/);
    await guest.hand("drop", RIGHT);
    await advance(500);
    assert.match(lastWords(guest), /\|1restsRight\|$/);
    closeRooms();
    const inHeadset = (await roomOf(1, { isHeadset: true })).guests[0]!;
    await wear(inHeadset, "Coat");
    await advance(500);
    assert.match(lastWords(inHeadset), /\|1me\|$/);
  });

  it("stops and takes the joints off when it is disposed", async () => {
    const { guests } = await roomOf(1);
    const guest = guests[0]!;
    await wear(guest, "Coat");
    await advance(500);
    await runAs(guest.page, () => guest.wardrobe.dispose());
    const before = guest.sent.length;
    await advance(5000);
    assert.equal(guest.carried.size, 0);
    assert.equal(guest.sent.length, before);
  });

  it("refuses options that can't work, and says what to change", async () => {
    const network = await arcadeRoom(1);
    const page = network.page(playerOf(0).uid);
    await assert.rejects(
      wire(page, { sets: 0, sizes: { clothes: 2, hat: 1 }, startSizes: { clothes: 2, hat: 0 } }),
      /Wardrobe "Closet".*sets is 0.*clothes start at size 2 of 2/,
    );
  });
});

describe("what the wardrobe's page and its Unity side share", () => {
  const unitySide = ["Wardrobe", "WardrobeGraphs"]
    .map((file) => fs.readFileSync(fileURLToPath(new URL(`../unity/Editor/${file}.cs`, import.meta.url)), "utf8"))
    .join("\n");

  it("are the same words", () => {
    const constants = {
      shown: "ShownMessage",
      mark: "Mark",
      garment: "GarmentWord",
      clothesSize: "ClothesSizeWord",
      hatSize: "HatSizeWord",
      mine: "MineWord",
      bends: "BendsWord",
      rests: "RestsWord",
    };
    for (const [word, name] of Object.entries(constants))
      assert.ok(unitySide.includes(`${name} = "${WARDROBE_WORDS[word as keyof typeof WARDROBE_WORDS]}"`), name);
  });

  it("are the same joints and as many sizes", () => {
    const pose = unitySide.slice(unitySide.indexOf("DefaultRestPose ="), unitySide.indexOf("sealed class Design"));
    const joints = [...pose.matchAll(/\("(\w+)", new Vector3/g)].map(([, name]) => name);
    assert.deepEqual(
      joints,
      [...HEAD_JOINTS, ...BODY_JOINTS].map(([name]) => name),
    );
    const countOf = (list: RegExp): number => unitySide.match(list)![1]!.split(",").length;
    assert.equal(countOf(/\("Chest", new\[\] \{ ([^}]+) \}/), WARDROBE_DEFAULTS.sizes.clothes);
    assert.equal(countOf(/DefaultHatSizes = \{ ([^}]+) \}/), WARDROBE_DEFAULTS.sizes.hat);
  });
});
