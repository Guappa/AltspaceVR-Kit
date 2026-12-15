import { type Button, button, type Label } from "./button.ts";
import { card, type CardLayout } from "./card.ts";
import { element, pixels, text } from "./elements.ts";
import { type HeldItem, heldItemPanel } from "./heldItem.ts";
import { type Offer, type OfferCard, offerCard } from "./offerCard.ts";
import { type Readout, readout } from "./readout.ts";
import type { ButtonVariant, Theme } from "./theme.ts";
import { title } from "./title.ts";
import { fader } from "./transitions.ts";

// a button under the offers, whose words and whether it works follow the purse and the clock
export interface MenuAction {
  variant: ButtonVariant;
  label(): Label;
  press(): void;
}

// what a menu sets out; it is rebuilt only when `layout` changes, so a new title or value alone relabels it in place
export interface CurrentPanel {
  image: string;
  name: string;
  line: string;
  tier: number;
  tiers: number;
  health: string | null;
}

export interface MenuContent {
  current?: CurrentPanel | null;
  layout: string;
  title: string;
  // the value beside the title, such as what the player can spend
  readout: string;
  offers: Offer[];
  held?: HeldItem;
  note: string | null;
  actions: MenuAction[];
}

export interface Menu {
  show(shown: boolean): void;
  render(content: MenuContent): void;
}

export interface MenuLayout {
  fit?: CardLayout["fit"] | false;
}

interface Drawn {
  title: Readout;
  readout: Readout;
  cards: OfferCard[];
  buttons: Button[];
  // the content's latest actions, so a press always acts on what the player sees now
  actions: MenuAction[];
}

// relabelling pairs drawn cards and buttons with the content's by index, so a change in their number needs a rebuild
const sameShape = (shown: Drawn, content: MenuContent): boolean =>
  shown.cards.length === content.offers.length && shown.buttons.length === content.actions.length;

const isDanger = (action: MenuAction): boolean => action.variant === "danger";

// A card of offers on a panel: a title with a read-out, a row of offer cards, then a note and the actions.
export function menu(panel: BS.UIPanel, theme: Theme, readoutIcon?: string, placement: MenuLayout = {}): Menu {
  const fit = placement.fit ?? "bottom";
  const shell = card(panel, theme, { role: "menu", shownAtStart: false, ...(fit ? { fit } : {}) });
  const section = pixels(theme.spacing.section);
  // the body sits on a stage of its own, so a new layout fades out and back in while the card around it stays
  const bodyStyles = { flexDirection: "column", ...(fit ? { flexShrink: 0 } : { flexGrow: 1 }) };
  const stage = element(panel, shell.root, [], bodyStyles);
  const staging = fader(stage, theme.fades.quick, true);
  let body: BS.UIVisualElement | null = null;
  let layout: string | null = null;
  let drawn: Drawn | null = null;
  let latest: MenuContent | null = null;
  // only a card whose hide has finished opens from nothing, so only then does the layout it opens on land unseen
  let hidden = true;
  let opening = false;
  // what a fading-out layout offers is already out of date, so its presses wait for the new one
  let changing = false;
  const settled =
    (press: () => void): (() => void) =>
    () => {
      if (!changing) press();
    };
  const guarded = (offer: Offer): Offer => ({
    ...offer,
    press: settled(offer.press),
    ...(offer.preview ? { preview: settled(offer.preview) } : {}),
  });

  const build = (content: MenuContent): Drawn => {
    body?.Destroy();
    body = element(panel, stage, [], bodyStyles);
    const top = element(panel, body, [], {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
    });
    const heading = title(panel, top, theme, content.title);
    const purseHolder = element(panel, top, [], { marginLeft: section, flexShrink: 0 });
    const purse = readout(panel, purseHolder, theme, {
      variant: theme.type.readout,
      ...(readoutIcon ? { icon: readoutIcon } : {}),
    });
    const row =
      content.offers.length || content.held
        ? offersRow(
            panel,
            body,
            theme,
            content.held
              ? {
                  ...content.held,
                  preview: settled(() => latest?.held?.preview?.()),
                }
              : undefined,
          )
        : null;
    if (row) top.SetStyles({ marginBottom: section });
    const cards = content.offers.map((offer) => offerCard(panel, row!, theme, guarded(offer)));
    const shown: Drawn = { title: heading, readout: purse, cards, buttons: [], actions: content.actions };
    if (!content.note && content.actions.length === 0) return shown;
    // a danger action beside others sits at the far end from them, so a reach for one never lands on the other
    const apart = content.actions.some(isDanger) && content.actions.some((action) => !isDanger(action));
    const bottom = element(panel, body, [], {
      flexDirection: "row",
      justifyContent: apart ? "space-between" : "flex-end",
      alignItems: "center",
      marginTop: section,
    });
    const group = (): BS.UIVisualElement => element(panel, bottom, [], { flexDirection: "row", alignItems: "center" });
    const left = group();
    if (content.note) text(panel, bottom, content.note, theme.type.note).wrap = true;
    const right = group();
    if (apart) right.SetStyles({ marginLeft: section });
    const filled = new Set<BS.UIVisualElement>();
    shown.buttons = content.actions.map((action, index) => {
      const side = apart && isDanger(action) ? left : right;
      const styles = filled.has(side) ? { marginLeft: pixels(theme.spacing.offerGap) } : {};
      filled.add(side);
      return button(panel, side, theme, { variant: action.variant, styles, press: settled(() => shown.actions[index]!.press()) });
    });
    return shown;
  };

  const relabel = (shown: Drawn, content: MenuContent): void => {
    shown.title.set(content.title);
    shown.readout.set(content.readout);
    shown.actions = content.actions;
    shown.cards.forEach((offered, index) => {
      offered.follow(guarded(content.offers[index]!));
      offered.relabel();
    });
    for (const [index, made] of shown.buttons.entries()) made.label(content.actions[index]!.label());
  };

  const redraw = (): void => {
    changing = false;
    drawn = build(latest!);
    relabel(drawn, latest!);
  };

  return {
    show(shown) {
      if (!shown) {
        shell.show(false, () => {
          hidden = true;
        });
        return;
      }
      opening = hidden;
      hidden = false;
      shell.show(true);
    },
    render(content) {
      latest = content;
      const unseen = hidden || opening;
      opening = false;
      if (drawn && content.layout === layout && sameShape(drawn, content)) {
        if (!changing) relabel(drawn, content);
        return;
      }
      layout = content.layout;
      if (!drawn || unseen) {
        redraw();
        return;
      }
      changing = true;
      staging.swap(redraw);
    },
  };
}

function offersRow(panel: BS.UIPanel, parent: BS.UIElement, theme: Theme, held?: HeldItem): BS.UIVisualElement {
  const row = element(panel, parent, [], { flexDirection: "row", justifyContent: "center", alignItems: "flex-start" });
  if (!held) return row;
  heldItemPanel(panel, row, theme, held);
  element(panel, row, [], {
    width: pixels(theme.sizes.divider),
    flexShrink: 0,
    alignSelf: "stretch",
    backgroundColor: theme.colours.divider,
  });
  const offers = element(panel, row, [], { flexDirection: "column" });
  text(panel, offers, held.offersHeading, "eyebrow", {
    marginLeft: pixels(theme.spacing.offerGap),
    marginBottom: pixels(theme.spacing.heldGap),
  }).wrap = true;
  return element(panel, offers, [], { flexDirection: "row", alignItems: "flex-start" });
}
