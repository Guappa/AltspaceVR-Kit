import assert from "node:assert/strict";
import { it } from "node:test";
import { stubUi, type Made } from "./support/ui.ts";
import { menu, type MenuAction, type MenuContent } from "../src/ui/menu.ts";
import { heldItemOverflow, type HeldItem } from "../src/ui/heldItem.ts";
import { themeWith } from "../src/ui/theme.ts";

const action = (variant: MenuAction["variant"], text: string): MenuAction => ({
  variant,
  label: () => ({ text, open: true }),
  press: () => {},
});

const content = (actions: MenuAction[]): MenuContent => ({
  layout: "owned",
  title: "Sword",
  readout: "0",
  offers: [],
  note: null,
  actions,
});

it("sets a danger action at the far end from the others, and keeps a gap round every button", (context) => {
  const { buttons, panel } = stubUi(context);
  const theme = themeWith({ spacing: { buttonGap: 12 } });
  const shown = menu(panel, theme);
  shown.show(true);
  shown.render(content([action("danger", "Sell"), action("primary", "Respawn")]));
  const [sell, respawn] = buttons;
  const row = (sell!.parent as Made).parent as Made;
  assert.equal(row.styles.justifyContent, "space-between");
  assert.notEqual(sell!.parent, respawn!.parent);
  assert.equal((respawn!.parent as Made).parent, row);
  for (const button of [sell!, respawn!])
    for (const side of ["marginTop", "marginBottom", "marginLeft", "marginRight"]) assert.equal(button.styles[side], "6px");
});

it("keeps actions together at the end when none of them is a danger", (context) => {
  const { buttons, panel } = stubUi(context);
  const shown = menu(panel, themeWith({}));
  shown.show(true);
  shown.render(content([action("secondary", "Back"), action("primary", "Respawn")]));
  const [back, respawn] = buttons;
  assert.equal(back!.parent, respawn!.parent);
  assert.equal(((back!.parent as Made).parent as Made).styles.justifyContent, "flex-end");
});

const HELD: HeldItem = {
  heading: "Carried",
  offersHeading: "Available",
  image: "lantern.png",
  title: "Lantern",
  line: "Lights the path",
  notes: ["Lasts all night"],
  stats: "2 improvements",
};

const withOffers = (): MenuContent => ({
  ...content([]),
  offers: [
    {
      face: { image: "lamp.png", title: "Lamp", line: "A brighter light", price: "40 tokens", badge: null },
      action: () => ({ text: "Buy", open: true }),
      press: () => {},
    },
  ],
});

it("builds the held panel left of a divider and headed offers, with wrapped details and no action control", (context) => {
  const { panel, elements, cards, buttons } = stubUi(context);
  const theme = themeWith({});
  menu(panel, theme).render({ ...withOffers(), held: HELD });
  const held = elements.find((element) => element.styles.backgroundColor === theme.colours.heldBackground)!;
  const column = held.parent as Made;
  const row = column.parent as Made;
  const [left, divider, offers] = elements.filter((element) => element.parent === row);
  assert.equal(left, column);
  assert.equal(column.styles.width, `${theme.sizes.offerWidth}px`);
  assert.equal(divider!.styles.backgroundColor, theme.colours.divider);
  assert.equal(divider!.styles.width, `${theme.sizes.divider}px`);
  assert.equal(divider!.styles.alignSelf, "stretch");
  assert.equal(held.styles.borderColor, theme.colours.heldBorder);
  assert.equal(held.styles.borderWidth, `${theme.sizes.heldBorder}px`);
  assert.equal(elements.find((element) => element.text === HELD.heading)!.parent, column);
  assert.equal(elements.find((element) => element.text === HELD.offersHeading)!.parent, offers);
  const picture = elements.find((element) => element.styles.backgroundImage);
  assert.equal(picture!.parent, held);
  assert.match(String(picture!.styles.backgroundImage), /^https:\/\/example.com\/lantern.png\?visit=/);
  const words = elements.filter((element) => element.parent === held && element.text !== undefined);
  assert.deepEqual(
    words.map((element) => element.text),
    [HELD.title, HELD.line, ...HELD.notes!, HELD.stats],
  );
  assert.ok(words.every((element) => element.wrap));
  assert.equal(cards.length, 1);
  assert.equal(((cards[0]!.parent as Made).parent as Made).parent, offers);
  assert.deepEqual(buttons, []);
});

it("previews the held item with the latest callback and blocks previews during a layout change", (context) => {
  const { panel, elements } = stubUi(context);
  const theme = themeWith({});
  const previews: string[] = [];
  const shown = menu(panel, theme);
  const first = { ...withOffers(), held: { ...HELD, preview: () => previews.push("first") } };
  shown.show(true);
  shown.render(first);
  const held = elements.find((element) => element.styles.backgroundColor === theme.colours.heldBackground)!;
  held.click!();
  const next = { ...first, held: { ...HELD, preview: () => previews.push("next") } };
  shown.render(next);
  held.click!();
  shown.render({ ...next, layout: "changed" });
  held.click!();
  assert.deepEqual(previews, ["first", "next"]);
  context.mock.timers.tick(theme.fades.quick.ms);
  elements.filter((element) => element.styles.backgroundColor === theme.colours.heldBackground).at(-1)!.click!();
  assert.deepEqual(previews, ["first", "next", "next"]);
});

it("keeps the original direct row of offers when there is no held item", (context) => {
  const { panel, elements, cards } = stubUi(context);
  const theme = themeWith({});
  menu(panel, theme).render(withOffers());
  const row = (cards[0]!.parent as Made).parent as Made;
  assert.deepEqual(row.styles, { flexDirection: "row", justifyContent: "center", alignItems: "flex-start" });
  assert.equal(elements.filter((element) => element.parent === row).length, 1);
  assert.deepEqual(
    elements.filter((element) => element.parent === row.parent).map((element) => element.styles.flexDirection),
    ["row", "row"],
  );
  assert.ok(elements.every((element) => element.variant !== "eyebrow"));
  assert.ok(elements.every((element) => element.styles.backgroundColor !== theme.colours.divider));
});

it("counts wrapped held titles, lines, notes and stats against the offer word budget", () => {
  const theme = themeWith({ sizes: { offerWordRows: 4 } });
  assert.deepEqual(heldItemOverflow(HELD, theme), []);
  for (const field of ["title", "line", "stats"] as const)
    assert.equal(heldItemOverflow({ ...HELD, [field]: "A light for every traveller walking home after dark" }, theme).length, 1);
  assert.equal(heldItemOverflow({ ...HELD, notes: [...HELD.notes!, "Another row"] }, theme).length, 1);
  assert.match(heldItemOverflow({ ...HELD, line: "Unbreakable".repeat(8) }, theme)[0]!, /wide/);
});

it("replaces tall offers with compact actions without keeping an empty row or growing body", (context) => {
  const { panel, elements } = stubUi(context);
  const theme = themeWith({});
  const shown = menu(panel, theme);
  shown.show(true);
  shown.render(withOffers());
  const shell = elements.find((element) => element.classes.length)!;
  assert.equal((shell.parent as Made).styles.justifyContent, "flex-end");
  const stage = elements.find((element) => element.parent === shell)!;
  const original = elements.find((element) => element.parent === stage)!;
  shown.render({ ...content([action("danger", "Sell"), action("primary", "Repair")]), layout: "actions" });
  context.mock.timers.tick(theme.fades.quick.ms);
  assert.equal(original.destroyed, true);
  const body = elements.filter((element) => element.parent === stage).at(-1)!;
  assert.equal(stage.styles.flexGrow, undefined);
  assert.equal(body.styles.flexGrow, undefined);
  const rows = elements.filter((element) => element.parent === body);
  assert.equal(rows.length, 2);
  assert.equal(rows[0]!.styles.marginBottom, undefined);
  assert.equal(rows[1]!.styles.marginTop, `${theme.spacing.section}px`);
  assert.equal(shell.styles.width, undefined);
  assert.equal(shell.styles.height, undefined);
});

it("keeps a menu at its panel size when its caller owns a fixed frame", (context) => {
  const { panel, elements } = stubUi(context);
  menu(panel, themeWith({}), undefined, { fit: false }).render(content([]));
  const root = elements[0]!;
  assert.equal(root.parent, undefined);
  assert.equal(root.styles.width, "100%");
  assert.equal(root.styles.height, "100%");
  assert.equal(elements[1]!.styles.flexGrow, 1);
});

it("rebuilds when the offers or actions change in number under the same layout", (context) => {
  const { buttons, panel } = stubUi(context);
  const shown = menu(panel, themeWith({}));
  shown.render(content([action("primary", "Respawn")]));
  shown.render(content([action("secondary", "Back"), action("primary", "Respawn")]));
  assert.equal(buttons.length, 3);
  assert.doesNotThrow(() => shown.render(withOffers()));
});
