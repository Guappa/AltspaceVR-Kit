import { addCircle, type Circle, type CirclePhysics, type CircleShape, type CircleWorld, isAsleep } from "./body.ts";
import {
  bounceAndRub,
  bounceOffSurface,
  divide,
  keepInside,
  type PairContact,
  pushApart,
  type SurfaceContact,
} from "./contacts.ts";

// what the merge hook decides for two touching bodies: leave them, remove both, or put one shape in their place
export type MergeOutcome = CircleShape | "remove" | null;
export type MergeHook = (first: Circle, second: Circle) => MergeOutcome;

const leftEdge = (body: Circle): number => body.x - body.radius;

// sweep and prune along x, in an order every engine sorts alike: left edge, then id
function candidatePairs(bodies: readonly Circle[], margin: number): [Circle, Circle][] {
  const sorted = [...bodies].sort((first, second) => leftEdge(first) - leftEdge(second) || first.id - second.id);
  const pairs: [Circle, Circle][] = [];
  for (let index = 0; index < sorted.length; index++) {
    const first = sorted[index]!;
    const rightEdge = first.x + first.radius + margin;
    for (let other = index + 1; other < sorted.length && leftEdge(sorted[other]!) <= rightEdge; other++)
      pairs.push([first, sorted[other]!]);
  }
  return pairs;
}

function integrate(body: Circle, physics: CirclePhysics): void {
  body.vy -= physics.gravity;
  body.vx = Math.max(-physics.mostSpeed, Math.min(physics.mostSpeed, body.vx));
  body.vy = Math.max(-physics.mostSpeed, Math.min(physics.mostSpeed, body.vy));
  body.x += body.vx;
  body.y += body.vy;
}

// position-based: move, push apart, then take each speed from how far the body really moved, so a body held still rests
function substep(world: CircleWorld, physics: CirclePhysics): void {
  const moving = world.bodies.filter((body) => !isAsleep(body, physics));
  const startX = moving.map((body) => body.x);
  const startY = moving.map((body) => body.y);
  for (const body of moving) integrate(body, physics);
  const aimedX = moving.map((body) => body.vx);
  const aimedY = moving.map((body) => body.vy);
  const pairs = candidatePairs(world.bodies, physics.mostCorrection * physics.passes);
  const pairContacts: PairContact[] = [];
  const surfaceContacts: SurfaceContact[] = [];
  for (let pass = 0; pass < physics.passes; pass++) {
    for (const [first, second] of pairs) {
      const contact = pushApart(first, second, physics);
      if (contact && pass === 0) pairContacts.push(contact);
    }
    for (const body of world.bodies) {
      const contacts = keepInside(body, world, physics);
      if (pass === 0) surfaceContacts.push(...contacts);
    }
  }
  const pushed = (moved: number, aimed: number): number =>
    aimed + Math.max(-physics.mostPushSpeed, Math.min(physics.mostPushSpeed, moved - aimed));
  moving.forEach((body, index) => {
    body.vx = pushed(body.x - startX[index]!, aimedX[index]!);
    body.vy = pushed(body.y - startY[index]!, aimedY[index]!);
  });
  for (const contact of pairContacts) bounceAndRub(contact, physics);
  for (const contact of surfaceContacts) bounceOffSurface(contact, physics);
}

function grow(world: CircleWorld, physics: CirclePhysics): void {
  for (const body of world.bodies) {
    if (body.radius >= body.growTo) continue;
    body.radius = Math.min(body.growTo, body.radius + physics.growPerTick);
    body.restTicks = 0;
  }
}

function countRest(world: CircleWorld, physics: CirclePhysics): void {
  for (const body of world.bodies) {
    if (isAsleep(body, physics)) continue;
    const slow = Math.abs(body.vx) + Math.abs(body.vy) <= physics.sleepSpeed;
    body.restTicks = slow ? body.restTicks + 1 : 0;
    if (!isAsleep(body, physics)) continue;
    body.vx = 0;
    body.vy = 0;
  }
}

const touching = (first: Circle, second: Circle, gap: number): boolean => {
  const reach = first.radius + second.radius + gap;
  const east = second.x - first.x;
  const north = second.y - first.y;
  return east * east + north * north <= reach * reach;
};

function mergeTouching(world: CircleWorld, physics: CirclePhysics, merge: MergeHook): void {
  const removed = new Set<number>();
  const made: { shape: CircleShape; x: number; y: number; vx: number; vy: number; radius: number }[] = [];
  for (const [first, second] of candidatePairs(world.bodies, physics.touchGap)) {
    if (removed.has(first.id) || removed.has(second.id) || !touching(first, second, physics.touchGap)) continue;
    const outcome = merge(first, second);
    if (outcome === null) continue;
    removed.add(first.id);
    removed.add(second.id);
    if (outcome === "remove") continue;
    const total = first.mass + second.mass;
    const weighted = (one: number, other: number): number => divide(one * first.mass + other * second.mass, total);
    made.push({
      shape: outcome,
      x: weighted(first.x, second.x),
      y: weighted(first.y, second.y),
      vx: weighted(first.vx, second.vx),
      vy: weighted(first.vy, second.vy),
      radius: Math.min(outcome.radius, Math.max(first.radius, second.radius)),
    });
  }
  if (removed.size === 0) return;
  world.bodies = world.bodies.filter((body) => !removed.has(body.id));
  // whatever rested on a removed body has to fall again
  for (const body of world.bodies) body.restTicks = 0;
  for (const piece of made) {
    const body = addCircle(world, piece.shape, piece.x, piece.y);
    body.vx = piece.vx;
    body.vy = piece.vy;
    body.radius = piece.radius;
    body.touched = true;
  }
}

// One fixed tick: growth, substeps of gravity, motion and contacts, then sleep, then the merge hook over touching pairs.
export function stepWorld(world: CircleWorld, physics: CirclePhysics, merge?: MergeHook): void {
  grow(world, physics);
  for (let step = 0; step < physics.substeps; step++) substep(world, physics);
  countRest(world, physics);
  if (merge) mergeTouching(world, physics, merge);
}
