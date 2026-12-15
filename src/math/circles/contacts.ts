import { type Circle, type CirclePhysics, type CircleWorld, isAsleep } from "./body.ts";

// a contact normal is a whole-number vector of this length, so its maths stays in integers
const UNIT = 4096;
const PER_MILLE = 1000;

// integer division toward zero; every operand stays well under 2^53, so the quotient is exact on every engine
export const divide = (numerator: number, denominator: number): number => Math.trunc(numerator / denominator);

const clamp = (value: number, limit: number): number => Math.max(-limit, Math.min(limit, value));
const towardZero = (value: number, by: number): number => (value > 0 ? Math.max(0, value - by) : Math.min(0, value + by));

// two bodies found touching on a substep's first pass, with their closing speed before anything pushed them apart
export interface PairContact {
  first: Circle;
  second: Circle;
  normalX: number;
  normalY: number;
  closing: number;
}

// a body found against the floor or a wall, with its speed into that surface before it was pushed back out
export interface SurfaceContact {
  body: Circle;
  axis: "x" | "y";
  // +1 when the surface pushes toward larger x or y, -1 toward smaller
  outward: 1 | -1;
  speedInto: number;
}

// one pair's contact normal, reused for every pair a step looks at
export interface Normal {
  x: number;
  y: number;
  depth: number;
}

// writes the normal from the first body to the second into `normal`, or answers false when they don't overlap
function normalOf(first: Circle, second: Circle, normal: Normal): boolean {
  const reach = first.radius + second.radius;
  const east = second.x - first.x;
  const north = second.y - first.y;
  if (east >= reach || -east >= reach || north >= reach || -north >= reach) return false;
  const squared = east * east + north * north;
  if (squared >= reach * reach) return false;
  const distance = Math.floor(Math.sqrt(squared));
  // two bodies at the same spot part straight up and down, the same way on every page
  normal.x = distance === 0 ? 0 : divide(east * UNIT, distance);
  normal.y = distance === 0 ? UNIT : divide(north * UNIT, distance);
  normal.depth = reach - distance;
  return true;
}

// the share of a change the first body takes: a sleeping body holds still, else by the other's mass, the ratio capped
function firstShare(first: Circle, second: Circle, physics: CirclePhysics, amount: number): number {
  if (isAsleep(first, physics)) return 0;
  if (isAsleep(second, physics)) return amount;
  const firstMass = Math.min(first.mass, second.mass * physics.mostMassRatio);
  const secondMass = Math.min(second.mass, first.mass * physics.mostMassRatio);
  return divide(amount * secondMass, firstMass + secondMass);
}

const along = (first: Circle, second: Circle, directionX: number, directionY: number): number =>
  divide((second.vx - first.vx) * directionX + (second.vy - first.vy) * directionY, UNIT);

// Pushes two overlapping bodies apart; with `contacts`, the contact of a touching pair, carrying its closing speed, joins it.
export function pushApart(
  first: Circle,
  second: Circle,
  physics: CirclePhysics,
  normal: Normal,
  contacts: PairContact[] | null,
): void {
  if (!normalOf(first, second, normal)) return;
  first.touched = true;
  second.touched = true;
  const firstAsleep = isAsleep(first, physics);
  const secondAsleep = isAsleep(second, physics);
  if (firstAsleep && secondAsleep) return;
  if (firstAsleep && normal.depth > physics.wakeDepth) first.restTicks = 0;
  if (secondAsleep && normal.depth > physics.wakeDepth) second.restTicks = 0;
  const overlap = normal.depth - physics.slop;
  if (overlap > 0) {
    const push = Math.min(divide(overlap * physics.correction, PER_MILLE), physics.mostCorrection);
    const firstPush = firstShare(first, second, physics, push);
    const secondPush = push - firstPush;
    first.x -= divide(firstPush * normal.x, UNIT);
    first.y -= divide(firstPush * normal.y, UNIT);
    second.x += divide(secondPush * normal.x, UNIT);
    second.y += divide(secondPush * normal.y, UNIT);
  }
  contacts?.push({ first, second, normalX: normal.x, normalY: normal.y, closing: along(first, second, normal.x, normal.y) });
}

// Gives back a fast collision's restitution and takes friction off the sliding speed, once speeds come from motion.
export function bounceAndRub(contact: PairContact, physics: CirclePhysics): void {
  const { first, second, normalX, normalY, closing } = contact;
  if (closing >= 0) return;
  const target = -closing > physics.bounceSpeed ? divide(-closing * physics.restitution, PER_MILLE) : 0;
  const normalChange = Math.max(0, target - along(first, second, normalX, normalY));
  const tangentX = -normalY;
  const tangentY = normalX;
  const frictionChange = clamp(-along(first, second, tangentX, tangentY), divide(-closing * physics.friction, PER_MILLE));
  const firstNormal = firstShare(first, second, physics, normalChange);
  const firstFriction = firstShare(first, second, physics, frictionChange);
  const secondNormal = normalChange - firstNormal;
  const secondFriction = frictionChange - firstFriction;
  first.vx -= divide(firstNormal * normalX + firstFriction * tangentX, UNIT);
  first.vy -= divide(firstNormal * normalY + firstFriction * tangentY, UNIT);
  second.vx += divide(secondNormal * normalX + secondFriction * tangentX, UNIT);
  second.vy += divide(secondNormal * normalY + secondFriction * tangentY, UNIT);
}

// Puts a body back inside the walls and above the floor; with `contacts`, each surface met joins it with the body's speed into it.
export function keepInside(body: Circle, world: CircleWorld, physics: CirclePhysics, contacts: SurfaceContact[] | null): void {
  if (isAsleep(body, physics)) return;
  if (body.x - body.radius < 0 || body.x + body.radius > world.width) {
    const fromLeft = body.x - body.radius < 0;
    body.x = fromLeft ? body.radius : world.width - body.radius;
    body.touched = true;
    contacts?.push({ body, axis: "x", outward: fromLeft ? 1 : -1, speedInto: fromLeft ? -body.vx : body.vx });
  }
  if (body.y - body.radius < 0) {
    body.y = body.radius;
    body.touched = true;
    contacts?.push({ body, axis: "y", outward: 1, speedInto: -body.vy });
  }
}

export function bounceOffSurface(contact: SurfaceContact, physics: CirclePhysics): void {
  const { body, axis, outward, speedInto } = contact;
  if (speedInto <= 0) return;
  const bounce = speedInto > physics.bounceSpeed ? divide(speedInto * physics.wallRestitution, PER_MILLE) : 0;
  const friction = divide(speedInto * physics.wallFriction, PER_MILLE);
  if (axis === "y") {
    body.vy = outward * Math.max(outward * body.vy, bounce);
    body.vx = towardZero(body.vx, friction);
    return;
  }
  body.vx = outward * Math.max(outward * body.vx, bounce);
  body.vy = towardZero(body.vy, friction);
}
