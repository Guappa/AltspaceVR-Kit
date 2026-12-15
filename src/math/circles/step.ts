import { addCircle, type Circle, type CirclePhysics, type CircleShape, type CircleWorld, isAsleep } from "./body.ts";
import {
  bounceAndRub,
  bounceOffSurface,
  divide,
  keepInside,
  type Normal,
  type PairContact,
  pushApart,
  type SurfaceContact,
} from "./contacts.ts";

// what the merge hook decides for two touching bodies: leave them, remove both, or put one shape in their place
export type MergeOutcome = CircleShape | "remove" | null;
export type MergeHook = (first: Circle, second: Circle) => MergeOutcome;

// what a tick's substeps fill again each time, so a tick allocates them once
interface Scratch {
  moving: Circle[];
  startX: number[];
  startY: number[];
  aimedX: number[];
  aimedY: number[];
  sorted: Circle[];
  // candidate pairs flat, each first body followed by its second
  pairs: Circle[];
  pairContacts: PairContact[];
  surfaceContacts: SurfaceContact[];
  normal: Normal;
}

const newScratch = (): Scratch => ({
  moving: [],
  startX: [],
  startY: [],
  aimedX: [],
  aimedY: [],
  sorted: [],
  pairs: [],
  pairContacts: [],
  surfaceContacts: [],
  normal: { x: 0, y: 0, depth: 0 },
});

const leftEdge = (body: Circle): number => body.x - body.radius;
const byLeftEdge = (first: Circle, second: Circle): number => leftEdge(first) - leftEdge(second) || first.id - second.id;

// sweep and prune along x into the scratch's pairs, in an order every engine sorts alike: left edge, then id
function candidatePairs(bodies: readonly Circle[], margin: number, scratch: Scratch): void {
  const { sorted, pairs } = scratch;
  sorted.length = 0;
  for (const body of bodies) sorted.push(body);
  sorted.sort(byLeftEdge);
  pairs.length = 0;
  for (let index = 0; index < sorted.length; index++) {
    const first = sorted[index]!;
    const rightEdge = first.x + first.radius + margin;
    for (let other = index + 1; other < sorted.length && leftEdge(sorted[other]!) <= rightEdge; other++)
      pairs.push(first, sorted[other]!);
  }
}

function integrate(body: Circle, physics: CirclePhysics): void {
  body.vy -= physics.gravity;
  body.vx = Math.max(-physics.mostSpeed, Math.min(physics.mostSpeed, body.vx));
  body.vy = Math.max(-physics.mostSpeed, Math.min(physics.mostSpeed, body.vy));
  body.x += body.vx;
  body.y += body.vy;
}

const pushedSpeed = (physics: CirclePhysics, moved: number, aimed: number): number =>
  aimed + Math.max(-physics.mostPushSpeed, Math.min(physics.mostPushSpeed, moved - aimed));

// position-based: move, push apart, then take each speed from how far the body really moved, so a body held still rests
function substep(world: CircleWorld, physics: CirclePhysics, scratch: Scratch): void {
  const { moving, startX, startY, aimedX, aimedY, pairs, pairContacts, surfaceContacts, normal } = scratch;
  moving.length = 0;
  for (const body of world.bodies) if (!isAsleep(body, physics)) moving.push(body);
  for (let index = 0; index < moving.length; index++) {
    const body = moving[index]!;
    startX[index] = body.x;
    startY[index] = body.y;
    integrate(body, physics);
    aimedX[index] = body.vx;
    aimedY[index] = body.vy;
  }
  candidatePairs(world.bodies, physics.mostCorrection * physics.passes, scratch);
  pairContacts.length = 0;
  surfaceContacts.length = 0;
  for (let pass = 0; pass < physics.passes; pass++) {
    for (let index = 0; index < pairs.length; index += 2)
      pushApart(pairs[index]!, pairs[index + 1]!, physics, normal, pass === 0 ? pairContacts : null);
    for (const body of world.bodies) keepInside(body, world, physics, pass === 0 ? surfaceContacts : null);
  }
  for (let index = 0; index < moving.length; index++) {
    const body = moving[index]!;
    body.vx = pushedSpeed(physics, body.x - startX[index]!, aimedX[index]!);
    body.vy = pushedSpeed(physics, body.y - startY[index]!, aimedY[index]!);
  }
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

// the pair's mass-weighted mean of one value, as a merged body takes its place and speed
const weighted = (first: Circle, second: Circle, one: number, other: number): number =>
  divide(one * first.mass + other * second.mass, first.mass + second.mass);

function mergeTouching(world: CircleWorld, physics: CirclePhysics, merge: MergeHook, scratch: Scratch): void {
  const removed = new Set<number>();
  const made: { shape: CircleShape; x: number; y: number; vx: number; vy: number; radius: number }[] = [];
  candidatePairs(world.bodies, physics.touchGap, scratch);
  const { pairs } = scratch;
  for (let index = 0; index < pairs.length; index += 2) {
    const first = pairs[index]!;
    const second = pairs[index + 1]!;
    if (removed.has(first.id) || removed.has(second.id) || !touching(first, second, physics.touchGap)) continue;
    const outcome = merge(first, second);
    if (outcome === null) continue;
    removed.add(first.id);
    removed.add(second.id);
    if (outcome === "remove") continue;
    made.push({
      shape: outcome,
      x: weighted(first, second, first.x, second.x),
      y: weighted(first, second, first.y, second.y),
      vx: weighted(first, second, first.vx, second.vx),
      vy: weighted(first, second, first.vy, second.vy),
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
  const scratch = newScratch();
  grow(world, physics);
  for (let step = 0; step < physics.substeps; step++) substep(world, physics, scratch);
  countRest(world, physics);
  if (merge) mergeTouching(world, physics, merge, scratch);
}
