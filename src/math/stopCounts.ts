import { MATH_TEXT } from "./messages.ts";

// a visit still on one step after each of these minutes is counted there once more
export const STILL_THERE_MINUTES = [2, 10, 30] as const;
const MOST_STEPS = 50;
const NAME = /^[A-Za-z0-9_-]{1,40}$/;

// What a world counts to see where players give up, written once for the server and the page.
export interface StopSteps {
  // change it with every rebalance, so the counts from before and after stay apart
  edition: string;
  // in the order nearly everyone passes them, the first one reached on arrival
  steps: readonly string[];
}

export function stopStepsProblem(name: string, { edition, steps }: StopSteps): string | null {
  const misnamed = [name, edition, ...steps].find((word) => !NAME.test(word));
  if (misnamed !== undefined) return MATH_TEXT.stops.badName(misnamed);
  if (steps.length === 0 || steps.length > MOST_STEPS) return MATH_TEXT.stops.badLength(name, MOST_STEPS);
  return new Set(steps).size < steps.length ? MATH_TEXT.stops.stepTwice(name) : null;
}
