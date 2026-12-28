import { STILL_THERE_MINUTES, type StopSteps, stopStepsProblem } from "../math/stopCounts.ts";
import { TEXT } from "../text.ts";
import { type ServerLinkOptions, serverLink } from "./serverLink.ts";

export interface StopCountsOptions extends ServerLinkOptions, StopSteps {
  // what the server's src/world/stops.ts calls them
  name: string;
}

// how far a player is, to keep with their progress
export interface StopPlace {
  edition: string;
  step: string;
}

export interface StopCounts {
  // the player got this far just now; it and the steps before it are counted once a page load, so it may be called again
  reached(step: string): void;
  // a returning player carries on from the furthest() of an earlier visit, already counted there
  carryOnFrom(place: StopPlace): void;
  furthest(): StopPlace | null;
  dispose(): void;
}

// minutes is 0 for reaching the step, else how long the player has been on it
type Count = [step: string, minutes: number];

const MINUTE_MS = 60_000;
export const COUNT_AGAIN_MS = 15_000;
const MOST_TRIES = 6;
// refused before anything was counted, so another try can't count twice; after any other failure the count is let go
const NOT_COUNTED: ReadonlySet<string> = new Set([
  "no-token",
  "token-expired",
  "nonce-unknown",
  "keys-unreachable",
  "rate-limited",
  "player-rate-limited",
]);

// Counts how far players get, on the world's own server: totals for each step, and nothing about who or where.
export function wireStopCounts(scene: Pick<BS.Scene, "GetRoleToken">, options: StopCountsOptions): StopCounts {
  const { name, edition, steps } = options;
  const problem = stopStepsProblem(name, options);
  if (problem) throw new Error(problem);
  const link = serverLink(scene, options);
  let furthest = -1;
  let waiting: Count[] = [];
  let isSending = false;
  let isDisposed = false;
  let timers: ReturnType<typeof setTimeout>[] = [];

  const send = async (counts: readonly Count[]): Promise<void> => {
    for (let tries = 1; tries <= MOST_TRIES && !isDisposed; tries += 1) {
      const answer = await link.read("/stops", { stops: name, edition, counts }, (value) => value);
      if (answer.ok || !NOT_COUNTED.has(answer.reason)) return;
      await new Promise((resolve) => setTimeout(resolve, COUNT_AGAIN_MS));
    }
  };
  const sendAll = async (): Promise<void> => {
    if (isSending) return;
    isSending = true;
    while (waiting.length > 0) await send(waiting.splice(0));
    isSending = false;
  };
  const count = (...counts: Count[]): void => {
    waiting.push(...counts);
    void sendAll();
  };
  const stopTimers = (): void => {
    for (const timer of timers) clearTimeout(timer);
    timers = [];
  };
  const placeOf = (step: string): number => {
    const place = steps.indexOf(step);
    if (place < 0) console.warn(TEXT.stopCounts.unknownStep(name, step));
    return place;
  };
  const moveTo = (place: number): void => {
    furthest = place;
    stopTimers();
  };
  const reached = (step: string): void => {
    if (isDisposed) return;
    const place = placeOf(step);
    if (place <= furthest) return;
    const uncounted = steps.slice(furthest + 1, place + 1);
    moveTo(place);
    count(...uncounted.map((passed): Count => [passed, 0]));
    timers = STILL_THERE_MINUTES.map((minutes) => setTimeout(() => count([step, minutes]), minutes * MINUTE_MS));
  };

  return {
    reached,
    carryOnFrom(from) {
      // an edition starts from zero, so what they reached under another one is counted in this one now
      if (from.edition !== edition) {
        if (steps.includes(from.step)) reached(from.step);
        return;
      }
      const place = placeOf(from.step);
      if (place > furthest) moveTo(place);
    },
    furthest: () => (furthest < 0 ? null : { edition, step: steps[furthest]! }),
    dispose() {
      isDisposed = true;
      waiting = [];
      stopTimers();
    },
  };
}
