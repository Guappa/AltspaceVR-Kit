// A value that eases to its target over a duration and turns round from wherever it got to when the target changes.
export interface Fade {
  value: number;
  from: number;
  elapsed: number;
  duration: number;
}

export interface FadePace {
  // the longest step one call may take, so a page that wakes from a pause resumes gently instead of jumping
  tick: number;
  // the most the value may move in one full tick, which caps how fast any fade can look
  maxStep: number;
}

export function heldFade(value: number, duration: number): Fade {
  return { value, from: value, elapsed: duration, duration };
}

export function retargetFade(fade: Fade, duration: number): void {
  fade.from = fade.value;
  fade.elapsed = 0;
  fade.duration = duration;
}

export function stepFade(fade: Fade, target: number, elapsed: number, pace: FadePace): number {
  const step = Math.max(0, Math.min(pace.tick, elapsed));
  fade.elapsed += step;
  const progress = fade.duration > 0 ? Math.min(1, fade.elapsed / fade.duration) : 1;
  const desired = progress === 1 ? target : fade.from + (target - fade.from) * progress;
  const limit = step > 0 ? (pace.maxStep * step) / pace.tick : 0;
  fade.value = Math.abs(desired - fade.value) <= limit ? desired : fade.value + Math.sign(desired - fade.value) * limit;
  return fade.value;
}
