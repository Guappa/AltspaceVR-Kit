import { type RandomBelow, fairRandomInt } from "../math/random.ts";
import { shuffleBag } from "../math/shuffleBag.ts";
import { TEXT } from "../text.ts";

export interface AudioCue {
  id: string;
  seconds: number;
  cooldownSeconds: number;
}

export interface CueScheduler {
  next(nowSeconds: number): AudioCue | null;
  readyAt(): number;
  finish(nowSeconds: number): void;
  reset(): void;
}

export function cueScheduler(
  cues: readonly AudioCue[],
  minimumGapSeconds: number,
  below: RandomBelow = fairRandomInt,
): CueScheduler {
  if (
    !Number.isFinite(minimumGapSeconds) ||
    minimumGapSeconds < 0 ||
    new Set(cues.map((cue) => cue.id)).size !== cues.length ||
    cues.some(
      (cue) =>
        !cue.id ||
        !Number.isFinite(cue.seconds) ||
        cue.seconds <= 0 ||
        !Number.isFinite(cue.cooldownSeconds) ||
        cue.cooldownSeconds < 0,
    )
  )
    throw new Error(TEXT.audioCues.badSetup);
  const bag = shuffleBag(cues, below);
  const availableAt = new Map<string, number>();
  let pending: AudioCue | undefined;
  let active: AudioCue | null = null;
  let endsAt = -Infinity;
  let nextAt = -Infinity;
  const finish = (now: number): void => {
    if (!active) return;
    availableAt.set(active.id, now + active.cooldownSeconds);
    nextAt = now + minimumGapSeconds;
    active = null;
  };
  return {
    readyAt() {
      if (active) return endsAt + minimumGapSeconds;
      return Math.max(nextAt, pending ? (availableAt.get(pending.id) ?? -Infinity) : -Infinity);
    },
    next(now) {
      if (active && now >= endsAt) finish(endsAt);
      if (active || now < nextAt) return null;
      pending ??= bag.next();
      if (!pending || now < (availableAt.get(pending.id) ?? -Infinity)) return null;
      active = pending;
      pending = undefined;
      endsAt = now + active.seconds;
      return { ...active };
    },
    finish,
    reset() {
      bag.reset();
      pending = undefined;
      active = null;
      availableAt.clear();
      nextAt = endsAt = -Infinity;
    },
  };
}
