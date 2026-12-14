import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DEFAULT_THEME, offerOverflow, type OfferFace } from "../src/ui/index.ts";

const FACE: OfferFace = { image: "light.png", title: "Light", line: "Lights the path", price: "40 coins", badge: null };

describe("an offer card's fit", () => {
  it("passes a short title and lines that wrap", () => {
    assert.deepEqual(
      offerOverflow({ ...FACE, line: "Lights the path for everyone walking it after dark, all night long" }, DEFAULT_THEME),
      [],
    );
  });

  it("flags a title too wide for the card's one title row", () => {
    assert.equal(offerOverflow({ ...FACE, title: "An Exceedingly Bright Light" }, DEFAULT_THEME).length, 1);
  });

  it("flags a line and notes that wrap past the rows the menu's panel holds", () => {
    const rows = DEFAULT_THEME.sizes.offerWordRows;
    const row = "Lights the path";
    assert.deepEqual(offerOverflow({ ...FACE, line: row, notes: Array(rows - 1).fill(row) }, DEFAULT_THEME), []);
    assert.equal(offerOverflow({ ...FACE, line: row, notes: Array(rows).fill(row) }, DEFAULT_THEME).length, 1);
  });

  it("flags a word in a line or a note too wide to wrap", () => {
    const long = "Incomprehensibilities";
    assert.equal(offerOverflow({ ...FACE, notes: [`Strong vs ${long.repeat(2)}`] }, DEFAULT_THEME).length, 1);
    assert.equal(offerOverflow({ ...FACE, line: long }, DEFAULT_THEME).length, 0);
  });
});
