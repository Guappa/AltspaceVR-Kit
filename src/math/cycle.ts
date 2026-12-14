import { hashText } from "./hash.ts";
import { MATH_TEXT } from "./messages.ts";

// Where a wall-clock cycle stands, 0..1, as far as device clocks agree (a loop held in step runs on Sync Loop); with no period it stands at its offset.
export function cyclePhase(milliseconds: number, epoch: number, period: number, offset = 0): number {
  const phase = ((period > 0 ? (milliseconds - epoch) / period : 0) + offset) % 1;
  return (phase + 1) % 1;
}

// A blend round a loop of stops, eased in and out at each one so the drift never shows a corner.
export function cycleBlend(stops: readonly (readonly number[])[], phase: number): number[] {
  if (stops.length === 0) return [];
  const position = (((phase % 1) + 1) % 1) * stops.length;
  const index = Math.floor(position) % stops.length;
  const blend = (1 - Math.cos((position - Math.floor(position)) * Math.PI)) / 2;
  const first = stops[index]!;
  const second = stops[(index + 1) % stops.length]!;
  return first.map((channel, component) => channel + (second[component]! - channel) * blend);
}

// The same seed for everyone on one UTC day, from the device's UTC date (a page has no shared clock); `salt` gives each daily draw (a puzzle, a route) its own.
export function dailySeed(milliseconds: number, salt = ""): number {
  const day = new Date(milliseconds);
  // NaN, an infinity or a time past what a Date holds has no calendar day
  if (!Number.isFinite(day.getTime())) throw new RangeError(MATH_TEXT.noDay(milliseconds));
  return hashText(`${day.toISOString().slice(0, 10)}${salt}`);
}
