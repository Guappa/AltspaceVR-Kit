import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { physicsFor } from "../src/features/dropAndMerge/game.ts";
import {
  addCircle,
  type Circle,
  type CirclePhysics,
  type CircleWorld,
  emptyWorld,
  isAsleep,
  kineticEnergy,
  type MergeHook,
  seededRandom,
  stepWorld,
} from "../src/math/index.ts";

const FINE = 1024;
const PHYSICS: CirclePhysics = physicsFor({
  width: 400,
  height: 600,
  sizes: [{ radius: 12, score: 1 }],
  dropSizes: 1,
  lineHeight: 500,
  overAfterTicks: 60,
  dropEveryTicks: 10,
  ticksPerSecond: 60,
  gravity: 1500,
  mostTicks: 10_000,
});

const shape = (radius: number, kind = 0) => ({ radius: radius * FINE, mass: radius * radius, kind });

// mixed sizes dropped from spaced-out spots, so nothing overlaps at the start
function scatteredPile(seed: number, count: number): CircleWorld {
  const world = emptyWorld(400 * FINE);
  const random = seededRandom(seed);
  for (let index = 0; index < count; index++) {
    const radius = 10 + Math.floor(random() * 30);
    const column = index % 5;
    const row = Math.floor(index / 5);
    addCircle(world, shape(radius, index), (40 + column * 80) * FINE, (100 + row * 85) * FINE);
  }
  return world;
}

function settle(world: CircleWorld, ticks: number, merge?: MergeHook): void {
  for (let tick = 0; tick < ticks; tick++) stepWorld(world, PHYSICS, merge);
}

function worstOverlap(world: CircleWorld): number {
  let worst = 0;
  const { bodies } = world;
  for (let first = 0; first < bodies.length; first++)
    for (let second = first + 1; second < bodies.length; second++) {
      const [one, other] = [bodies[first]!, bodies[second]!];
      const gap = Math.hypot(one.x - other.x, one.y - other.y) - one.radius - other.radius;
      worst = Math.max(worst, -gap);
    }
  return worst;
}

// kinetic and potential energy in the same units: mass, fine units and substeps
const energyOf = (world: CircleWorld): number =>
  kineticEnergy(world) / 2 + world.bodies.reduce((sum, body) => sum + body.mass * PHYSICS.gravity * body.y, 0);

describe("circles in a container", () => {
  it("lets a dropped body fall, rest on the floor and fall asleep", () => {
    const world = emptyWorld(400 * FINE);
    const body = addCircle(world, shape(20), 200 * FINE, 300 * FINE);
    settle(world, 240);
    assert.ok(Math.abs(body.y - body.radius) <= PHYSICS.slop, `rests at ${body.y - body.radius} above the floor`);
    assert.ok(isAsleep(body, PHYSICS));
    assert.deepEqual([body.vx, body.vy], [0, 0]);
  });

  it("settles a pile with no overlap past the slop, inside the walls and every body asleep", () => {
    for (const seed of [1, 2, 3]) {
      const world = scatteredPile(seed, 30);
      settle(world, 900);
      assert.ok(worstOverlap(world) <= PHYSICS.slop * 3, `seed ${seed} overlaps by ${worstOverlap(world) / FINE} units`);
      for (const body of world.bodies) {
        assert.ok(body.x - body.radius >= 0 && body.x + body.radius <= world.width, `body ${body.id} left the walls`);
        assert.ok(body.y - body.radius >= 0, `body ${body.id} sank through the floor`);
        assert.ok(isAsleep(body, PHYSICS), `body ${body.id} still moves`);
      }
      assert.equal(kineticEnergy(world), 0);
    }
  });

  it("never gains energy: what the pile ends with is less than it started with, and no tick jumps past it", () => {
    const world = scatteredPile(4, 30);
    const start = energyOf(world);
    let most = start;
    for (let tick = 0; tick < 900; tick++) {
      stepWorld(world, PHYSICS);
      most = Math.max(most, energyOf(world));
    }
    assert.ok(most <= start * 1.01, `energy rose to ${most / start} of the start`);
    assert.ok(energyOf(world) < start);
  });

  it("wakes a sleeping pile when the merge hook takes the bodies out from under it", () => {
    // the two below fill the container's width, so the top one rests on them
    const world = emptyWorld(80 * FINE);
    addCircle(world, shape(20, 1), 20 * FINE, 20 * FINE);
    addCircle(world, shape(20, 3), 60 * FINE, 20 * FINE);
    const top = addCircle(world, shape(20, 2), 40 * FINE, 60 * FINE);
    settle(world, 300);
    assert.ok(isAsleep(top, PHYSICS) && top.y > 40 * FINE, "the top body sleeps on the two below");
    const supports = (first: Circle, second: Circle): boolean => first.kind + second.kind === 4;
    stepWorld(world, PHYSICS, (first, second) => (supports(first, second) ? "remove" : null));
    assert.deepEqual(
      world.bodies.map((body) => body.id),
      [top.id],
    );
    assert.ok(!isAsleep(top, PHYSICS));
    settle(world, 120);
    assert.ok(Math.abs(top.y - top.radius) <= PHYSICS.slop, "it falls to the floor once woken");
  });

  it("puts the hook's shape where the pair was, growing into its gap rather than appearing full size", () => {
    const world = emptyWorld(400 * FINE);
    const left = addCircle(world, shape(15, 0), 185 * FINE, 15 * FINE);
    const right = addCircle(world, shape(15, 0), 215 * FINE, 15 * FINE);
    const merged: Circle[] = [];
    stepWorld(world, PHYSICS, (first, second) => (first.kind === second.kind ? shape(25, 1) : null));
    merged.push(...world.bodies);
    assert.equal(merged.length, 1);
    const [made] = merged as [Circle];
    assert.ok(made.id > Math.max(left.id, right.id), "a merged body takes a new id after every other");
    assert.equal(made.kind, 1);
    assert.ok(made.radius < made.growTo, "it starts at the size of the pieces it replaced");
    assert.ok(Math.abs(made.x - 200 * FINE) <= FINE, "it sits between the pair");
    settle(world, 60);
    assert.equal(made.radius, made.growTo);
  });

  it("hands the hook touching pairs in one order, whatever order the bodies were listed in", () => {
    const pairsSeen = (reverse: boolean): string[] => {
      const world = emptyWorld(400 * FINE);
      for (let index = 0; index < 6; index++) addCircle(world, shape(15, index % 2), (100 + index * 29) * FINE, 15 * FINE);
      if (reverse) world.bodies.reverse();
      const seen: string[] = [];
      stepWorld(world, PHYSICS, (first, second) => {
        seen.push(`${first.id}-${second.id}`);
        return null;
      });
      return seen;
    };
    assert.ok(pairsSeen(false).length > 0);
    assert.deepEqual(pairsSeen(true), pairsSeen(false));
  });
});
