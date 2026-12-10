import type { Label } from "../button.ts";
import type { OfferFace } from "../offerCard.ts";
import { boardClass, boardElement, boardHidden, boardPicture, boardText } from "./dom.ts";
import { fittedPageText, type MeasurePageText, type PageTextStyle } from "./textFit.ts";

export interface PageOfferStyle {
  title: PageTextStyle;
  price: PageTextStyle;
  button: PageTextStyle;
  disabled: PageTextStyle;
}

const BADGE_TONES = new Set(["neutral", "accent", "success", "warning", "danger", "gold", "overlay"]);

// a face's badges are the UI Kit's `tone:Text;tone:Text` list, where an entry with no tone is an overlay; a page card shows the first
function firstBadge(list: string): { tone: string; words: string } {
  const [entry = ""] = list.split(/(?<!\\);/);
  const colon = entry.indexOf(":");
  const tone = entry.slice(0, colon);
  const toned = colon > 0 && BADGE_TONES.has(tone);
  return { tone: toned ? tone : "overlay", words: (toned ? entry.slice(colon + 1) : entry).replaceAll("\\;", ";") };
}

export function pageOfferCard(
  action: string,
  measure: MeasurePageText,
  style: PageOfferStyle,
  icon?: HTMLElement,
): { root: HTMLElement; set(face: OfferFace, label: Label): void } {
  const root = boardElement(
    "card",
    [
      '<div class="pic">',
      "</div>",
      '<span class="badge">',
      "</span>",
      '<div class="body">',
      '<div class="name">',
      "</div>",
      '<div class="line">',
      "</div>",
      '<div class="price">',
      '<span class="cost">',
      "</span>",
      "</div>",
      '<div class="act">',
      "</div>",
      "</div>",
    ].join(""),
  );
  const element = (selector: string): HTMLElement => root.querySelector<HTMLElement>(selector)!;
  if (icon) element(".price").prepend(icon);
  const button = element(".act");
  button.dataset.act = action;
  const title = fittedPageText(element(".name"), style.title, measure);
  const price = fittedPageText(element(".cost"), style.price, measure);
  const labelText = pageButton(button, measure, style.button, style.disabled);
  return {
    root,
    set(face, label) {
      boardPicture(element(".pic"), face.image);
      title(face.title);
      price(face.price);
      boardText(element(".line"), [face.line, ...(face.notes ?? [])].join("\n"));
      const { tone, words } = firstBadge(face.badge ?? "");
      const badge = element(".badge");
      boardHidden(badge, !face.badge);
      boardClass(badge, "gold", tone === "gold");
      boardClass(badge, "up", tone !== "gold");
      boardText(badge, words);
      labelText(label);
    },
  };
}

export function pageButton(
  element: HTMLElement,
  measure: MeasurePageText,
  style: PageTextStyle,
  disabled = style,
): (label: Label) => void {
  let shown = "";
  let currentStyle = style;
  const fit = fittedPageText(element, () => currentStyle, measure);
  return (label) => {
    const key = JSON.stringify(label);
    if (key === shown) return;
    shown = key;
    boardClass(element, "off", !label.open);
    currentStyle = label.open ? style : disabled;
    fit(label.text);
  };
}
