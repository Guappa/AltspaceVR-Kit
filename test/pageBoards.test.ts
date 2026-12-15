import assert from "node:assert/strict";
import { it } from "node:test";
import { clientPoint, sheetMapping, screenArea } from "../src/features/pageScreens.ts";
import { screenPacer, type ScreenClock } from "../src/features/pageScreens/pacer.ts";
import {
  canvasTextMeasure,
  compactNumber,
  compactNumbers,
  fitBigNumber,
  fitPageText,
  PAGE_TEXT_FLOOR,
  pageBoardFrame,
  pageBoardKey,
  pageCardRow,
  pageChanges,
  pageCurrent,
  pageFooter,
  pageOfferCard,
  pagePurse,
  pageTitle,
} from "../src/ui/pageBoards/index.ts";
import { PAGE_BOARD_STYLE } from "../src/ui/pageBoards/styles.ts";
import type { MenuContent } from "../src/ui/menu.ts";
import { pageDocument } from "./support/pageDom.ts";

it("undoes visible-area zoom and page offsets without reading viewport scale", () => {
  const size = { width: 2880, height: 1440 };
  for (const zoom of [1, 0.5])
    for (const offset of [0, 0.375]) {
      const mapping = sheetMapping(size, {
        width: size.width / zoom,
        height: size.height / zoom,
        pageLeft: offset,
        pageTop: offset,
      });
      const point = clientPoint({ x: 720, y: 360 }, mapping, { x: 0, y: 0 });
      assert.deepEqual(point, { x: 720 / zoom + offset, y: 360 / zoom + offset });
      assert.deepEqual(clientPoint({ x: 720, y: 360 }, mapping, { x: offset, y: offset }), { x: 720 / zoom, y: 360 / zoom });
    }
});

it("keeps design pixels while scaling a region", (context) => {
  const body = pageDocument(context);
  const region = screenArea(
    body as unknown as HTMLElement,
    { x: 720, y: 360, width: 720, height: 360 },
    { width: 960, height: 480 },
  );
  assert.equal(region.style.width, "960px");
  assert.equal(region.style.transform, "scale(0.75, 0.75)");
});

it("paces changed screens with a per-frame cap, an early request and immediate forced writes", () => {
  const timers: { callback: () => void; delay: number; active: boolean }[] = [];
  const frames: { callback: () => void; active: boolean }[] = [];
  const timed = (callback: () => void, delay: number): (() => void) => {
    const timer = { callback, delay, active: true };
    timers.push(timer);
    return () => {
      timer.active = false;
    };
  };
  const clock: ScreenClock = {
    interval: timed,
    timeout: timed,
    frame(callback) {
      const frame = { callback, active: true };
      frames.push(frame);
      return () => {
        frame.active = false;
      };
    },
  };
  const pacer = screenPacer({ clock });
  const written: number[] = [];
  let version = 1;
  for (let index = 0; index < 8; index++)
    pacer.register(() => ({
      key: `${version}`,
      write: () => {
        written.push(index);
      },
    }));
  assert.equal(timers[0]!.delay, 250);
  timers[0]!.callback();
  assert.deepEqual(written, []);
  frames.shift()!.callback();
  assert.deepEqual(written, [0, 1, 2]);
  frames.shift()!.callback();
  assert.equal(written.length, 6);
  pacer.force();
  assert.equal(written.length, 8);
  timers[0]!.callback();
  assert.equal(written.length, 8);
  version++;
  pacer.request();
  pacer.request();
  assert.equal(timers.length, 2);
  assert.equal(timers[1]!.delay, 100);
  timers[1]!.callback();
  pacer.force();
  assert.equal(written.length, 16);
  assert.ok(frames.every((frame) => !frame.active));
  pacer.dispose();
  assert.equal(timers[0]!.active, false);
});

it("measures, shrinks, then ellipsises at the minimum font size", () => {
  const measure = (text: string, font: string): number => text.length * Number(/ (\d+)px/.exec(font)![1]);
  const style = { family: "sans-serif", size: 30, minimum: 20, width: 100 };
  assert.deepEqual(fitPageText("four", style, measure), { text: "four", size: 25 });
  assert.deepEqual(fitPageText("lengthy words", style, measure), { text: "leng…", size: 20 });
});

it("shortens long numbers before the type gets small, and keeps them in full while they fit", () => {
  const measure = (text: string, font: string): number => text.length * Number(/ (\d+)px/.exec(font)![1]);
  const style = { family: "sans-serif", size: 30, minimum: 18, width: 400 };
  assert.deepEqual(fitPageText("99999 gold coins", style, measure), { text: "99999 gold coins", size: 25 });
  assert.deepEqual(fitPageText("999999 gold 102400 coins", style, measure), { text: "1.00M gold 102k coins", size: 19 });
  assert.equal(compactNumbers("12500 and 1250000 but 9999"), "12.5k and 1.25M but 9999");
  assert.equal(compactNumbers("999999 and 1250000000 and 4000000000000000000000000000000000000"), "1.00M and 1.25B and 4.00e36");
});

it("spells a big number out while its row fits, then falls back to short names, then scientific notation", () => {
  const measure = (text: string, font: string): number => text.length * Number(/ (\d+)px/.exec(font)![1]);
  const fitted = (width: number): string =>
    fitBigNumber(1.234e15, { family: "sans-serif", size: 20, minimum: 18, width }, measure);
  assert.deepEqual([400, 288, 287, 108, 107, 40].map(fitted), [
    "1.23 quadrillion",
    "1.23 quadrillion",
    "1.23Qa",
    "1.23Qa",
    "1.23e15",
    "1.23e15",
  ]);
});

it("takes a shorter name that fits at the smallest readable size over scientific notation that does not", () => {
  const measure = (text: string, font: string): number => text.length * Number(/ (\d+)px/.exec(font)![1]);
  assert.equal(fitBigNumber(1e15, { family: "sans-serif", size: 40, minimum: 18, width: 110 }, measure), "1.00Qa");
});

it("fits a big number within its row and in a world's own words", () => {
  const measure = (text: string, font: string): number => text.length * Number(/ (\d+)px/.exec(font)![1]);
  const style = { family: "sans-serif", size: 20, minimum: 18, width: 350 };
  const row = (number: string): string => `Gold: ${number}`;
  assert.equal(fitBigNumber(1_234_567, style, measure, { row }), "Gold: 1.23 million");
  assert.equal(fitBigNumber(1.234e15, style, measure, { row }), "Gold: 1.23Qa");
  const swedish = { names: ["tusen", "miljoner"], suffixes: [" tn", " mn"], decimalSeparator: "," };
  assert.equal(fitBigNumber(1_234_567, style, measure, { ...swedish, row }), "Gold: 1,23 miljoner");
  assert.equal(fitBigNumber(1_234_567, { ...style, width: 240 }, measure, { ...swedish, row }), "Gold: 1,23 mn");
});

it("leaves decimals, times and dates whole, and shortens a number that ends a sentence", () => {
  assert.equal(compactNumbers("3.14159 and 12500.75 and 1/1/20241"), "3.14159 and 12500.75 and 1/1/20241");
  assert.equal(compactNumbers("You hold 12500."), "You hold 12.5k.");
});

it("keeps a bounded number of measured widths", (context) => {
  let measured = 0;
  const canvas = {
    getContext: () => ({
      font: "",
      measureText: (text: string) => {
        measured++;
        return { width: text.length };
      },
    }),
  };
  Object.defineProperty(globalThis, "document", { configurable: true, value: { createElement: () => canvas } });
  context.after(() => Reflect.deleteProperty(globalThis, "document"));
  const measure = canvasTextMeasure();
  measure("first", "20px serif");
  for (let count = 0; count < 5000; count++) measure(String(count), "20px serif");
  const before = measured;
  measure("first", "20px serif");
  assert.equal(measured, before + 1);
});

it("lets a card's description shrink and clip, so its price and button keep their place", () => {
  const rule = /:where\(\.page-board\) \.line\{([^}]*)\}/.exec(PAGE_BOARD_STYLE)?.[1] ?? "";
  assert.match(rule, /min-height:0/);
  assert.match(rule, /overflow:hidden/);
});

it("never fits text below the page text floor, whatever minimum a style asks for", () => {
  const measure = (text: string, font: string): number => text.length * Number(/ (\d+)px/.exec(font)![1]);
  const style = { family: "sans-serif", size: 24, minimum: 8, width: 90 };
  assert.deepEqual(fitPageText("lengthy words", style, measure), { text: "leng…", size: PAGE_TEXT_FLOOR });
});

it("composes every board part, retains nodes and writes nothing for unchanged content", (context) => {
  const body = pageDocument(context);
  const measure = canvasTextMeasure();
  const style = { family: "sans-serif", size: 20, minimum: 12, width: 200 };
  const title = pageTitle(measure, style);
  const purse = pagePurse(measure, style);
  const current = pageCurrent(measure, style, { label: "Current", tier: (tier, total) => `${tier}/${total}` });
  const card = pageOfferCard("0", measure, { title: style, price: style, button: style, disabled: style });
  const footer = pageFooter(measure, style, [{ action: "remove", variant: "danger" }]);
  let presses = 0;
  const content: MenuContent = {
    layout: "one",
    title: "Counter",
    readout: "42",
    note: "Ready",
    current: { image: "current.png", name: "Item", line: "Details", tier: 1, tiers: 3, health: "8/10" },
    offers: [
      {
        face: { image: "offer.png", title: "Next", line: "Details", price: "10", badge: "gold:New" },
        action: () => ({ text: "Buy", open: true }),
        press: () => {},
      },
    ],
    actions: [
      {
        variant: "danger",
        label: () => ({ text: "Remove", open: true }),
        press: () => {
          presses++;
        },
      },
    ],
  };
  pageBoardFrame(
    body as unknown as HTMLElement,
    { width: 960, height: 480 },
    { header: [title.root, purse.root], body: pageCardRow([current.root, card.root]), footer: footer.root },
  );
  const changed = pageChanges();
  const write = (): void => {
    title.set(content.title);
    purse.set(content.readout);
    current.set(content.current);
    card.set(content.offers[0]!.face, content.offers[0]!.action());
    footer.set(content.note, content.actions);
  };
  changed(pageBoardKey(content), write);
  assert.equal(body.querySelector(".title")!.textContent, "Counter");
  assert.equal(body.querySelector(".amount")!.textContent, "42");
  assert.equal(body.querySelector(".current-name")!.textContent, "Item");
  assert.equal(body.querySelector(".health")!.textContent, "8/10");
  assert.equal(body.querySelector(".note")!.textContent, "Ready");
  assert.equal(body.querySelector(".act")!.dataset.act, "0");
  assert.equal(body.querySelector(".cost")!.textContent, "10");
  const nodes = body.all();
  const writes = nodes.map((node) => node.writes);
  changed(pageBoardKey(content), write);
  write();
  assert.deepEqual(body.all(), nodes);
  assert.deepEqual(
    nodes.map((node) => node.writes),
    writes,
  );
  footer.press("remove");
  assert.equal(presses, 1);
  content.readout = "43";
  changed(pageBoardKey(content), write);
  assert.equal(body.querySelector(".amount")!.textContent, "43");
  assert.equal(body.querySelector(".name")!.textContent, "Next");
});

it("reads an offer badge as the UI Kit does: no tone is an overlay, and a list shows its first entry", (context) => {
  const body = pageDocument(context);
  const style = { family: "sans-serif", size: 20, minimum: 12, width: 200 };
  const card = pageOfferCard("0", canvasTextMeasure(), { title: style, price: style, button: style, disabled: style });
  body.append(card.root as never);
  const shownBadge = (badge: string): [string, boolean] => {
    card.set({ image: "offer.png", title: "Next", line: "Details", price: "10", badge }, { text: "Buy", open: true });
    const made = body.querySelector(".badge")!;
    return [made.textContent, made.classList.contains("gold")];
  };
  assert.deepEqual(shownBadge("New"), ["New", false]);
  assert.deepEqual(shownBadge("gold:STAFF PICK;danger:LIVE"), ["STAFF PICK", true]);
  assert.deepEqual(shownBadge("A\\;B"), ["A;B", false]);
});

it("gives each footer slot of a shared variant its own action", (context) => {
  pageDocument(context);
  const style = { family: "sans-serif", size: 20, minimum: 12, width: 200 };
  const pressed: string[] = [];
  const footer = pageFooter(canvasTextMeasure(), style, [
    { action: "back", variant: "secondary" },
    { action: "skip", variant: "secondary" },
  ]);
  const action = (text: string) => ({
    variant: "secondary" as const,
    label: () => ({ text, open: true }),
    press: () => {
      pressed.push(text);
    },
  });
  footer.set(null, [action("Back"), action("Skip")]);
  footer.press("skip");
  footer.press("back");
  assert.deepEqual(pressed, ["Skip", "Back"]);
  assert.deepEqual(Array.from(footer.root.children, (button) => button.textContent).slice(1), ["Back", "Skip"]);
});

it("keeps compactNumber's output for callers that use it", () => {
  assert.equal(compactNumber(12_500), "12.5k");
  assert.equal(compactNumber(1_250_000), "1.3M");
  assert.equal(compactNumber(999_999), "1M");
  assert.equal(compactNumber(9_999), "9999");
});
