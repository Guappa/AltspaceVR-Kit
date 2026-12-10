import assert from "node:assert/strict";
import { it } from "node:test";
import { offerCard, type Offer, type OfferFace } from "../src/ui/offerCard.ts";
import { themeWith } from "../src/ui/theme.ts";
import { stubUi, type Made } from "./support/ui.ts";

const offer = (face: Partial<OfferFace>): Offer => ({
  face: { image: "lamp.png", title: "Lamp", line: "A brighter light", price: "40 tokens", badge: null, ...face },
  action: () => ({ text: "Buy", open: true }),
  press: () => {},
});

it("escapes a semicolon in the price, which the card would read as a second stat", (context) => {
  const { panel, cards } = stubUi(context);
  offerCard(panel, {} as BS.UIElement, themeWith({}), offer({ price: "40 tokens; 2 left" }));
  assert.equal((cards[0] as Made & { stats: string }).stats, "40 tokens\\; 2 left");
});

it("shows a followed offer's own face, not the first one's", (context) => {
  const { panel, cards, elements } = stubUi(context);
  const card = offerCard(panel, {} as BS.UIElement, themeWith({}), offer({}));
  card.follow(offer({ title: "Torch", price: "60 tokens", line: "Burns for an hour", badge: "gold:NEW" }));
  const made = cards[0] as Made & { title: string; stats: string; badges: string };
  assert.equal(made.title, "Torch");
  assert.equal(made.stats, "60 tokens");
  assert.equal(made.badges, "gold:NEW");
  const words = elements.filter((element) => element.parent === made && !element.destroyed).map((element) => element.text);
  assert.deepEqual(words, ["Burns for an hour"]);
});
