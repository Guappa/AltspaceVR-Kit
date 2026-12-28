import { STILL_THERE_MINUTES } from "../src/kit/math/stopCounts.ts";
import type { StopCount, StopDefinitions } from "../src/core/stops.ts";

const PERCENT = 100;

function editionsIn(counts: readonly StopCount[]): Map<string, StopCount[]> {
  const editions = new Map<string, StopCount[]>();
  for (const count of counts) {
    const edition = `${count.stops} ${count.edition}`;
    editions.set(edition, [...(editions.get(edition) ?? []), count]);
  }
  return editions;
}

function stepsOf(counts: readonly StopCount[], definitions: StopDefinitions): string[] {
  const kept = [...new Set(counts.map(({ step }) => step))];
  const listed = definitions[counts[0]!.stops]?.steps ?? [];
  // an edition from before the steps changed may hold some the world no longer lists
  return [...listed.filter((step) => kept.includes(step)), ...kept.filter((step) => !listed.includes(step))];
}

// One line a step: how many got there, how many of them went no further, and how many were on it for long.
export function stopReport(counts: readonly StopCount[], definitions: StopDefinitions): string[] {
  return [...editionsIn(counts)].flatMap(([edition, held]) => {
    const steps = stepsOf(held, definitions);
    const visits = (step: string | undefined, minutes: number): number =>
      held.find((count) => count.step === step && count.minutes === minutes)?.visits ?? 0;
    const lines = steps.map((step, index) => {
      const reached = visits(step, 0);
      const long = STILL_THERE_MINUTES.map((minutes) => `${visits(step, minutes)} on it after ${minutes} min`).join(", ");
      if (index === steps.length - 1) return `  ${step}: ${reached} reached it, the last step counted; ${long}`;
      const stopped = Math.max(0, reached - visits(steps[index + 1], 0));
      const share = reached === 0 ? 0 : Math.round((stopped / reached) * PERCENT);
      return `  ${step}: ${reached} reached it, ${stopped} went no further (${share}%); ${long}`;
    });
    return [edition, ...lines];
  });
}
