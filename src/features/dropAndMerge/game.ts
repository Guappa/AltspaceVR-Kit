import { addCircle, type CirclePhysics, type CircleShape, type CircleWorld, emptyWorld } from "../../math/circles/body.ts";
import { type MergeOutcome, stepWorld } from "../../math/circles/step.ts";
import { hashInts, hashText, nextRandomState } from "../../math/hash.ts";
import type { DeterministicGame } from "../../net/session/game.ts";

// fine units in one of the world's layout units, which leaves sub-unit precision while every square stays under 2^53
export const FINE_UNITS = 1024;
const SUBSTEPS = 4;
const SAVE_VERSION = 1;
const HEAD_FIELDS = 12;
const BODY_FIELDS = 9;

export interface PieceSize {
  // in the world's layout units, whole numbers
  radius: number;
  // what merging two of the size below into this one scores; for the largest, what two of them vanishing score
  score: number;
}

export interface DropAndMergeRules {
  // the container's inside in layout units, whole numbers; pieces drop from its top
  width: number;
  height: number;
  // smallest first; two touching pieces of one size merge into the next
  sizes: readonly PieceSize[];
  // the next piece is drawn from this many of the smallest sizes
  dropSizes: number;
  // a piece that has landed and stays above this height for overAfterTicks ends the game
  lineHeight: number;
  overAfterTicks: number;
  dropEveryTicks: number;
  ticksPerSecond: number;
  // layout units per second per second
  gravity: number;
}

export interface DropAndMergeState {
  tick: number;
  random: number;
  next: number;
  following: number;
  score: number;
  merges: number;
  drops: number;
  aboveTicks: number;
  readyAt: number;
  over: boolean;
  world: CircleWorld;
}

// an input is where along the container's width to drop the next piece, in layout units
export type DropInput = number;

export function physicsFor(rules: DropAndMergeRules): CirclePhysics {
  const substepsPerSecond = rules.ticksPerSecond * SUBSTEPS;
  const gravity = Math.max(1, Math.round((rules.gravity * FINE_UNITS) / (substepsPerSecond * substepsPerSecond)));
  const smallest = Math.min(...rules.sizes.map((size) => size.radius)) * FINE_UNITS;
  return {
    substeps: SUBSTEPS,
    passes: 4,
    gravity,
    restitution: 150,
    wallRestitution: 100,
    friction: 300,
    wallFriction: 200,
    bounceSpeed: gravity * 4,
    slop: FINE_UNITS / 8,
    correction: 800,
    mostCorrection: FINE_UNITS * 2,
    // half the smallest radius a substep, so nothing passes through anything
    mostSpeed: Math.floor(smallest / 2),
    mostPushSpeed: FINE_UNITS / 4,
    mostMassRatio: 4,
    sleepSpeed: gravity * 2,
    sleepAfterTicks: 30,
    wakeDepth: FINE_UNITS / 2,
    touchGap: FINE_UNITS / 4,
    growPerTick: FINE_UNITS,
  };
}

const shapeOf = (rules: DropAndMergeRules, kind: number): CircleShape => {
  const radius = rules.sizes[kind]!.radius;
  return { kind, radius: radius * FINE_UNITS, mass: radius * radius };
};

function draw(state: DropAndMergeState, rules: DropAndMergeRules): number {
  state.random = nextRandomState(state.random);
  return state.random % rules.dropSizes;
}

function newGame(rules: DropAndMergeRules, seed: string): DropAndMergeState {
  const state: DropAndMergeState = {
    tick: 0,
    random: hashText(seed) || 1,
    next: 0,
    following: 0,
    score: 0,
    merges: 0,
    drops: 0,
    aboveTicks: 0,
    readyAt: 0,
    over: false,
    world: emptyWorld(rules.width * FINE_UNITS),
  };
  state.next = draw(state, rules);
  state.following = draw(state, rules);
  return state;
}

function drop(rules: DropAndMergeRules, state: DropAndMergeState, across: DropInput): void {
  if (state.over || state.tick < state.readyAt) return;
  const radius = rules.sizes[state.next]!.radius;
  const dropX = Math.max(radius, Math.min(rules.width - radius, across));
  addCircle(state.world, shapeOf(rules, state.next), dropX * FINE_UNITS, (rules.height - radius) * FINE_UNITS);
  state.next = state.following;
  state.following = draw(state, rules);
  state.drops += 1;
  state.readyAt = state.tick + rules.dropEveryTicks;
}

function step(rules: DropAndMergeRules, physics: CirclePhysics, state: DropAndMergeState): void {
  if (state.over) return;
  const largest = rules.sizes.length - 1;
  stepWorld(state.world, physics, (first, second): MergeOutcome => {
    if (first.kind !== second.kind) return null;
    state.merges += 1;
    if (first.kind === largest) {
      state.score += rules.sizes[largest]!.score;
      return "remove";
    }
    state.score += rules.sizes[first.kind + 1]!.score;
    return shapeOf(rules, first.kind + 1);
  });
  const line = rules.lineHeight * FINE_UNITS;
  const above = state.world.bodies.some((body) => body.touched && body.y + body.radius > line);
  state.aboveTicks = above ? state.aboveTicks + 1 : 0;
  state.over = state.aboveTicks >= rules.overAfterTicks;
  state.tick += 1;
}

function save(state: DropAndMergeState): number[] {
  const head = [
    SAVE_VERSION,
    state.tick,
    state.random,
    state.next,
    state.following,
    state.score,
    state.merges,
    state.drops,
    state.aboveTicks,
    state.readyAt,
    state.over ? 1 : 0,
    state.world.nextId,
  ];
  const bodies = state.world.bodies.flatMap((body) => [
    body.id,
    body.x,
    body.y,
    body.vx,
    body.vy,
    body.kind,
    body.radius,
    body.restTicks,
    body.touched ? 1 : 0,
  ]);
  return [...head, ...bodies];
}

const isWhole = (value: unknown): value is number => Number.isSafeInteger(value);

function load(rules: DropAndMergeRules, saved: unknown): DropAndMergeState | null {
  if (!Array.isArray(saved) || !saved.every(isWhole)) return null;
  const numbers = saved as number[];
  if (numbers.length < HEAD_FIELDS || (numbers.length - HEAD_FIELDS) % BODY_FIELDS !== 0) return null;
  const [version, tick, random, next, following, score, merges, drops, aboveTicks, readyAt, over, nextId] = numbers;
  const dropKind = (kind: number): boolean => kind >= 0 && kind < rules.dropSizes;
  if (version !== SAVE_VERSION || !dropKind(next!) || !dropKind(following!) || (over !== 0 && over !== 1)) return null;
  const world = emptyWorld(rules.width * FINE_UNITS);
  world.nextId = nextId!;
  for (let start = HEAD_FIELDS; start < numbers.length; start += BODY_FIELDS) {
    const [id, bodyX, bodyY, vx, vy, kind, radius, restTicks, touched] = numbers.slice(start, start + BODY_FIELDS) as number[];
    if (kind! < 0 || kind! >= rules.sizes.length || id! >= nextId! || (touched !== 0 && touched !== 1)) return null;
    const shape = shapeOf(rules, kind!);
    if (radius! <= 0 || radius! > shape.radius) return null;
    world.bodies.push({
      ...shape,
      radius: radius!,
      growTo: shape.radius,
      id: id!,
      x: bodyX!,
      y: bodyY!,
      vx: vx!,
      vy: vy!,
      restTicks: restTicks!,
      touched: touched === 1,
    });
  }
  return {
    tick: tick!,
    random: random!,
    next: next!,
    following: following!,
    score: score!,
    merges: merges!,
    drops: drops!,
    aboveTicks: aboveTicks!,
    readyAt: readyAt!,
    over: over === 1,
    world,
  };
}

// The pure game, for every page's session and for a score server's replay alike.
export function dropAndMergeGame(rules: DropAndMergeRules): DeterministicGame<DropAndMergeState, DropInput> {
  const physics = physicsFor(rules);
  return {
    newGame: (seed) => newGame(rules, seed),
    step: (state) => step(rules, physics, state),
    applyInput: (state, input) => drop(rules, state, input),
    save,
    load: (saved) => load(rules, saved),
    hash: (state) => hashInts(save(state)),
    tick: (state) => state.tick,
    readInput: (wire) =>
      Number.isInteger(wire) && (wire as number) >= 0 && (wire as number) <= rules.width ? (wire as number) : null,
    over: (state) => state.over,
    score: (state) => state.score,
  };
}
