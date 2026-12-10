import assert from "node:assert/strict";
import { it } from "node:test";
import { card } from "../src/ui/card.ts";
import { board } from "../src/ui/board.ts";
import { themeWith } from "../src/ui/theme.ts";
import { stubUi, type Made } from "./support/ui.ts";

it("fits a themed card inside a clear panel at the requested anchor", (context) => {
  const { panel, elements } = stubUi(context);
  const theme = themeWith({});
  for (const [fit, vertical] of [
    ["top", "flex-start"],
    ["center", "center"],
    ["bottom", "flex-end"],
  ] as const) {
    const shell = card(panel, theme, { role: "notice", shownAtStart: true, fit });
    const root = elements.at(-1)!;
    const anchor = root.parent as Made;
    assert.equal(shell.root, root);
    assert.deepEqual(anchor.classes, []);
    assert.equal(anchor.styles.position, "absolute");
    assert.equal(anchor.styles.width, "100%");
    assert.equal(anchor.styles.height, "100%");
    assert.equal(anchor.styles.alignItems, "center");
    assert.equal(anchor.styles.justifyContent, vertical);
    assert.deepEqual(root.classes, theme.surface);
    assert.equal(root.styles.width, undefined);
    assert.equal(root.styles.height, undefined);
    assert.equal(root.styles.maxWidth, "100%");
    assert.equal(root.styles.maxHeight, "100%");
    assert.equal(root.styles.padding, `${theme.cards.notice.padding}px`);
    assert.equal(root.styles.borderRadius, `${theme.cards.notice.radius}px`);
    shell.show(false);
    context.mock.timers.tick(theme.fades.quick.ms);
    assert.equal(root.styles.display, "none");
    shell.show(true);
    context.mock.timers.tick(theme.fades.quick.ms);
    assert.equal(root.styles.display, "flex");
  }
});

it("fits a paper board without clipping its text or stretching its canvas", (context) => {
  const { panel, elements } = stubUi(context);
  const theme = themeWith({});
  const shown = board({ panel, pixels: [380, 475] }, theme, {
    face: "paper",
    fit: "top",
    layout: [{ kind: "line", key: "message", variant: "body" }],
  });
  shown.set({ lines: { message: "A short message" } });
  const root = elements.find((element) => element.classes.length)!;
  assert.equal((root.parent as Made).styles.justifyContent, "flex-start");
  assert.equal(root.styles.backgroundColor, theme.colours.paper);
  assert.equal(root.styles.borderWidth, `${theme.sizes.frame}px`);
  assert.equal(root.styles.height, undefined);
  const canvas = elements.find((element) => element.parent === root)!;
  assert.equal(canvas.styles.flexGrow, undefined);
  assert.equal(canvas.styles.overflow, undefined);
  assert.equal(elements.find((element) => element.text === "A short message")!.styles.flexShrink, 0);
});

it("refits a line whose composed words change while its names stay the same", (context) => {
  const { panel, elements } = stubUi(context);
  const shown = board({ panel, pixels: [380, 475] }, themeWith({}), {
    face: "paper",
    layout: [{ kind: "line", key: "turn", variant: "body" }],
  });
  const names = ["Ada"];
  shown.set({ lines: { turn: { names, compose: ([name]) => `${name} draws` } } });
  shown.set({ lines: { turn: { names, compose: ([name]) => `${name} passes` } } });
  assert.ok(elements.some((element) => element.text === "Ada passes"));
});
