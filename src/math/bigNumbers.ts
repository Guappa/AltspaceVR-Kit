import { MATH_TEXT } from "./messages.ts";

// thousand, million, billion and on through decillion, each a thousand times the one before
export const SHORT_SCALE_SUFFIXES: readonly string[] = ["k", "M", "B", "T", "Qa", "Qi", "Sx", "Sp", "Oc", "No", "Dc"];

export const LONG_SCALE_NAMES: readonly string[] = [
  "thousand",
  "million",
  "billion",
  "trillion",
  "quadrillion",
  "quintillion",
  "sextillion",
  "septillion",
  "octillion",
  "nonillion",
  "decillion",
];

// long reads 1.23 million, short 1.23M and scientific 1.23e6
export type BigNumberStyle = "long" | "short" | "scientific";

export interface BigNumberOptions {
  style?: BigNumberStyle;
  // the short names for a thousand, a million and on, in order; past the last the number reads in scientific notation
  suffixes?: readonly string[];
  // the long names in the same order, each written after a space
  names?: readonly string[];
  decimalSeparator?: string;
}

export type BigNumberValue = number | bigint | string;

const SIGNIFICANT_DIGITS = 3;
const WHOLE_NUMBER = /^-?\d+$/;

interface RoundedValue {
  negative: boolean;
  digits: string;
  exponent: number;
}

function roundedNumber(value: number): RoundedValue {
  const [mantissa = "", exponent = "0"] = Math.abs(value)
    .toExponential(SIGNIFICANT_DIGITS - 1)
    .split("e");
  return { negative: value < 0, digits: mantissa.replace(".", ""), exponent: Number(exponent) };
}

function roundedWhole(whole: bigint): RoundedValue {
  const magnitude = whole < 0n ? -whole : whole;
  const allDigits = magnitude.toString();
  const droppedDigits = Math.max(0, allDigits.length - SIGNIFICANT_DIGITS);
  const divisor = 10n ** BigInt(droppedDigits);
  let kept = (magnitude + divisor / 2n) / divisor;
  let exponent = allDigits.length - 1;
  if (kept.toString().length > allDigits.length - droppedDigits) {
    kept /= 10n;
    exponent++;
  }
  const keptDigits = kept.toString();
  return { negative: whole < 0n, digits: keptDigits + "0".repeat(SIGNIFICANT_DIGITS - keptDigits.length), exponent };
}

function roundedValue(value: BigNumberValue): RoundedValue | string {
  if (typeof value === "bigint") return roundedWhole(value);
  if (typeof value === "string") {
    if (!WHOLE_NUMBER.test(value)) throw new RangeError(MATH_TEXT.notWholeText(value));
    return roundedWhole(BigInt(value));
  }
  if (Number.isNaN(value)) throw new RangeError(MATH_TEXT.notANumber);
  if (!Number.isFinite(value)) return value < 0 ? "-∞" : "∞";
  return roundedNumber(value);
}

function scaleName(scale: number, options: BigNumberOptions): string | undefined {
  switch (options.style ?? "short") {
    case "scientific":
      return undefined;
    case "short":
      return (options.suffixes ?? SHORT_SCALE_SUFFIXES)[scale];
    case "long": {
      const name = (options.names ?? LONG_SCALE_NAMES)[scale];
      return name === undefined ? undefined : ` ${name}`;
    }
  }
}

function scaled(rounded: RoundedValue, options: BigNumberOptions): string {
  const point = options.decimalSeparator ?? ".";
  const { digits, exponent } = rounded;
  if (exponent < 3) return String(Number(`${digits[0]}.${digits.slice(1)}e${exponent}`)).replace(".", point);
  const suffix = scaleName(Math.floor(exponent / 3) - 1, options);
  if (suffix === undefined) return `${digits[0]}${point}${digits.slice(1)}e${exponent}`;
  const wholeDigits = (exponent % 3) + 1;
  const fraction = digits.slice(wholeDigits);
  return `${digits.slice(0, wholeDigits)}${fraction ? `${point}${fraction}` : ""}${suffix}`;
}

// An idle game's or a score's number at three significant figures: 999, 1.00k, 12.5M (or 12.5 million), 1.23Dc, then 1.23e36.
export function formatBigNumber(value: BigNumberValue, options: BigNumberOptions = {}): string {
  const rounded = roundedValue(value);
  if (typeof rounded === "string") return rounded;
  if (/^0+$/.test(rounded.digits)) return "0";
  return `${rounded.negative ? "-" : ""}${scaled(rounded, options)}`;
}
