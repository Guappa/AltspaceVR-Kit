import { TEXT } from "../text.ts";
import type { Label } from "./button.ts";
import { element, pageFile, pixels, text } from "./elements.ts";
import { itemWordOverflow } from "./itemWords.ts";
import { textWidth, type TextLook } from "./textMetrics.ts";
import type { TextVariant, Theme } from "./theme.ts";

// one step a player can buy: its picture (a file beside the page), its name, what it does and its price
export interface OfferFace {
  image: string;
  title: string;
  // wraps onto as many rows as it takes, as do the notes under it (what it's good at, say)
  line: string;
  notes?: readonly string[];
  price: string;
  // the UI Kit's `tone:Text` badge over the picture
  badge: string | null;
}

// the UI Kit's card: a 21 px title that stays on one row, inside a body padded 10 px each side
const CARD_TITLE: TextLook = { size: 21, bold: false };
const CARD_PADDING = 10;
// a card's own words go in its slot under the stats, where they wrap; the title is the card's, cut short if too wide
const WORDS: TextVariant = "small";
const WORDS_LOOK: TextLook = { size: 14, bold: false };

// what the card can't show whole: a title too wide for its row, a word too wide to wrap, or more rows than its panel holds
export function offerOverflow(face: OfferFace, theme: Theme): string[] {
  const width = theme.sizes.offerWidth - 2 * CARD_PADDING;
  const problems: string[] = [];
  if (textWidth(face.title, CARD_TITLE) > width) problems.push(TEXT.ui.titleTooWide(face.title, width));
  problems.push(
    ...itemWordOverflow(
      face.title,
      [face.line, ...(face.notes ?? [])].map((words) => ({ words, look: WORDS_LOOK })),
      width,
      theme.sizes.offerWordRows,
    ),
  );
  return problems;
}

export interface Offer {
  face: OfferFace;
  action(): Label;
  press(): void;
  preview?(): void;
}

export interface OfferCard {
  // a later offer takes over the card's face and button, so its words, press and label stay current
  follow(offer: Offer): void;
  relabel(): void;
}

// The card's button reports a named action rather than a click, and does nothing while its label says it isn't open.
export function offerCard(panel: BS.UIPanel, parent: BS.UIElement, theme: Theme, first: Offer): OfferCard {
  const gap = pixels(theme.spacing.offerGap);
  const cell = element(panel, parent, [], { width: pixels(theme.sizes.offerWidth), marginLeft: gap, marginRight: gap });
  const made = new BS.UIKitCard(panel, cell);
  let shownFace: OfferFace | null = null;
  let shownWords: BS.UIKitText[] = [];
  const showFace = (face: OfferFace): void => {
    if (face.image !== shownFace?.image) made.image = pageFile(face.image);
    if (face.title !== shownFace?.title) made.title = face.title;
    // the price is one entry of the card's `;` list of stats, so a semicolon in it is escaped as the UI Kit asks
    if (face.price !== shownFace?.price) made.stats = face.price.replaceAll(";", "\\;");
    if ((face.badge ?? "") !== (shownFace?.badge ?? "")) made.badges = face.badge ?? "";
    const words = [face.line, ...(face.notes ?? [])];
    if (JSON.stringify(words) !== JSON.stringify(shownFace && [shownFace.line, ...(shownFace.notes ?? [])])) {
      for (const shown of shownWords) shown.Destroy();
      shownWords = words.map((line) => {
        const shown = text(panel, made, line, WORDS);
        shown.wrap = true;
        return shown;
      });
    }
    shownFace = face;
  };
  showFace(first.face);
  let offer = first;
  let open = false;
  let shownText: string | null = null;
  made.OnClick(() => offer.preview?.());
  made.OnChange((event) => {
    if (event.value === "card:action" && open) offer.press();
  });
  return {
    follow(next) {
      offer = next;
      showFace(next.face);
    },
    relabel() {
      const label = offer.action();
      open = label.open;
      if (label.text === shownText) return;
      shownText = label.text;
      made.actionText = label.text;
    },
  };
}
