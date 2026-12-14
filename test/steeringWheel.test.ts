import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it, mock } from "node:test";
import {
  type ControlIntents,
  NEUTRAL_INTENTS,
  WHEEL_SHAPE,
  wheelAngle,
  wheelShapeProblems,
  wheelSteer,
  wireSteeringWheels,
  withWheel,
} from "../src/features/index.ts";
import { axisAngle, multiply, type Quat, twistDegrees, vec } from "../src/math/geometry.ts";
import { TEXT } from "../src/text.ts";

const FORWARD = vec(0, 0, 1);
const RADIANS_PER_DEGREE = Math.PI / 180;
const turnedBy = (degrees: number, axis = FORWARD): Quat => axisAngle(axis, degrees * RADIANS_PER_DEGREE);
const near = (actual: number, expected: number): void =>
  assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} vs ${expected}`);

describe("the twist of a rotation about an axis", () => {
  it("reads every angle up to a half turn either way without wrapping", () => {
    for (const degrees of [-179, -135, -90, -1, 0, 1, 45, 135, 179]) near(twistDegrees(turnedBy(degrees), FORWARD), degrees);
  });

  it("reads the same angle from a quaternion's negative, which is the same rotation", () => {
    const rotation = turnedBy(120);
    near(twistDegrees({ x: -rotation.x, y: -rotation.y, z: -rotation.z, w: -rotation.w }, FORWARD), 120);
  });

  it("leaves out a tilt off the axis", () => {
    const tilted = multiply(turnedBy(10, vec(1, 0, 0)), turnedBy(60));
    assert.ok(Math.abs(twistDegrees(tilted, FORWARD) - 60) < 1);
  });
});

describe("a wheel's angle against its column", () => {
  it("is the wheel's own turn whichever way the mount faces", () => {
    const facing = multiply(turnedBy(70, vec(0, 1, 0)), turnedBy(-15, vec(1, 0, 0)));
    near(wheelAngle(facing, multiply(facing, turnedBy(90)), FORWARD), 90);
    near(wheelAngle(facing, facing, FORWARD), 0);
  });

  it("flips sign with the axis, for a wheel modelled facing the other way", () => {
    near(wheelAngle(turnedBy(0), turnedBy(40), vec(0, 0, -1)), -40);
  });
});

describe("a wheel angle as steering", () => {
  it("steers straight inside the dead zone", () => {
    assert.equal(wheelSteer(0, WHEEL_SHAPE), 0);
    assert.equal(wheelSteer(4.9, WHEEL_SHAPE), 0);
    assert.equal(wheelSteer(-5, WHEEL_SHAPE), 0);
    assert.ok(!Object.is(wheelSteer(-5, WHEEL_SHAPE), -0));
  });

  it("steers right for a clockwise turn and left for the other", () => {
    assert.ok(wheelSteer(60, WHEEL_SHAPE) > 0);
    assert.ok(wheelSteer(-60, WHEEL_SHAPE) < 0);
    assert.equal(wheelSteer(60, WHEEL_SHAPE), -wheelSteer(-60, WHEEL_SHAPE));
  });

  it("reaches full at the range and holds there past it", () => {
    assert.equal(wheelSteer(135, WHEEL_SHAPE), 1);
    assert.equal(wheelSteer(170, WHEEL_SHAPE), 1);
    assert.equal(wheelSteer(-150, WHEEL_SHAPE), -1);
  });

  it("moves in steps, so a tremor on the rim changes nothing", () => {
    const halfway = 5 + 130 / 2;
    assert.equal(wheelSteer(halfway, WHEEL_SHAPE), 0.5);
    assert.equal(wheelSteer(halfway + 1, WHEEL_SHAPE), 0.5);
    assert.equal(wheelSteer(18, { ...WHEEL_SHAPE, stepsPerUnit: 4 }), 0);
  });

  it("refuses a shape it can't map, naming each problem", () => {
    assert.deepEqual(wheelShapeProblems(WHEEL_SHAPE), []);
    const problems = wheelShapeProblems({ rangeDegrees: 200, deadZoneDegrees: -1, stepsPerUnit: 0.5 });
    assert.deepEqual(problems, [TEXT.wheels.badRange(200), TEXT.wheels.badDeadZone(-1), TEXT.wheels.badSteps(0.5)]);
  });

  it("replaces only the turn while held", () => {
    const intents: ControlIntents = { ...NEUTRAL_INTENTS, moveY: 0.7, turn: -0.3, action: true };
    assert.equal(withWheel(intents, null), intents);
    assert.deepEqual(withWheel(intents, 0.4), { ...intents, turn: 0.4 });
  });
});

type Handler = (event: CustomEvent<{ side: number; rotation?: Quat }>) => void;

// a scene object the page hears grab, drop and rotation from, as the SDK's GameObject does
function fakeObject(name: string, release = true) {
  const handlers = new Map<string, Handler>();
  let watcher: ((transform: { rotation: Quat }) => void) | null = null;
  const released: string[] = [];
  const object = {
    name,
    On: (event: string, handler: Handler) => handlers.set(event, handler),
    Off: (event: string) => handlers.delete(event),
    WatchTransform: (_properties: unknown, handler: (transform: { rotation: Quat }) => void) => {
      watcher = handler;
    },
    ...(release ? { ReleaseGrab: async () => released.push(name) > 0 } : {}),
  };
  return {
    object: object as unknown as BS.GameObject,
    released,
    hand: (event: "grab" | "drop", side: number) => handlers.get(event)?.({ detail: { side } } as CustomEvent<{ side: number }>),
    turn: (rotation: Quat) => watcher?.({ rotation }),
    listening: () => handlers.size,
  };
}

describe("wiring a mount's steering wheel", () => {
  let riding: number | null;
  let steered: ControlIntents[];
  let logged: string[];
  let warned: string[];
  const LEFT = 0;
  const RIGHT = 1;
  const mounts = { riding: () => riding, steer: (intents: ControlIntents) => steered.push(intents) };

  beforeEach(() => {
    riding = 0;
    steered = [];
    logged = [];
    warned = [];
    mock.method(console, "log", (line: string) => logged.push(line));
    mock.method(console, "warn", (line: string) => warned.push(line));
    Object.defineProperty(globalThis, "BS", { configurable: true, value: { PN: { rotation: "rotation" } } });
  });
  afterEach(() => {
    mock.restoreAll();
    Reflect.deleteProperty(globalThis, "BS");
  });

  const wired = (release = true) => {
    const wheel = fakeObject("Wheel", release);
    const column = fakeObject("Column");
    const wheels = wireSteeringWheels({ mounts, wheels: [{ mount: 0, wheel: wheel.object, frame: column.object }] });
    // the first grab starts the watches, and each reports where its object stands
    const grab = (side: number): void => {
      wheel.hand("grab", side);
      column.turn(turnedBy(0));
      wheel.turn(turnedBy(0));
    };
    return { wheel, wheels, grab };
  };

  it("steers from the wheel while the rider holds it and hands back to the controls once they let go", () => {
    const { wheel, wheels, grab } = wired();
    wheels.steer({ ...NEUTRAL_INTENTS, moveY: 1, turn: -0.2 });
    grab(LEFT);
    wheel.turn(turnedBy(70));
    assert.deepEqual(steered.at(-1), { ...NEUTRAL_INTENTS, moveY: 1, turn: 0.5 });
    assert.equal(wheels.turn(), 0.5);
    // the controls' throttle still reaches the mount while the wheel steers
    wheels.steer({ ...NEUTRAL_INTENTS, moveY: 0.4, turn: -0.2 });
    assert.deepEqual(steered.at(-1), { ...NEUTRAL_INTENTS, moveY: 0.4, turn: 0.5 });
    wheel.hand("grab", RIGHT);
    wheel.hand("drop", LEFT);
    assert.equal(wheels.turn(), 0.5);
    wheel.hand("drop", RIGHT);
    assert.equal(wheels.turn(), null);
    assert.deepEqual(steered.at(-1), { ...NEUTRAL_INTENTS, moveY: 0.4, turn: -0.2 });
  });

  it("sends only when the steering moves a step", () => {
    const { wheel, grab } = wired();
    grab(LEFT);
    const before = steered.length;
    wheel.turn(turnedBy(2));
    wheel.turn(turnedBy(-3));
    assert.equal(steered.length, before);
  });

  it("lets go of a grab from a player not riding the mount, and steers nothing from it", () => {
    riding = null;
    const { wheel, wheels } = wired();
    wheel.hand("grab", RIGHT);
    wheel.turn(turnedBy(90));
    assert.deepEqual(wheel.released, ["Wheel"]);
    assert.deepEqual(logged, [TEXT.wheels.notRider(0)]);
    assert.equal(wheels.turn(), null);
    assert.equal(steered.length, 0);
  });

  it("lets go once the rider is off the mount while still holding the wheel", () => {
    const { wheel, wheels, grab } = wired();
    grab(LEFT);
    wheel.turn(turnedBy(135));
    assert.equal(wheels.turn(), 1);
    riding = null;
    wheels.steer(NEUTRAL_INTENTS);
    assert.deepEqual(wheel.released, ["Wheel"]);
    assert.equal(wheels.turn(), null);
    assert.deepEqual(steered.at(-1), NEUTRAL_INTENTS);
  });

  it("warns once when the app can't make a player let go", () => {
    riding = null;
    const { wheel } = wired(false);
    wheel.hand("grab", LEFT);
    wheel.hand("grab", RIGHT);
    assert.deepEqual(warned, [
      TEXT.capabilities.missing("grabRelease", ["GameObject#ReleaseGrab"], TEXT.capabilities.without.grabRelease),
    ]);
  });

  it("refuses a shape it can't map and stops listening once disposed", () => {
    assert.throws(
      () => wireSteeringWheels({ mounts, wheels: [], shape: { rangeDegrees: 180 } }),
      new Error(TEXT.wheels.badShape([TEXT.wheels.badRange(180)])),
    );
    const { wheel, wheels } = wired();
    wheels.dispose();
    assert.equal(wheel.listening(), 0);
  });
});
