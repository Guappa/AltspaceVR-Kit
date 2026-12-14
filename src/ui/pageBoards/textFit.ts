import { type BigNumberOptions, type BigNumberStyle, type BigNumberValue, formatBigNumber } from "../../math/bigNumbers.ts";
import { boardStyle, boardText } from "./dom.ts";

export interface PageTextStyle {
  family: string;
  size: number;
  minimum: number;
  width: number;
  weight?: number;
  lines?: number;
}

// at 0.8 of design size this is about 14 texels, the least a headset reads at a board's arm's length
export const PAGE_TEXT_FLOOR = 18;

export interface FittedText {
  text: string;
  size: number;
}

export type MeasurePageText = (text: string, font: string) => number;

// a board that counts measures a new string at each change, so the oldest widths go once this many are kept
const MEASURED_WIDTHS_KEPT = 2000;

export function canvasTextMeasure(): MeasurePageText {
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d")!;
  const widths = new Map<string, number>();
  document.fonts?.addEventListener("loadingdone", () => widths.clear());
  return (text, font) => {
    const key = `${font}:${text}`;
    const cached = widths.get(key);
    if (cached !== undefined) return cached;
    context.font = font;
    const width = context.measureText(text).width;
    if (widths.size >= MEASURED_WIDTHS_KEPT) widths.delete(widths.keys().next().value!);
    widths.set(key, width);
    return width;
  };
}

// a number of five digits or more read in a glance: 12.5k, 102k, 1.3M
export function compactNumber(value: number): string {
  const short = (amount: number, unit: string): string =>
    `${amount < 100 ? Number(amount.toFixed(1)) : Math.round(amount)}${unit}`;
  if (value >= 999_500) return short(value / 1_000_000, "M");
  return value >= 10_000 ? short(value / 1_000, "k") : String(value);
}

// only whole numbers shorten: digits joined to more by a point, comma, colon or slash are a decimal, time or date
export const compactNumbers = (text: string): string =>
  text.replace(/(?<![\d.,:/])\d{5,}(?!\d|[.,:/]\d)/g, (digits) => formatBigNumber(digits));

// a board keeps its full numbers while they fit near its size; past that, long numbers shorten before the type gets small
const FULL_NUMBERS_SHARE = 0.75;

function textFits(value: string, size: number, style: PageTextStyle, measure: MeasurePageText): boolean {
  const width = (words: string): number => measure(words, `${style.weight ?? 400} ${size}px ${style.family}`);
  let rows = 1;
  let line = "";
  for (const word of value.split(" ")) {
    if (width(word) > style.width) return false;
    const next = line ? `${line} ${word}` : word;
    if (width(next) > style.width) {
      rows++;
      line = word;
    } else line = next;
  }
  return rows <= (style.lines ?? 1);
}

function fittingSize(value: string, from: number, to: number, style: PageTextStyle, measure: MeasurePageText): number | null {
  for (let size = from; size >= to; size--) if (textFits(value, size, style, measure)) return size;
  return null;
}

interface TextSizes {
  lowest: number;
  largest: number;
  roomy: number;
}

function textSizes(style: PageTextStyle): TextSizes {
  const lowest = Math.max(style.minimum, PAGE_TEXT_FLOOR);
  const largest = Math.max(style.size, lowest);
  return { lowest, largest, roomy: Math.max(lowest, Math.ceil(largest * FULL_NUMBERS_SHARE)) };
}

export function fitPageText(text: string, style: PageTextStyle, measure: MeasurePageText): FittedText {
  const { lowest, largest, roomy } = textSizes(style);
  const fitBetween = (value: string, from: number, to: number): FittedText | null => {
    const size = fittingSize(value, from, to, style, measure);
    return size === null ? null : { text: value, size };
  };
  const compact = compactNumbers(text);
  const fitted =
    fitBetween(text, largest, roomy) ??
    (compact === text ? null : fitBetween(compact, largest, lowest)) ??
    fitBetween(text, roomy - 1, lowest);
  if (fitted) return fitted;
  const letters = Array.from(compact);
  while (letters.length && !textFits(`${letters.join("")}…`, lowest, style, measure)) letters.pop();
  return { text: `${letters.join("")}…`, size: lowest };
}

const BIG_NUMBER_STYLES_LONGEST_FIRST: readonly BigNumberStyle[] = ["long", "short", "scientific"];

export interface BigNumberFitOptions extends Omit<BigNumberOptions, "style"> {
  // the board row the number sits in, such as a sentence from say; the number alone when left out
  row?: (number: string) => string;
}

// a big number spelled out while its row fits near the board's size, then shorter names, then scientific notation, then the longest that fits small
export function fitBigNumber(
  value: BigNumberValue,
  style: PageTextStyle,
  measure: MeasurePageText,
  options: BigNumberFitOptions = {},
): string {
  const { row = (number: string): string => number, ...formatOptions } = options;
  const { lowest, largest, roomy } = textSizes(style);
  const rows = BIG_NUMBER_STYLES_LONGEST_FIRST.map((bigNumberStyle) =>
    row(formatBigNumber(value, { ...formatOptions, style: bigNumberStyle })),
  );
  const longestFitting = (from: number, to: number): string | undefined =>
    rows.find((text) => fittingSize(text, from, to, style, measure) !== null);
  return longestFitting(largest, roomy) ?? longestFitting(roomy - 1, lowest) ?? rows[rows.length - 1]!;
}

export function fittedPageText(
  element: HTMLElement,
  style: PageTextStyle | (() => PageTextStyle),
  measure: MeasurePageText,
): (text: string) => void {
  let shown: string | null = null;
  let shownStyle: PageTextStyle | null = null;
  const write = (text: string): void => {
    const currentStyle = typeof style === "function" ? style() : style;
    if (shown === text && shownStyle === currentStyle) return;
    shown = text;
    shownStyle = currentStyle;
    const fitted = fitPageText(text, currentStyle, measure);
    boardText(element, fitted.text);
    boardStyle(element, "font-size", `${fitted.size}px`);
  };
  document.fonts?.addEventListener("loadingdone", () => {
    if (shown === null) return;
    const text = shown;
    shown = null;
    write(text);
  });
  return write;
}
