// A laser's spot shakes with the hand, so an aim point is smoothed hard while it creeps and lightly while it sweeps (the 1€ filter).
export interface AimSmoothing {
  // cutoff in hertz at rest: lower holds a resting aim stiller
  steadyCutoff: number;
  // how much the cutoff rises per unit a second of speed: higher lags less on a fast sweep
  followSpeed: number;
  // cutoff in hertz for the speed estimate itself
  speedCutoff: number;
}

export interface AimPoint {
  x: number;
  y: number;
}

export interface AimFilter {
  next(point: AimPoint, atMs: number): AimPoint;
  reset(): void;
}

// tuned in page pixels, as the filter's authors tuned theirs for a mouse; a world aiming in metres raises followSpeed
export const AIM_SMOOTHING: AimSmoothing = { steadyCutoff: 1, followSpeed: 0.007, speedCutoff: 1 };

const blendFor = (cutoff: number, seconds: number): number => 1 / (1 + 1 / (2 * Math.PI * cutoff * seconds));

export function aimFilter(smoothing: AimSmoothing = AIM_SMOOTHING): AimFilter {
  let last: { point: AimPoint; speed: AimPoint; atMs: number } | null = null;
  return {
    next(point, atMs) {
      // a clock that steps back (a reset or another clock) would hold the aim at its old time, so it starts afresh there
      if (!last || atMs < last.atMs) {
        last = { point, speed: { x: 0, y: 0 }, atMs };
        return point;
      }
      const seconds = (atMs - last.atMs) / 1000;
      if (seconds === 0) return last.point;
      const speedBlend = blendFor(smoothing.speedCutoff, seconds);
      const speed = {
        x: last.speed.x + speedBlend * ((point.x - last.point.x) / seconds - last.speed.x),
        y: last.speed.y + speedBlend * ((point.y - last.point.y) / seconds - last.speed.y),
      };
      const pointBlend = blendFor(smoothing.steadyCutoff + smoothing.followSpeed * Math.hypot(speed.x, speed.y), seconds);
      const smoothed = {
        x: last.point.x + pointBlend * (point.x - last.point.x),
        y: last.point.y + pointBlend * (point.y - last.point.y),
      };
      last = { point: smoothed, speed, atMs };
      return smoothed;
    },
    reset() {
      last = null;
    },
  };
}
