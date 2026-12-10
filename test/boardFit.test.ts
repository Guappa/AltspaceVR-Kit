import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { fitBoard, scaledLook } from "../src/ui/boardFit.ts";
import { type BoardPart, boardCanvas, type NamedWords } from "../src/ui/boardLayout.ts";
import { DEFAULT_THEME, themeWith } from "../src/ui/theme.ts";

const theme = DEFAULT_THEME;
const canvas = boardCanvas([400, 475], "painted", theme);
const layout: BoardPart[] = [
  { kind: "line", key: "head", variant: "title" },
  { kind: "line", key: "body", variant: "body", gapAbove: 5 },
  { kind: "line", key: "crew", variant: "body", gapAbove: 5 },
];
const crew = (names: readonly string[]): NamedWords => ({ names, compose: (shown) => `Crew: ${shown.join(", ")}` });
const sentence = "A lantern for every path, lit at dusk and out by dawn.";

describe("board canvas", () => {
  it("is the face less its frame, as a share of the face's size", () => {
    const smaller = boardCanvas([200, 237.5], "painted", theme);
    assert.ok(Math.abs(smaller.width * 2 - canvas.width) < 1e-9);
    assert.ok(Math.abs(smaller.height * 2 - canvas.height) < 1e-9);
  });

  it("keeps a drawn face's words inside its border and padding", () => {
    const drawn = boardCanvas([380, 475], "paper", theme);
    assert.equal(drawn.side, theme.sizes.frame + theme.cards.notice.padding);
  });
});

describe("fitting a board", () => {
  it("leaves words that fit at full size", () => {
    const fit = fitBoard(layout, { lines: { head: "Lanterns", body: sentence, crew: crew(["Ada"]) } }, canvas, theme);
    assert.deepEqual([fit.fits, fit.scale, fit.nameLimit], [true, 1, null]);
  });

  it("shrinks the text before it shortens any name, and never below the readable size", () => {
    const words = { lines: { head: "Lanterns", body: Array(16).fill(sentence).join(" "), crew: crew(["Ada"]) } };
    const fit = fitBoard(layout, words, canvas, theme);
    assert.ok(fit.fits && fit.scale < 1 && fit.nameLimit === null);
  });

  it("keeps text at the readable size however far the board shrinks, and never enlarges smaller text", () => {
    assert.equal(scaledLook({ size: 16, bold: false }, 0.1, theme).size, theme.fit.readable);
    assert.equal(scaledLook({ size: 12, bold: false }, 0.1, theme).size, 12);
  });

  it("shortens only players' names, with an ellipsis, once the smallest text still overflows", () => {
    const names = Array.from({ length: 40 }, (_unused, index) => `Lamplighter of the far ridge ${index}`);
    const fit = fitBoard(layout, { lines: { head: "Lanterns", body: sentence, crew: crew(names) } }, canvas, theme);
    assert.ok(fit.nameLimit !== null);
    assert.equal(fit.lines.body, sentence);
    assert.match(fit.lines.crew!, /^Crew: Lamplig.*…/);
  });

  it("counts a button whose label is wider than the canvas as not fitting at that size", () => {
    const wide: BoardPart[] = [{ kind: "button", key: "go", size: "lg", press: () => {} }];
    const label = "Light every lantern along the long path down to the harbour";
    const fit = fitBoard(wide, { lines: {}, buttons: { go: label } }, canvas, theme);
    assert.ok(fit.scale < 1 || !fit.fits);
  });

  it("leaves out a hidden line", () => {
    const fit = fitBoard(layout, { lines: { head: "Lanterns", body: null } }, canvas, theme);
    assert.deepEqual(Object.keys(fit.lines), ["head"]);
  });
});

it("turns down a fit step too small to ever shrink a board's text", () => {
  for (const step of [0, -0.1, 0.001, Number.NaN]) assert.throws(() => themeWith({ fit: { step } }), /fit\.step/);
  assert.equal(themeWith({ fit: { step: 0.05 } }).fit.step, 0.05);
});
