// lengths are whole fine units and speeds fine units per substep, so every engine's sums agree to the bit
export interface CircleShape {
  radius: number;
  mass: number;
  // the caller's own label for the body, such as which size of piece it is
  kind: number;
}

export interface Circle extends CircleShape {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  // the radius it grows to a little each tick, so a piece made by a merge opens its gap instead of launching what it overlaps
  growTo: number;
  // ticks spent slower than the sleep speed; a body past the physics' count sleeps until something wakes it
  restTicks: number;
  // whether it has met a wall, the floor or another body since it was made
  touched: boolean;
}

// a box open at the top: walls at x = 0 and x = width, the floor at y = 0, gravity pulling toward the floor
export interface CircleWorld {
  width: number;
  bodies: Circle[];
  nextId: number;
}

export interface CirclePhysics {
  substeps: number;
  passes: number;
  gravity: number;
  // per mille of the closing speed a collision gives back
  restitution: number;
  wallRestitution: number;
  // per mille of the push between two surfaces that friction may take off their sliding speed
  friction: number;
  wallFriction: number;
  // a slower collision gives nothing back, so a body at rest settles instead of hopping on every substep
  bounceSpeed: number;
  // overlap left alone, so a body resting on another doesn't jitter
  slop: number;
  correction: number;
  // the most one pass moves a pair apart, so an overlap left by a merge opens over a few frames instead of launching
  mostCorrection: number;
  mostSpeed: number;
  // the most speed a push apart may add in a substep, so a body squeezed out of a pile moves out without flying off
  mostPushSpeed: number;
  // a heavy body on a light one moves as if at most this many times heavier, so a small body can't be crushed into a pile
  mostMassRatio: number;
  sleepSpeed: number;
  sleepAfterTicks: number;
  // how far an awake body must push into a sleeping one to wake it
  wakeDepth: number;
  // the gap at which two bodies count as touching for the merge hook
  touchGap: number;
  growPerTick: number;
}

export function emptyWorld(width: number): CircleWorld {
  return { width, bodies: [], nextId: 1 };
}

export function addCircle(world: CircleWorld, shape: CircleShape, atX: number, atY: number): Circle {
  const body: Circle = {
    ...shape,
    id: world.nextId,
    x: atX,
    y: atY,
    vx: 0,
    vy: 0,
    growTo: shape.radius,
    restTicks: 0,
    touched: false,
  };
  world.nextId += 1;
  world.bodies.push(body);
  return body;
}

export const isAsleep = (body: Circle, physics: CirclePhysics): boolean => body.restTicks >= physics.sleepAfterTicks;

export function kineticEnergy(world: CircleWorld): number {
  return world.bodies.reduce((sum, body) => sum + body.mass * (body.vx * body.vx + body.vy * body.vy), 0);
}
