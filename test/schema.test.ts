import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { FIELDS, packRecord, readRecord, type Schema } from "../src/net/index.ts";

interface Lantern {
  id: number;
  glow: number;
  colour: "amber" | "blue";
  hangsFrom: number | null;
  tags: number[];
}

interface Garden {
  t: number;
  lanterns: Lantern[];
}

const COLOURS = ["amber", "blue"] as const;
const LANTERN: Schema<Lantern> = {
  id: FIELDS.count,
  glow: FIELDS.decimal(2),
  colour: FIELDS.oneOf(COLOURS),
  hangsFrom: FIELDS.orNone(FIELDS.count),
  tags: FIELDS.listOf(FIELDS.count),
};
const GARDEN: Schema<Garden> = { t: FIELDS.decimal(3), lanterns: FIELDS.listOf(FIELDS.rowOf(LANTERN)) };

const GARDEN_VALUE: Garden = {
  t: 12.34567,
  lanterns: [
    { id: 3, glow: 0.456, colour: "blue", hangsFrom: null, tags: [1, 2] },
    { id: 4, glow: 1, colour: "amber", hangsFrom: 3, tags: [] },
  ],
};

const wire = (): Record<string, unknown> => JSON.parse(JSON.stringify(packRecord(GARDEN_VALUE, GARDEN)));

describe("a schema", () => {
  it("packs rows as bare arrays, words as their index, and numbers to its places", () => {
    assert.deepEqual(wire(), {
      t: 12.346,
      lanterns: [
        [3, 0.46, 1, null, [1, 2]],
        [4, 1, 0, 3, []],
      ],
    });
  });

  it("reads back what it packed, to its rounding", () => {
    assert.deepEqual(readRecord(wire(), GARDEN), {
      t: 12.346,
      lanterns: [
        { id: 3, glow: 0.46, colour: "blue", hangsFrom: null, tags: [1, 2] },
        { id: 4, glow: 1, colour: "amber", hangsFrom: 3, tags: [] },
      ],
    });
  });

  it("keeps whatever else the message carries beside the record", () => {
    assert.ok(readRecord({ ...wire(), tag: "garden-snapshot" }, GARDEN));
  });

  const spoiled: [string, (message: Record<string, unknown>) => void][] = [
    ["a missing field", (message) => delete message.t],
    ["a number that isn't finite", (message) => (message.t = null)],
    ["a count below nothing", (message) => ((message.lanterns as unknown[][])[0]![0] = -1)],
    ["a count with a fraction", (message) => ((message.lanterns as unknown[][])[0]![0] = 1.5)],
    ["a word outside its set", (message) => ((message.lanterns as unknown[][])[0]![2] = 7)],
    ["a row of the wrong length", (message) => (message.lanterns as unknown[][])[0]!.push(0)],
    ["a list that is no list", (message) => ((message.lanterns as unknown[][])[1]![4] = 5)],
    ["a list with one bad item", (message) => ((message.lanterns as unknown[][])[1]![4] = [1, "two"])],
    ["a row that is no row", (message) => ((message.lanterns as unknown[])[0] = { id: 3 })],
  ];
  for (const [what, spoil] of spoiled) {
    it(`turns the whole record down for ${what}`, () => {
      const message = wire();
      spoil(message);
      assert.equal(readRecord(message, GARDEN), null);
    });
  }

  it("turns down what is no record at all, and a field only an inherited key holds", () => {
    for (const message of [null, 3, "garden", [1, 2]]) assert.equal(readRecord(message, GARDEN), null);
    const inherited = Object.create({ t: 1 }) as Record<string, unknown>;
    inherited.lanterns = [];
    assert.equal(readRecord(inherited, GARDEN), null);
  });

  it("reads text only where its check accepts it", () => {
    const named: Schema<{ name: string }> = { name: FIELDS.text((value) => value.length <= 4) };
    assert.deepEqual(readRecord({ name: "rose" }, named), { name: "rose" });
    assert.equal(readRecord({ name: "sunflower" }, named), null);
    assert.equal(readRecord({ name: 4 }, named), null);
  });

  it("tells the host when it packs a field its readers reject", (context) => {
    const errors = context.mock.method(console, "error", () => {});
    packRecord({ t: 1, lanterns: [{ id: -1, glow: 0, colour: "amber", hangsFrom: null, tags: [] }] }, GARDEN);
    assert.equal(errors.mock.callCount(), 1);
    assert.match(String(errors.mock.calls[0]?.arguments[0]), /"lanterns"/);
    packRecord(GARDEN_VALUE, GARDEN);
    assert.equal(errors.mock.callCount(), 1);
  });
});
