import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  checkShowdown,
  commitTo,
  dealSealed,
  type Opening,
  openSeat,
  opens,
  publishSealKey,
  readSealedSeats,
  SEAL_KEY_PATH,
  type SealKeys,
  sealContext,
  sealKeyOf,
  sealKeys,
  sealTo,
} from "../src/features/index.ts";
import type { DeviceStorage } from "../src/sdk/index.ts";

function memoryStorage(): DeviceStorage & { kept: Map<string, string> } {
  const kept = new Map<string, string>();
  return {
    kept,
    read: (key) => (kept.has(key) ? JSON.parse(kept.get(key)!) : null),
    write: (key, value) => void kept.set(key, JSON.stringify(value)),
    remove: (key) => void kept.delete(key),
  };
}

const contextOf = (seat: number): string => sealContext("lounge-tables", 0, "deal-7", seat);

async function threeSeats(): Promise<{ keys: SealKeys[]; dealt: Awaited<ReturnType<typeof dealSealed>> }> {
  const keys = await Promise.all([0, 1, 2].map(() => sealKeys(memoryStorage(), "game")));
  const hands = new Map(
    [["a", "b"], ["c"], ["d", "e"]].map((items, seat) => [seat, { items, publicKey: keys[seat]!.publicKey }] as const),
  );
  return { keys, dealt: await dealSealed(hands, contextOf) };
}

describe("a sealed box", () => {
  it("opens for its own key and context only", async () => {
    const [anna, ben] = [await sealKeys(memoryStorage(), "game"), await sealKeys(memoryStorage(), "game")];
    const box = await sealTo(anna.publicKey, "the door key", contextOf(0));
    assert.equal(await anna.open(box, contextOf(0)), "the door key");
    assert.equal(await ben.open(box, contextOf(0)), null, "another player's key");
    assert.equal(await anna.open(box, contextOf(1)), null, "moved to another seat");
    assert.equal(await anna.open({ ...box, box: box.box.slice(0, -2) }, contextOf(0)), null, "tampered with");
  });

  it("keeps a page's keys on the device, so a reload still opens what was sealed to it", async () => {
    const storage = memoryStorage();
    const before = await sealKeys(storage, "game");
    const box = await sealTo(before.publicKey, "kept", contextOf(0));
    const after = await sealKeys(storage, "game");
    assert.equal(after.publicKey, before.publicKey);
    assert.equal(await after.open(box, contextOf(0)), "kept");
    const otherWorld = await sealKeys(storage, "other");
    assert.notEqual(otherWorld.publicKey, before.publicKey, "another world on the device keeps its own pair");
    assert.equal(await otherWorld.open(box, contextOf(0)), null);
  });

  it("publishes the public key in the player's own user state and reads another player's from theirs", async () => {
    const userState = new Map<string, unknown>();
    const scene = {
      UserStateSet: async (key: string, value: unknown) => void userState.set(`uid-anna:${key}`, value),
      UserStateGet: async (key: string, uid?: string) => userState.get(`${uid}:${key}`),
    };
    const keys = await sealKeys(memoryStorage(), "game");
    await publishSealKey(scene, keys);
    assert.equal(userState.get(`uid-anna:${SEAL_KEY_PATH}`), keys.publicKey);
    assert.equal(await sealKeyOf(scene, "uid-anna"), keys.publicKey);
    assert.equal(await sealKeyOf(scene, "uid-ben"), null);
  });
});

describe("a commitment", () => {
  it("opens only with the items and salt it was made from", async () => {
    const { commitment, opening } = await commitTo(["c", "a"]);
    assert.ok(await opens(commitment, opening));
    assert.equal(await opens(commitment, { ...opening, items: ["a", "c"] }), false);
    assert.equal(await opens(commitment, { ...opening, salt: "00" }), false);
    const again = await commitTo(["c", "a"]);
    assert.notEqual(again.commitment, commitment, "a fresh salt, so the same items never commit alike");
  });
});

describe("a sealed deal", () => {
  it("lets each seat open its own items and no other seat's, checked against its commitment", async () => {
    const { keys, dealt } = await threeSeats();
    const own = await openSeat(keys[1]!, dealt.seats["1"]!, contextOf(1));
    assert.deepEqual(own?.items, ["c"]);
    assert.equal(await openSeat(keys[0]!, dealt.seats["1"]!, contextOf(1)), null);
    const recommitted = { ...dealt.seats["1"]!, commitment: (await commitTo(["z"])).commitment };
    assert.equal(
      await openSeat(keys[1]!, recommitted, contextOf(1)),
      null,
      "a dealer that sealed one hand and committed another",
    );
  });

  it("travels whole through a table's state and reads nothing else as sealed seats", async () => {
    const { dealt } = await threeSeats();
    const stored = JSON.parse(JSON.stringify(dealt.seats)) as unknown;
    assert.deepEqual(readSealedSeats(stored, 3), dealt.seats);
    assert.equal(readSealedSeats(stored, 2), null, "a seat past the table's");
    assert.equal(readSealedSeats({ 0: { commitment: "not hex", box: dealt.seats["0"]!.box } }, 3), null);
    for (const key of ["01", "1.0", " 1", "1e0"])
      assert.equal(readSealedSeats({ [key]: dealt.seats["1"] }, 3), null, `"${key}" names seat 1 only loosely`);
  });

  it("reads a deal with no sealed seat, which space state drops, as no seats", async () => {
    const { seats } = await dealSealed(new Map(), contextOf);
    assert.deepEqual(readSealedSeats(seats, 3), {});
    assert.deepEqual(readSealedSeats(undefined, 3), {});
    assert.equal(readSealedSeats(null, 3), null);
  });

  it("holds every honest opening at showdown and breaks a forged, repeated or conjured one", async () => {
    const { keys, dealt } = await threeSeats();
    const shown = (changes: Record<number, Opening>): Map<number, Opening> =>
      new Map([...dealt.openings, ...Object.entries(changes).map(([seat, opening]) => [Number(seat), opening] as const)]);
    assert.deepEqual(await checkShowdown(dealt.seats, dealt.openings, ["a", "b", "c", "d", "e"]), {
      held: [0, 1, 2],
      broken: [],
    });
    const forged = shown({ 1: { ...dealt.openings.get(1)!, items: ["e"] } });
    assert.deepEqual(await checkShowdown(dealt.seats, forged), { held: [0, 2], broken: [1] }, "seat 2 committed to e");
    assert.deepEqual(await checkShowdown(dealt.seats, shown({ 7: { items: ["a"], salt: "00" } })), {
      held: [0, 1, 2],
      broken: [7],
    });
    const twice = await dealSealed(
      new Map([0, 1].map((seat) => [seat, { items: ["a"], publicKey: keys[seat]!.publicKey }])),
      contextOf,
    );
    assert.deepEqual(
      await checkShowdown(twice.seats, twice.openings),
      { held: [], broken: [0, 1] },
      "one item dealt to two seats",
    );
    const conjured = await checkShowdown(dealt.seats, dealt.openings, ["a", "b", "c", "d"]);
    assert.deepEqual(conjured, { held: [0, 1], broken: [2] }, "an item the pile never held");
  });
});
