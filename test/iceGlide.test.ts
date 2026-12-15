import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it, mock } from "node:test";
import { glidePushes, glideShare, ICE_GLIDE, iceGlide } from "../src/features/index.ts";

const VELOCITY_CHANGE = 2;

class Vector3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  constructor(x: number, y: number, z: number) {
    this.x = x;
    this.y = y;
    this.z = z;
  }
}

beforeEach(() => {
  Object.defineProperty(globalThis, "BS", {
    configurable: true,
    value: { Vector3, ForceMode: { VelocityChange: VELOCITY_CHANGE } },
  });
  mock.timers.enable({ apis: ["setInterval", "Date"] });
});
afterEach(() => {
  mock.timers.reset();
  Reflect.deleteProperty(globalThis, "BS");
});

// the page's clock and its interval move together, one glide step at a time, as on a page that keeps up
const run = (milliseconds: number): void => {
  for (let left = milliseconds; left > 0; left -= ICE_GLIDE.stepSeconds * 1000)
    mock.timers.tick(Math.min(left, ICE_GLIDE.stepSeconds * 1000));
};

const pusher = (refuse = false) => {
  const pushes: { force: Vector3; mode: number }[] = [];
  const scene = {
    AddPlayerForce(force: BS.Vector3, mode: number): Promise<void> {
      pushes.push({ force: force as unknown as Vector3, mode });
      return refuse ? Promise.reject({ code: "physics_locked" }) : Promise.resolve();
    },
  };
  return { pushes, glide: iceGlide(scene) };
};

describe("the ice glide's curve", () => {
  it("starts whole, eases out and is gone at the glide's end", () => {
    assert.equal(glideShare(0, 1.5), 1);
    assert.equal(glideShare(0.75, 1.5), 0.25);
    assert.equal(glideShare(1.5, 1.5), 0);
    assert.equal(glideShare(3, 1.5), 0);
  });

  it("pushes once a step for the glide's length, each push smaller than the last", () => {
    const pushes = glidePushes(4);
    assert.equal(pushes.length, 15);
    assert.ok(Math.abs(pushes[0]! - 4 * ICE_GLIDE.pushPerSecond * ICE_GLIDE.stepSeconds) < 1e-9);
    assert.ok(pushes.every((push, step) => step === 0 || push < pushes[step - 1]!));
    assert.ok(pushes.at(-1)! > 0);
  });
});

describe("an ice glide", () => {
  it("pushes the local player along the level direction, scaled to a unit, as velocity changes", () => {
    const { pushes, glide } = pusher();
    glide.start({ x: 3, z: 4 }, 2);
    run(5000);
    assert.equal(pushes.length, 15);
    const first = pushes[0]!;
    assert.equal(first.mode, VELOCITY_CHANGE);
    assert.equal(first.force.y, 0);
    assert.ok(Math.abs(first.force.x / first.force.z - 0.75) < 1e-9);
    assert.ok(Math.abs(Math.hypot(first.force.x, first.force.z) - glidePushes(2)[0]!) < 1e-9);
  });

  it("stops when told, and a new start replaces the glide under way", () => {
    const { pushes, glide } = pusher();
    glide.start({ x: 1, z: 0 }, 2);
    run(250);
    glide.stop();
    run(5000);
    assert.equal(pushes.length, 3);
    glide.start({ x: 0, z: 1 }, 2);
    run(100);
    glide.start({ x: 0, z: -1 }, 2);
    run(5000);
    assert.equal(pushes.length, 3 + 2 + 15);
  });

  it("ends by the clock, so a page stalled past the glide's length pushes no more", () => {
    const { pushes, glide } = pusher();
    glide.start({ x: 1, z: 0 }, 2);
    run(100);
    const before = pushes.length;
    mock.timers.setTime(Date.now() + 1600);
    mock.timers.tick(5000);
    assert.equal(pushes.length, before);
  });

  it("does nothing without a direction or speed", () => {
    const { pushes, glide } = pusher();
    glide.start({ x: 0, z: 0 }, 2);
    glide.start({ x: 1, z: 0 }, 0);
    run(5000);
    assert.deepEqual(pushes, []);
  });

  it("warns once and glides no more when the world's settings refuse script physics", async () => {
    const { pushes, glide } = pusher(true);
    const warnings: string[] = [];
    const warn = mock.method(console, "warn", (line: string) => warnings.push(line));
    glide.start({ x: 1, z: 0 }, 2);
    await Promise.resolve();
    run(5000);
    glide.start({ x: 1, z: 0 }, 2);
    run(5000);
    warn.mock.restore();
    assert.equal(pushes.length, 1);
    assert.equal(warnings.length, 1);
    assert.match(warnings[0]!, /Scripts may change physics/);
  });
});
