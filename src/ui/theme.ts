import { TEXT } from "../text.ts";

export type TextVariant =
  | "caption"
  | "eyebrow"
  | "small"
  | "body"
  | "body-large"
  | "label"
  | "heading"
  | "tab"
  | "title"
  | "display"
  | "hero";

export type ButtonVariant = "primary" | "secondary" | "outline" | "ghost" | "danger" | "warning" | "link";
export type ButtonSize = "xs" | "sm" | "md" | "lg" | "xl" | "xxl";
export type Tone = "neutral" | "accent" | "success" | "warning" | "danger" | "gold";

// panels take no CSS transitions, so a fade is this many opacity steps over this long rather than a per-frame loop
export interface Fade {
  ms: number;
  steps: number;
}

export type CardRole = "menu" | "notice";

export interface Theme {
  // the UI Kit's classes a raised card wears
  surface: readonly string[];
  colours: {
    // letters drawn straight on a scene's painted face, which carries no surface of its own
    ink: string;
    // letters on a choice shown in its full colour
    onPicked: string;
    // a paper card's sheet and the frame round it, matched to the scene's painted boards it stands beside
    paper: string;
    frame: string;
    heldBorder: string;
    heldBackground: string;
    divider: string;
  };
  type: { title: TextVariant; readout: TextVariant; note: TextVariant; notice: TextVariant };
  cards: Record<CardRole, { padding: number; radius: number }>;
  spacing: {
    section: number;
    offerGap: number;
    heldPadding: number;
    heldGap: number;
    iconGap: number;
    choiceGap: number;
    choiceRowGap: number;
    meterGap: number;
    badgeGap: number;
    // the space kept between any two buttons, half of it on every side of each, so neighbours never touch
    buttonGap: number;
  };
  sizes: {
    offerWidth: number;
    heldBorder: number;
    heldRadius: number;
    heldImage: number;
    heldImageWidth: number;
    divider: number;
    // the rows a card's line and notes may wrap to together; a menu's panel is made tall enough to hold them
    offerWordRows: number;
    readoutIcon: number;
    pickedRing: number;
    frame: number;
    badgePadding: number;
    badgeRadius: number;
  };
  // a painted face's frame as a share of the face's height and width, which a board's words keep inside
  faceInset: { top: number; side: number };
  // a board shrinks its text by this step to fit, never below this many pixels
  fit: { step: number; readable: number };
  fades: { quick: Fade; slow: Fade };
}

export const DEFAULT_THEME: Theme = {
  surface: ["alt", "alt-surface", "alt-surface--raised"],
  colours: {
    ink: "rgb(58, 38, 20)",
    onPicked: "rgb(255, 255, 255)",
    paper: "rgb(236, 229, 210)",
    frame: "rgb(110, 65, 38)",
    heldBorder: "rgb(158, 126, 68)",
    heldBackground: "rgba(158, 126, 68, 0.12)",
    divider: "rgba(158, 126, 68, 0.3)",
  },
  type: { title: "heading", readout: "heading", note: "body", notice: "heading" },
  cards: { menu: { padding: 18, radius: 28 }, notice: { padding: 20, radius: 24 } },
  spacing: {
    section: 12,
    offerGap: 8,
    heldPadding: 8,
    heldGap: 4,
    iconGap: 8,
    choiceGap: 3,
    choiceRowGap: 10,
    meterGap: 4,
    badgeGap: 10,
    buttonGap: 10,
  },
  sizes: {
    offerWidth: 210,
    heldBorder: 2,
    heldRadius: 12,
    heldImage: 96,
    // a 256 by 160 shop picture at the panel's picture height
    heldImageWidth: 154,
    divider: 1,
    offerWordRows: 4,
    readoutIcon: 40,
    pickedRing: 3,
    frame: 24,
    badgePadding: 8,
    badgeRadius: 12,
  },
  faceInset: { top: 40 / 475, side: 45 / 400 },
  fit: { step: 0.1, readable: 14 },
  fades: { quick: { ms: 250, steps: 5 }, slow: { ms: 600, steps: 6 } },
};

export type ThemeOverrides = {
  [Group in keyof Theme]?: Theme[Group] extends readonly unknown[] ? Theme[Group] : Partial<Theme[Group]>;
};

// a board's text steps down from full size in hundredths, so a smaller step never moves it
const LEAST_FIT_STEP = 0.01;

// A world that asks for its own look changes only the tokens it names; everything else stays the shared look.
export function themeWith(overrides: ThemeOverrides, base: Theme = DEFAULT_THEME): Theme {
  const fit = { ...base.fit, ...overrides.fit };
  if (!(fit.step >= LEAST_FIT_STEP)) throw new Error(TEXT.ui.fitStepTooSmall(fit.step));
  return {
    surface: overrides.surface ?? base.surface,
    colours: { ...base.colours, ...overrides.colours },
    type: { ...base.type, ...overrides.type },
    cards: { ...base.cards, ...overrides.cards },
    spacing: { ...base.spacing, ...overrides.spacing },
    sizes: { ...base.sizes, ...overrides.sizes },
    faceInset: { ...base.faceInset, ...overrides.faceInset },
    fit,
    fades: { ...base.fades, ...overrides.fades },
  };
}
