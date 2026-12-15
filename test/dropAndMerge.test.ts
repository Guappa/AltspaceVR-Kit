import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  type DropAndMergeState,
  drawContainer,
  dropAndMergeGame,
  dropAt,
  FINE_UNITS,
  physicsFor,
} from "../src/features/index.ts";
import type { Circle } from "../src/math/index.ts";
import { type DeterministicGame, replayRun } from "../src/net/index.ts";
import { GAME, playLive, RULES, scriptedDrops, stateAt } from "./support/arcade.ts";

const LONG_RUN = 6000;

// a state with the given pieces, already landed, and nothing else
function stateWith(pieces: { kind: number; x: number; y: number }[], rules = RULES): DropAndMergeState {
  const game = dropAndMergeGame(rules);
  const state = game.newGame("laid out");
  const bodies = pieces.flatMap((piece, index) => [
    index + 1,
    piece.x * FINE_UNITS,
    piece.y * FINE_UNITS,
    0,
    0,
    piece.kind,
    rules.sizes[piece.kind]!.radius * FINE_UNITS,
    0,
    1,
  ]);
  const saved = [...(game.save(state) as number[]).slice(0, 11), pieces.length + 1, ...bodies];
  return game.load(saved)!;
}

describe("a drop-and-merge run, played twice", () => {
  it("gives the same hash at every hundredth tick over thousands of ticks from the same seed and drops", () => {
    const drops = scriptedDrops(11, 200, 23);
    const first = playLive("same seed", drops, LONG_RUN);
    const second = playLive("same seed", drops, LONG_RUN);
    assert.ok(first.hashes.length >= 20, `the run lasted only ${first.state.tick} ticks`);
    assert.deepEqual(second.hashes, first.hashes);
    assert.ok(first.state.drops > 50 && first.state.merges > 10, "the run dropped and merged plenty");
  });

  it("plays another game from another seed", () => {
    const drops = scriptedDrops(11, 60, 23);
    assert.notDeepEqual(playLive("one seed", drops, 1500).hashes, playLive("another seed", drops, 1500).hashes);
  });

  it("goes on alike from a state saved, sent as JSON and loaded mid-run", () => {
    const drops = scriptedDrops(5, 120, 25);
    const live = stateAt("round trip", drops, 1200);
    const loaded = GAME.load(JSON.parse(JSON.stringify(GAME.save(live))))!;
    assert.equal(GAME.hash(loaded), GAME.hash(live));
    const later = drops.filter(([tick]) => tick >= 1200);
    for (const state of [live, loaded]) {
      for (let tick = 1200; tick < 2400 && !state.over; tick++) {
        for (const [at, x] of later) if (at === tick) GAME.applyInput(state, x);
        GAME.step(state);
      }
    }
    assert.equal(GAME.hash(loaded), GAME.hash(live));
  });

  it("turns down a save no page could have made", () => {
    const saved = GAME.save(stateAt("checked", scriptedDrops(5, 10, 25), 300)) as number[];
    assert.equal(GAME.load([...saved, 1]), null, "a body cut short");
    assert.equal(GAME.load(saved.map((value, index) => (index === 3 ? 99 : value))), null, "a next piece past the drop sizes");
    assert.equal(GAME.load(saved.map((value, index) => (index === 5 ? 0.5 : value))), null, "a fraction");
    assert.equal(GAME.load({ tick: 3 }), null);
  });

  it("holds a loaded body inside the container and under the physics' speeds, and turns down two bodies with one id", () => {
    const saved = GAME.save(
      stateWith([
        { kind: 1, x: 60, y: 14 },
        { kind: 2, x: 120, y: 19 },
      ]),
    ) as number[];
    const head = 12;
    // the first body's x, y and speeds, flung far past anything the physics makes
    const flung = saved.map((value, index) => ({ 1: -5e12, 2: 5e12, 3: 5e12, 4: -5e12 })[index - head] ?? value);
    const [body] = GAME.load(flung)!.world.bodies as [Circle];
    const speedBound = physicsFor(RULES).mostSpeed * 16;
    assert.ok(body.x >= 0 && body.x <= RULES.width * FINE_UNITS, `x ${body.x}`);
    assert.ok(body.y >= 0 && body.y <= RULES.height * FINE_UNITS * 4, `y ${body.y}`);
    assert.deepEqual([body.vx, body.vy], [speedBound, -speedBound]);
    const twins = saved.map((value, index) => (index === head + 9 ? saved[head]! : value));
    assert.equal(GAME.load(twins), null);
  });

  it("scores what a replay of its seed and drops scores, as the score server reads it", () => {
    // drops at the two sides fill the container to its line; drops spread at random keep merging it clear
    const sides = [...Array(600).keys()].map((index) => [5 + index * 20, index % 2 ? 40 : 200] as const);
    const spread = scriptedDrops(17, 400, 21);
    for (const [drops, ends] of [
      [sides, true],
      [spread, false],
    ] as const) {
      const live = playLive("replayed", drops, RULES.mostTicks);
      assert.equal(live.state.over, ends);
      const played = drops.filter(([tick]) => tick < live.state.tick);
      assert.equal(replayRun(GAME, "replayed", played), live.state.score);
      assert.ok(live.state.score > 0);
    }
  });

  it("replays a run to the game's own end or its tick cap, however long after the last input that comes", () => {
    // a game that scores every tick it plays and ends by itself at tick 5000
    const ticking: DeterministicGame<{ tick: number }, number> = {
      newGame: () => ({ tick: 0 }),
      step: (state) => {
        state.tick += 1;
      },
      accepts: () => true,
      applyInput: () => {},
      save: (state) => [state.tick],
      load: () => null,
      hash: (state) => state.tick,
      tick: (state) => state.tick,
      readInput: (wire) => (wire === 1 ? 1 : null),
      over: (state) => state.tick >= 5000,
      score: (state) => state.tick,
      mostTicks: 100_000,
    };
    assert.equal(replayRun(ticking, "seed", [[10, 1]]), 5000);
    assert.equal(replayRun({ ...ticking, mostTicks: 3000 }, "seed", [[10, 1]]), 3000);
  });

  it("scores nothing for a run whose inputs no page could send", () => {
    assert.equal(
      replayRun(GAME, "seed", [
        [40, 10],
        [20, 10],
      ]),
      0,
      "ticks running backward",
    );
    assert.equal(replayRun(GAME, "seed", [[40, 10.5]]), 0, "a drop between whole units");
    assert.equal(replayRun(GAME, "seed", [[RULES.mostTicks + 1, 10]]), 0, "a tick past the most a run plays");
  });
});

describe("the drop-and-merge rules", () => {
  it("merges two touching pieces of one size into the next size and scores that size", () => {
    const state = stateWith([
      { kind: 1, x: 100, y: 14 },
      { kind: 1, x: 128, y: 14 },
    ]);
    GAME.step(state);
    assert.deepEqual(
      state.world.bodies.map((body) => body.kind),
      [2],
    );
    assert.equal(state.score, RULES.sizes[2]!.score);
    assert.equal(state.merges, 1);
  });

  it("leaves touching pieces of different sizes be", () => {
    const state = stateWith([
      { kind: 0, x: 100, y: 10 },
      { kind: 1, x: 124, y: 14 },
    ]);
    for (let tick = 0; tick < 30; tick++) GAME.step(state);
    assert.equal(state.world.bodies.length, 2);
    assert.equal(state.score, 0);
  });

  it("takes two of the largest size away and scores the largest size", () => {
    const largest = RULES.sizes.length - 1;
    const radius = RULES.sizes[largest]!.radius;
    const state = stateWith([
      { kind: largest, x: radius, y: radius },
      { kind: largest, x: radius * 3, y: radius },
    ]);
    GAME.step(state);
    assert.equal(state.world.bodies.length, 0);
    assert.equal(state.score, RULES.sizes[largest]!.score);
  });

  it("ends the game once a landed piece has stayed above the line for the rules' time, and not a tick sooner", () => {
    const low = { ...RULES, lineHeight: 30 };
    const game = dropAndMergeGame(low);
    const state = stateWith([{ kind: 3, x: 120, y: 25 }], low);
    for (let tick = 1; tick < low.overAfterTicks; tick++) {
      game.step(state);
      assert.equal(state.over, false, `over after ${tick} ticks`);
    }
    game.step(state);
    assert.equal(state.over, true);
    const frozen = game.hash(state);
    game.applyInput(state, 100);
    game.step(state);
    assert.equal(game.hash(state), frozen, "a finished game takes no drop and moves no more");
  });

  it("counts no piece still falling from the top, however high it is", () => {
    const state = GAME.newGame("falling");
    GAME.applyInput(state, 120);
    for (let tick = 0; tick < RULES.overAfterTicks + 30; tick++) GAME.step(state);
    assert.equal(state.over, false);
    assert.equal(state.aboveTicks, 0);
  });

  it("takes no second drop before the rules' wait has passed", () => {
    const state = GAME.newGame("waits");
    assert.ok(GAME.accepts(state, 60));
    GAME.applyInput(state, 60);
    assert.ok(!GAME.accepts(state, 180), "it tells the page the drop would be refused");
    GAME.applyInput(state, 180);
    assert.equal(state.drops, 1);
    for (let tick = 0; tick < RULES.dropEveryTicks; tick++) GAME.step(state);
    GAME.applyInput(state, 180);
    assert.equal(state.drops, 2);
  });

  it("reads a drop only as a whole number of layout units within the width", () => {
    assert.equal(GAME.readInput(120), 120);
    for (const wire of [-1, RULES.width + 1, 3.5, "120", null]) assert.equal(GAME.readInput(wire), null);
  });
});

describe("the drop-and-merge screen", () => {
  it("draws each piece at its place with y turned to run down the canvas, and the waiting piece where it would drop", () => {
    const calls: string[] = [];
    const canvas = {
      fillStyle: "",
      strokeStyle: "",
      lineWidth: 1,
      globalAlpha: 1,
      fillRect: () => calls.push("background"),
      beginPath: () => {},
      arc: (centreX: number, centreY: number, radius: number) => calls.push(`${centreX},${centreY},${radius}`),
      fill: () => {},
      moveTo: () => {},
      lineTo: () => {},
      stroke: () => calls.push("line"),
    } as unknown as Parameters<typeof drawContainer>[0];
    const look = { fills: ["#a00", "#0a0", "#00a"], background: "#000", line: "#fff", waitingAlpha: 0.5 };
    const state = stateWith([{ kind: 1, x: 60, y: 14 }]);
    drawContainer(canvas, { width: 480, height: 640 }, RULES, look, state, 0);
    const radius = RULES.sizes[state.next]!.radius;
    assert.deepEqual(calls, [
      "background",
      "line",
      `120,612,28`,
      `${radius * 2},${640 - (RULES.height - radius) * 2},${radius * 2}`,
    ]);
    assert.equal(dropAt(RULES, 0.5), RULES.width / 2);
    assert.equal(dropAt(RULES, 2), RULES.width);
  });
});
