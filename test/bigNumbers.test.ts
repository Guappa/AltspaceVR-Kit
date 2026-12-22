import assert from "node:assert/strict";
import { it } from "node:test";
import { formatBigNumber, LONG_SCALE_NAMES, SHORT_SCALE_SUFFIXES } from "../src/math/index.ts";

it("names each scale at three significant figures, from a thousand through a decillion", () => {
  assert.deepEqual(
    [999, 1000, 12_500, 999_499, 1_234_567, 98_760_000, 4.56e11, 1e15, 1.234e33, 9.994e35].map((value) => formatBigNumber(value)),
    ["999", "1.00k", "12.5k", "999k", "1.23M", "98.8M", "456B", "1.00Qa", "1.23Dc", "999Dc"],
  );
  assert.equal(SHORT_SCALE_SUFFIXES.length, 1000);
});

it("names every scale past a decillion up to the 999th -illion, each name and suffix its own", () => {
  assert.deepEqual(
    [11, 16, 19, 20, 21, 23, 27, 30, 100, 101, 106, 200, 999].map((illion) => LONG_SCALE_NAMES[illion]),
    [
      "undecillion",
      "sexdecillion",
      "novemdecillion",
      "vigintillion",
      "unvigintillion",
      "tresvigintillion",
      "septemvigintillion",
      "trigintillion",
      "centillion",
      "uncentillion",
      "sexcentillion",
      "ducentillion",
      "novenonagintanongentillion",
    ],
  );
  assert.equal(new Set(LONG_SCALE_NAMES).size, LONG_SCALE_NAMES.length);
  assert.equal(new Set(SHORT_SCALE_SUFFIXES).size, SHORT_SCALE_SUFFIXES.length);
  assert.equal(formatBigNumber(1.234e36), "1.23UDc");
  assert.equal(formatBigNumber(1e303, { style: "long" }), "1.00 centillion");
  assert.equal(formatBigNumber(1e303), "1.00Ce");
  assert.equal(formatBigNumber(Number.MAX_VALUE), "180UCe");
  assert.equal(formatBigNumber(Number.MAX_VALUE, { style: "long" }), "180 uncentillion");
  assert.equal(formatBigNumber(10n ** 3000n * 5n, { style: "long" }), "5.00 novenonagintanongentillion");
  assert.equal(formatBigNumber(10n ** 3003n), "1.00e3003");
});

it("carries rounding into the next scale and into scientific notation past the last", () => {
  assert.equal(formatBigNumber(999.96), "1.00k");
  assert.equal(formatBigNumber(999_900), "1.00M");
  assert.equal(formatBigNumber(999_999_999), "1.00B");
  assert.equal(formatBigNumber(9.996e35), "1.00UDc");
  assert.equal(formatBigNumber(10n ** 3003n - 1n), "1.00e3003");
});

it("keeps small numbers plain without trailing zeros", () => {
  assert.deepEqual(
    [0, -0, 5, 12.5, 0.123456, 0.000123, 999.4].map((value) => formatBigNumber(value)),
    ["0", "0", "5", "12.5", "0.123", "0.000123", "999"],
  );
});

it("signs negatives and reads infinities as such", () => {
  assert.equal(formatBigNumber(-12_500), "-12.5k");
  assert.equal(formatBigNumber(-999_999), "-1.00M");
  assert.equal(formatBigNumber(Number.POSITIVE_INFINITY), "∞");
  assert.equal(formatBigNumber(Number.NEGATIVE_INFINITY), "-∞");
  assert.throws(() => formatBigNumber(Number.NaN), /NaN/);
});

it("reads BigInt and whole-number strings past a number's range", () => {
  assert.equal(formatBigNumber(12_500n), "12.5k");
  assert.equal(formatBigNumber(999_999n), "1.00M");
  assert.equal(formatBigNumber(-(10n ** 400n) * 4n), "-40.0DTgCe");
  assert.equal(formatBigNumber("123456789012345678901234567890123456789"), "123UDc");
  assert.equal(formatBigNumber("-0"), "0");
  assert.equal(formatBigNumber("42"), "42");
  assert.throws(() => formatBigNumber("12.5"), /whole number/);
  assert.throws(() => formatBigNumber("1e9"), /whole number/);
});

it("spells each scale out in the long style, from a thousand through a decillion", () => {
  const scales = LONG_SCALE_NAMES.slice(0, 11).map((_name, scale) =>
    formatBigNumber(1.234 * 10 ** (3 * scale + 3), { style: "long" }),
  );
  assert.deepEqual(scales, [
    "1.23 thousand",
    "1.23 million",
    "1.23 billion",
    "1.23 trillion",
    "1.23 quadrillion",
    "1.23 quintillion",
    "1.23 sextillion",
    "1.23 septillion",
    "1.23 octillion",
    "1.23 nonillion",
    "1.23 decillion",
  ]);
  assert.equal(formatBigNumber(12_500, { style: "long" }), "12.5 thousand");
  assert.equal(formatBigNumber(-999_999n, { style: "long" }), "-1.00 million");
  assert.equal(formatBigNumber(9.996e35, { style: "long" }), "1.00 undecillion");
  assert.equal(formatBigNumber(999, { style: "long" }), "999");
});

it("takes a world's own long names, after a space, with its decimal separator", () => {
  const swedish = ["tusen", "miljoner", "miljarder"];
  assert.equal(formatBigNumber(1_234_567, { style: "long", names: swedish, decimalSeparator: "," }), "1,23 miljoner");
  assert.equal(formatBigNumber(4.5e9, { style: "long", names: swedish }), "4.50 miljarder");
  assert.equal(formatBigNumber(4.5e12, { style: "long", names: swedish }), "4.50e12");
  assert.equal(formatBigNumber(1_234_567, { style: "long", suffixes: [" tn", " mn"] }), "1.23 million");
});

it("takes scientific-only, a world's own scale names and its decimal separator", () => {
  assert.equal(formatBigNumber(1_234_567, { style: "scientific" }), "1.23e6");
  assert.equal(formatBigNumber(999, { style: "scientific" }), "999");
  assert.equal(formatBigNumber(1_234_567, { style: "short" }), "1.23M");
  assert.equal(formatBigNumber(1_234_567, { suffixes: [" tn", " mn"] }), "1.23 mn");
  assert.equal(formatBigNumber(1.5e9, { suffixes: [" tn", " mn"] }), "1.50e9");
  assert.equal(formatBigNumber(12_500, { suffixes: [] }), "1.25e4");
  assert.equal(formatBigNumber(12_500, { decimalSeparator: "," }), "12,5k");
  assert.equal(formatBigNumber(12.5, { decimalSeparator: "," }), "12,5");
});
