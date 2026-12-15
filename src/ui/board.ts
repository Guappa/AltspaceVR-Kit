import { type BoardFit, fitBoard, scaledLook } from "./boardFit.ts";
import {
  type BadgeValue,
  type BoardChoice,
  type BoardFace,
  type BoardPart,
  type BoardValues,
  boardCanvas,
  composed,
} from "./boardLayout.ts";
import { type Button, button } from "./button.ts";
import { card, type CardLayout } from "./card.ts";
import { element, pixels, text } from "./elements.ts";
import { KIT_BUTTONS, KIT_TEXT, type TextLook } from "./textMetrics.ts";
import type { Fade, Theme } from "./theme.ts";
import { type Fader, fader } from "./transitions.ts";

export interface BoardSetup {
  face: BoardFace;
  layout: readonly BoardPart[];
  shownAtStart?: boolean;
  fade?: Fade;
  fit?: CardLayout["fit"];
}

export interface Board {
  set(values: BoardValues): void;
  show(shown: boolean, done?: () => void): void;
}

// the panel a board draws on, with the face's size in pixels its canvas is measured from
export interface BoardPanel {
  panel: BS.UIPanel;
  pixels: readonly [number, number];
}

// one part as drawn: how it takes the board's values, and how its text follows the fitted size
interface DrawnPart {
  apply(values: BoardValues, fit: BoardFit): void;
  resize(scale: number): void;
}

const hiddenAtStart = { display: "none", opacity: 0 };

// The picked choice shows in full colour with light letters and a ring; the others sit back in a pale tint, lettered in ink.
function choiceLook(theme: Theme, option: BoardChoice, picked: boolean): BS.UIStyles {
  return picked
    ? {
        backgroundColor: option.colour,
        color: theme.colours.onPicked,
        borderWidth: pixels(theme.sizes.pickedRing),
        borderColor: theme.colours.ink,
      }
    : { backgroundColor: option.pale, color: theme.colours.ink, borderWidth: "0px" };
}

function sized(made: BS.UIElement, look: TextLook, theme: Theme): (scale: number) => void {
  return (scale) => made.SetStyles({ fontSize: scaledLook(look, scale, theme).size });
}

function drawBadge(
  panel: BS.UIPanel,
  row: BS.UIElement,
  theme: Theme,
): { show(value: BadgeValue | null): void; resize(scale: number): void } {
  const padding = pixels(theme.sizes.badgePadding);
  const pill = text(panel, row, "", "label", {
    color: theme.colours.onPicked,
    marginLeft: pixels(theme.spacing.badgeGap),
    paddingLeft: padding,
    paddingRight: padding,
    borderRadius: pixels(theme.sizes.badgeRadius),
    flexShrink: 0,
    ...hiddenAtStart,
  });
  const fading = fader(pill, theme.fades.slow, false);
  let shown: BadgeValue = { words: "", colour: "" };
  return {
    show(value) {
      if (value && (value.words !== shown.words || value.colour !== shown.colour)) {
        shown = value;
        pill.text = value.words;
        pill.SetStyles({ backgroundColor: value.colour });
      }
      fading.show(value !== null);
    },
    resize: sized(pill, KIT_TEXT.label, theme),
  };
}

function drawLine(panel: BS.UIPanel, canvas: BS.UIElement, theme: Theme, part: Extract<BoardPart, { kind: "line" }>): DrawnPart {
  const gap = { marginTop: pixels(part.gapAbove ?? 0), flexShrink: 0 };
  const row = part.badge ? element(panel, canvas, [], { flexDirection: "row", alignItems: "center", ...gap }) : null;
  const words = text(panel, row ?? canvas, "", part.variant, {
    color: theme.colours.ink,
    ...(row ? { flexShrink: 1 } : gap),
    ...(row ? {} : hiddenAtStart),
  });
  words.wrap = true;
  const holder: BS.UIElement = row ?? words;
  if (row) row.SetStyles(hiddenAtStart);
  const fading: Fader = fader(holder, theme.fades.quick, false);
  const badge = row ? drawBadge(panel, row, theme) : null;
  const resizeWords = sized(words, KIT_TEXT[part.variant], theme);
  let shownWords: string | null = null;
  return {
    apply(values, fit) {
      badge?.show(values.badges?.[part.key] ?? null);
      const next = fit.lines[part.key];
      if (next === undefined) {
        fading.show(false);
        return;
      }
      if (next !== shownWords) {
        const landsInPlace = !part.fadeChanges || shownWords === null;
        shownWords = next;
        if (landsInPlace) words.text = next;
        else
          fading.swap(() => {
            words.text = next;
          });
      }
      fading.show(true);
    },
    resize(scale) {
      resizeWords(scale);
      badge?.resize(scale);
    },
  };
}

function drawChoices(
  panel: BS.UIPanel,
  canvas: BS.UIElement,
  theme: Theme,
  part: Extract<BoardPart, { kind: "choices" }>,
): DrawnPart {
  const gap = pixels(theme.spacing.choiceGap);
  const row = element(panel, canvas, [], { flexDirection: "row", marginTop: pixels(theme.spacing.choiceRowGap), flexShrink: 0 });
  const buttons = part.options.map((option) => {
    const styles = { flexGrow: 1, marginLeft: gap, marginRight: gap, ...choiceLook(theme, option, false) };
    const made = button(panel, row, theme, { styles, press: () => part.choose(option.name) });
    made.label({ text: option.name, open: true });
    return made;
  });
  const fading = fader(row, theme.fades.quick, true);
  return {
    apply(values) {
      const choice = values.choices?.[part.key];
      fading.show(choice?.shown ?? false);
      if (!choice) return;
      for (const [index, option] of part.options.entries())
        buttons[index]!.restyle(choiceLook(theme, option, option.name === choice.picked));
    },
    resize(scale) {
      for (const made of buttons) made.textSize(scaledLook(KIT_BUTTONS.md, scale, theme).size);
    },
  };
}

function drawMeter(
  panel: BS.UIPanel,
  canvas: BS.UIElement,
  theme: Theme,
  part: Extract<BoardPart, { kind: "meter" }>,
): DrawnPart {
  const bar = new BS.UIKitProgressBar(panel, canvas);
  bar.size = "lg";
  bar.SetStyles({ marginTop: pixels(part.gapAbove ?? theme.spacing.meterGap), flexShrink: 0 });
  let shown: { value: number; tone: string } | null = null;
  return {
    apply(values) {
      const meter = values.meters?.[part.key];
      if (!meter) return;
      if (shown?.value !== meter.value) bar.value = meter.value;
      if (shown?.tone !== meter.tone) bar.tone = meter.tone;
      shown = meter;
    },
    resize() {},
  };
}

function drawButton(
  panel: BS.UIPanel,
  canvas: BS.UIElement,
  theme: Theme,
  part: Extract<BoardPart, { kind: "button" }>,
): DrawnPart {
  const made: Button = button(panel, canvas, theme, { size: part.size, press: part.press, shownAtStart: false });
  return {
    apply(values) {
      const label = values.buttons?.[part.key] ?? null;
      made.show(label !== null);
      if (label !== null) made.label({ text: label, open: true });
    },
    resize: (scale) => made.textSize(scaledLook(KIT_BUTTONS[part.size], scale, theme).size),
  };
}

function drawPart(panel: BS.UIPanel, canvas: BS.UIElement, theme: Theme, part: BoardPart): DrawnPart {
  switch (part.kind) {
    case "line":
      return drawLine(panel, canvas, theme, part);
    case "choices":
      return drawChoices(panel, canvas, theme, part);
    case "meter":
      return drawMeter(panel, canvas, theme, part);
    case "button":
      return drawButton(panel, canvas, theme, part);
    case "spacer":
      element(panel, canvas, [], { flexGrow: 1 });
      return { apply() {}, resize() {} };
  }
}

// what changes how much room a board's words take; values alike in these fit alike
const fitKey = (values: BoardValues): string =>
  JSON.stringify([
    Object.entries(values.lines).map(([key, words]) => [key, words === null ? null : composed(words)]),
    Object.values(values.badges ?? {}).map((badge) => badge?.words ?? null),
    Object.values(values.choices ?? {}).map((choice) => choice.shown),
    values.buttons ?? {},
  ]);

// Fixed faces clip at their frame; fitted surfaces follow the wrapped words within the same canvas budget.
export function board({ panel, pixels: facePixels }: BoardPanel, theme: Theme, setup: BoardSetup): Board {
  const canvas = boardCanvas(facePixels, setup.face, theme);
  const paper = setup.face === "paper";
  const drawnFrame = paper
    ? {
        backgroundColor: theme.colours.paper,
        borderColor: theme.colours.frame,
        borderWidth: pixels(theme.sizes.frame),
        borderRadius: pixels(theme.cards.notice.radius),
      }
    : {};
  const frame = paper ? theme.sizes.frame : 0;
  const shownAtStart = setup.shownAtStart ?? true;
  const styles = {
    ...drawnFrame,
    paddingTop: pixels(canvas.top - frame),
    paddingBottom: pixels(canvas.top - frame),
    paddingLeft: pixels(canvas.side - frame),
    paddingRight: pixels(canvas.side - frame),
    flexDirection: "column",
  };
  const fittedCard = setup.fit
    ? card(panel, theme, { role: "notice", shownAtStart, fit: setup.fit, fade: setup.fade, styles })
    : null;
  const root =
    fittedCard?.root ??
    element(panel, undefined, ["alt"], {
      ...styles,
      width: "100%",
      height: "100%",
      ...(shownAtStart ? {} : hiddenAtStart),
    });
  const area = element(panel, root, [], {
    flexDirection: "column",
    ...(setup.fit ? { flexShrink: 0 } : { flexGrow: 1, overflow: "hidden" }),
  });
  const parts = setup.layout.map((part) => drawPart(panel, area, theme, part));
  const fading = fittedCard ?? fader(root, setup.fade ?? theme.fades.quick, shownAtStart);
  let fitted: { key: string; fit: BoardFit } | null = null;
  let appliedScale = 1;
  return {
    set(values) {
      const key = fitKey(values);
      if (fitted?.key !== key) fitted = { key, fit: fitBoard(setup.layout, values, canvas, theme) };
      const { fit } = fitted;
      if (fit.scale !== appliedScale) {
        appliedScale = fit.scale;
        for (const part of parts) part.resize(fit.scale);
      }
      for (const part of parts) part.apply(values, fit);
    },
    show: fading.show,
  };
}
