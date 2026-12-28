import { STILL_THERE_MINUTES, type StopSteps, stopStepsProblem } from "../math/stopCounts.ts";
import { TEXT } from "../text.ts";
import { type ServerLinkOptions, serverLink } from "./serverLink.ts";

export interface StopCountsOptions extends ServerLinkOptions, StopSteps {
  // what the server's src/world/stops.ts calls them
  name: string;
}

export interface StopCounts {
  // the player got this far just now; a step is counted once a page load, so it may be called again
  reached(step: string): void;
  // a returning player carries on from here, which an earlier visit counted
  carryOnFrom(step: string): void;
  dispose(): void;
}

interface Count {
  step: string;
  // 0 for reaching the step, else how long the player has been on it
  minutes: number;
}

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
  const counted = new Set<string>();
  let furthest = -1;
  let waiting: Count[] = [];
  let isSending = false;
  let isDisposed = false;
  let timers: ReturnType<typeof setTimeout>[] = [];

  const send = async (count: Count): Promise<void> => {
    for (let tries = 1; tries <= MOST_TRIES && !isDisposed; tries += 1) {
      const answer = await link.read("/stops", { stops: name, edition, ...count }, (value) => value);
      if (answer.ok || !NOT_COUNTED.has(answer.reason)) return;
      await new Promise((resolve) => setTimeout(resolve, COUNT_AGAIN_MS));
    }
  };
  const sendAll = async (): Promise<void> => {
    if (isSending) return;
    isSending = true;
    for (let next = waiting.shift(); next && !isDisposed; next = waiting.shift()) await send(next);
    isSending = false;
  };
  const count = (step: string, minutes: number): void => {
    waiting.push({ step, minutes });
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

  return {
    reached(step) {
      const place = placeOf(step);
      if (place < 0 || counted.has(step) || isDisposed) return;
      counted.add(step);
      count(step, 0);
      if (place <= furthest) return;
      furthest = place;
      stopTimers();
      timers = STILL_THERE_MINUTES.map((minutes) => setTimeout(() => count(step, minutes), minutes * MINUTE_MS));
    },
    carryOnFrom(step) {
      const place = placeOf(step);
      for (const passed of steps.slice(0, place + 1)) counted.add(passed);
      if (place <= furthest) return;
      furthest = place;
      stopTimers();
    },
    dispose() {
      isDisposed = true;
      waiting = [];
      stopTimers();
    },
  };
}
