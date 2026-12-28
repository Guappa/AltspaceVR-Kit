import { STILL_THERE_MINUTES } from "../src/kit/math/stopCounts.ts";
import type { CountedStops } from "../src/core/stops.ts";

const PERCENT = 100;

function editionReport({ stops, edition, steps, counts }: CountedStops): string[] {
  const visits = (step: string | undefined, minutes: number): number =>
    counts.find((count) => count.step === step && count.minutes === minutes)?.visits ?? 0;
  const lines = steps.map((step, index) => {
    const reached = visits(step, 0);
    const long = STILL_THERE_MINUTES.map((minutes) => `${visits(step, minutes)} on it after ${minutes} min`).join(", ");
    if (index === steps.length - 1) return `  ${step}: ${reached} reached it, the last step; ${long}`;
    // a count lost on the way can leave the next step ahead
    const stopped = Math.max(0, reached - visits(steps[index + 1], 0));
    const share = reached === 0 ? 0 : Math.round((stopped / reached) * PERCENT);
    return `  ${step}: ${reached} reached it, ${stopped} went no further (${share}%); ${long}`;
  });
  return [`${stops} ${edition}`, ...lines];
}

// One line a step: how many got there, how many of them went no further, and how many were on it for long.
export const stopReport = (editions: readonly CountedStops[]): string[] => editions.flatMap(editionReport);
