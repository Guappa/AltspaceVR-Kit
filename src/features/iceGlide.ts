import { errorCode } from "../sdk/errors.ts";
import { TEXT } from "../text.ts";

export interface GlideShape {
  // how long a glide lasts after the player stops steering
  seconds: number;
  stepSeconds: number;
  // the share of the player's speed pushed back each second at the glide's start; tune it against the app's own braking
  pushPerSecond: number;
}

export const ICE_GLIDE: GlideShape = { seconds: 1.5, stepSeconds: 0.1, pushPerSecond: 1 };

// the share of the starting push left after `elapsedSeconds`, easing out to nothing so the glide never stops with a jolt
export function glideShare(elapsedSeconds: number, seconds: number): number {
  if (elapsedSeconds < 0) return 1;
  const left = 1 - elapsedSeconds / seconds;
  return left > 0 ? left * left : 0;
}

// the velocity change one step adds `elapsedSeconds` into the glide, in metres a second, for a player who was moving at `speed`
function glidePush(speed: number, elapsedSeconds: number, shape: GlideShape): number {
  return speed * shape.pushPerSecond * shape.stepSeconds * glideShare(elapsedSeconds, shape.seconds);
}

// the velocity change each step adds along the glide, for a player who was moving at `speed`
export function glidePushes(speed: number, shape: GlideShape = ICE_GLIDE): number[] {
  const steps = Math.ceil(shape.seconds / shape.stepSeconds - 1e-9);
  return Array.from({ length: steps }, (_unused, step) => glidePush(speed, step * shape.stepSeconds, shape));
}

export interface IceGlide {
  // glides this page's player on along a level direction (x and z, any length) from the speed they moved at
  start(direction: { x: number; z: number }, speed: number): void;
  stop(): void;
}

// The SDK has no player friction, so ice is a decaying push on the local player along where they last moved.
export function iceGlide(scene: Pick<BS.Scene, "AddPlayerForce">, shape: GlideShape = ICE_GLIDE): IceGlide {
  let timer: ReturnType<typeof setInterval> | null = null;
  let refused = false;
  const stop = (): void => {
    if (timer !== null) clearInterval(timer);
    timer = null;
  };
  const push = (east: number, north: number): void => {
    scene.AddPlayerForce(new BS.Vector3(east, 0, north), BS.ForceMode.VelocityChange).catch((error: unknown) => {
      stop();
      if (!refused) console.warn(TEXT.iceGlide.refused(errorCode(error)));
      refused = true;
    });
  };
  return {
    start(direction, speed) {
      stop();
      const length = Math.hypot(direction.x, direction.z);
      if (refused || length === 0 || !(speed > 0)) return;
      const startedAt = Date.now();
      // timed by the clock rather than by steps, so a page that stalls resumes without pushing past the glide's end
      const next = (): void => {
        const elapsedSeconds = (Date.now() - startedAt) / 1000;
        if (elapsedSeconds >= shape.seconds - 1e-9) {
          stop();
          return;
        }
        const size = glidePush(speed, elapsedSeconds, shape);
        push((direction.x / length) * size, (direction.z / length) * size);
      };
      next();
      timer = setInterval(next, shape.stepSeconds * 1000);
    },
    stop,
  };
}
