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
import { axisAngle, multiply, type Quat, rotate, twistDegrees, vec } from "../src/math/geometry.ts";
import { watchTransform } from "../src/sdk/transformWatch.ts";
import { TEXT } from "../src/text.ts";

const FORWARD = vec(0, 0, 1);
const RADIANS_PER_DEGREE = Math.PI / 180;
const turnedBy = (degrees: number, axis = FORWARD): Quat => axisAngle(axis, degrees * RADIANS_PER_DEGREE);
// the rim's top moving to the right of a rider who faces the wheel along +Z with +Y up and +X to their right
const clockwise = (degrees: number): Quat => turnedBy(-degrees);
const RIM_TOP = vec(0, 1, 0);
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

describe("a wheel's angle in its column", () => {
  it("is positive as the rim's top moves to the rider's right, the axis pointing away from them", () => {
    const rim = rotate(clockwise(30), RIM_TOP);
    assert.ok(rim.x > 0 && rim.y > 0, `the rim's top went to ${JSON.stringify(rim)}`);
    near(wheelAngle(clockwise(30), FORWARD), 30);
    near(wheelAngle(clockwise(-30), FORWARD), -30);
  });

  it("flips sign with the axis, for a wheel modelled facing the other way", () => {
    near(wheelAngle(clockwise(40), vec(0, 0, -1)), -40);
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

type Handler = (event: CustomEvent<{ side: number }>) => void;
type Transform = { rotation: Quat; localRotation: Quat };
const LOCAL_ROTATION = "localRotation" as unknown as BS.PropertyName;
const POSITION = "position" as unknown as BS.PropertyName;

// a wheel under its column the page hears grab, drop and rotation from, as the SDK's GameObject does
function fakeWheel(release = true) {
  const handlers = new Map<string, Handler>();
  let watcher: ((transform: Transform) => void) | null = null;
  let watchedProperties: unknown[] = [];
  let watchCalls = 0;
  let column = turnedBy(0);
  let local = turnedBy(0);
  const released: string[] = [];
  const report = (): void => watcher?.({ rotation: multiply(column, local), localRotation: local });
  const object = {
    On: (event: string, handler: Handler) => handlers.set(event, handler),
    Off: (event: string) => handlers.delete(event),
    WatchTransform: (properties: unknown[], handler: (transform: Transform) => void) => {
      watchCalls += 1;
      watchedProperties = properties;
      watcher = handler;
      report();
    },
    ...(release ? { ReleaseGrab: async () => released.push("Wheel") > 0 } : {}),
  };
  return {
    object: object as unknown as BS.GameObject,
    released,
    hand: (event: "grab" | "drop", side: number) => handlers.get(event)?.({ detail: { side } } as CustomEvent<{ side: number }>),
    turn: (rotation: Quat) => {
      local = rotation;
      report();
    },
    // the mount carrying the column round, which moves the wheel in the world and not in its column
    carry: (rotation: Quat) => {
      column = rotation;
      report();
    },
    listening: () => handlers.size,
    watchCalls: () => watchCalls,
    // whether any watcher still asks for the wheel's local rotation, read by a probe that watches only its position
    watchingRotation: (): boolean => {
      const stop = watchTransform(object as unknown as BS.GameObject, [POSITION], () => {});
      const asked = watchedProperties.includes(LOCAL_ROTATION);
      stop();
      return asked;
    },
  };
}

describe("wiring a mount's steering wheel", () => {
  let riding: number | null;
  let steered: ControlIntents[];
  let logged: string[];
  let warned: string[];
  let ridingListeners: Set<(mount: number | null) => void>;
  const LEFT = 0;
  const RIGHT = 1;
  // the mounts' own order: an exit press gets the rider off inside steer, and either way off is heard after
  const getOff = (): void => {
    riding = null;
    for (const listener of ridingListeners) listener(null);
  };
  const mounts = {
    riding: () => riding,
    steer: (intents: ControlIntents) => {
      steered.push(intents);
      if (intents.exit && riding !== null) getOff();
    },
    dismount: getOff,
    onRidingChange: (listener: (mount: number | null) => void) => {
      ridingListeners.add(listener);
      return () => ridingListeners.delete(listener);
    },
  };

  beforeEach(() => {
    riding = 0;
    ridingListeners = new Set();
    steered = [];
    logged = [];
    warned = [];
    mock.method(console, "log", (line: string) => logged.push(line));
    mock.method(console, "warn", (line: string) => warned.push(line));
    Object.defineProperty(globalThis, "BS", { configurable: true, value: { PN: { localRotation: "localRotation" } } });
  });
  afterEach(() => {
    mock.restoreAll();
    Reflect.deleteProperty(globalThis, "BS");
  });

  const wired = (release = true) => {
    const wheel = fakeWheel(release);
    const wheels = wireSteeringWheels({ mounts, wheels: [{ mount: 0, wheel: wheel.object }] });
    const grab = (side: number): void => wheel.hand("grab", side);
    return { wheel, wheels, grab };
  };

  it("steers from the wheel while the rider holds it and hands back to the controls once they let go", () => {
    const { wheel, wheels, grab } = wired();
    wheels.steer({ ...NEUTRAL_INTENTS, moveY: 1, turn: -0.2 });
    grab(LEFT);
    wheel.turn(clockwise(70));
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
    wheel.turn(clockwise(2));
    wheel.turn(clockwise(-3));
    assert.equal(steered.length, before);
  });

  it("steers right with the rim's top turned to the rider's right, left the other way", () => {
    const { wheel, wheels, grab } = wired();
    grab(LEFT);
    wheel.turn(clockwise(90));
    assert.ok(rotate(clockwise(90), RIM_TOP).x > 0.99);
    assert.equal(wheels.turn(), 0.7);
    wheel.turn(clockwise(-90));
    assert.equal(wheels.turn(), -0.7);
  });

  it("steers nothing as the mount turns a tilted column with the wheel centred in it", () => {
    const { wheel, wheels, grab } = wired();
    const tilted = turnedBy(45, vec(1, 0, 0));
    wheel.carry(tilted);
    grab(LEFT);
    assert.equal(wheels.turn(), 0);
    const before = steered.length;
    wheel.carry(multiply(turnedBy(20, vec(0, 1, 0)), tilted));
    assert.equal(wheels.turn(), 0);
    assert.equal(steered.length, before);
  });

  it("lets go of a grab from a player not riding the mount, and steers nothing from it", () => {
    riding = null;
    const { wheel, wheels } = wired();
    wheel.hand("grab", RIGHT);
    wheel.turn(clockwise(90));
    assert.deepEqual(wheel.released, ["Wheel"]);
    assert.deepEqual(logged, [TEXT.wheels.notRider(0)]);
    assert.equal(wheels.turn(), null);
    assert.equal(steered.length, 0);
  });

  it("lets go once the rider presses exit while still holding the wheel", () => {
    const { wheel, wheels, grab } = wired();
    grab(LEFT);
    wheel.turn(clockwise(135));
    assert.equal(wheels.turn(), 1);
    wheels.steer({ ...NEUTRAL_INTENTS, exit: true });
    assert.equal(riding, null);
    assert.deepEqual(wheel.released, ["Wheel"]);
    assert.equal(wheels.turn(), null);
  });

  it("lets go once the rider is taken off the mount directly while still holding the wheel", () => {
    const { wheel, wheels, grab } = wired();
    grab(LEFT);
    wheel.turn(clockwise(135));
    mounts.dismount();
    assert.deepEqual(wheel.released, ["Wheel"]);
    assert.equal(wheels.turn(), null);
    wheels.steer(NEUTRAL_INTENTS);
    assert.deepEqual(steered.at(-1), NEUTRAL_INTENTS);
  });

  it("watches the wheel only while the rider holds it, leaving another watcher of it hearing", () => {
    const { wheel, wheels, grab } = wired();
    const heard: Quat[] = [];
    watchTransform(wheel.object, [LOCAL_ROTATION], ({ localRotation }) => heard.push(localRotation));
    const before = wheel.watchCalls();
    grab(LEFT);
    wheel.hand("grab", RIGHT);
    assert.equal(wheel.watchCalls(), before + 1);
    wheel.hand("drop", LEFT);
    wheel.hand("drop", RIGHT);
    grab(LEFT);
    assert.equal(wheel.watchCalls(), before + 2);
    mounts.dismount();
    riding = 0;
    grab(LEFT);
    assert.equal(wheel.watchCalls(), before + 3);
    wheels.dispose();
    heard.length = 0;
    wheel.turn(clockwise(30));
    assert.equal(heard.length, 1);
  });

  it("stops watching a wheel once dropped, the rider is off or the wheels are disposed", () => {
    const { wheel, wheels, grab } = wired();
    grab(LEFT);
    assert.ok(wheel.watchingRotation());
    wheel.hand("drop", LEFT);
    assert.ok(!wheel.watchingRotation());
    grab(LEFT);
    mounts.dismount();
    assert.ok(!wheel.watchingRotation());
    riding = 0;
    grab(LEFT);
    wheels.dispose();
    assert.ok(!wheel.watchingRotation());
  });

  it("lets go and hands steering back to the controls when disposed while the rider holds the wheel", () => {
    const { wheel, wheels, grab } = wired();
    wheels.steer({ ...NEUTRAL_INTENTS, moveY: 1, turn: -0.2 });
    grab(LEFT);
    wheel.turn(clockwise(135));
    assert.equal(wheels.turn(), 1);
    wheels.dispose();
    assert.deepEqual(wheel.released, ["Wheel"]);
    assert.equal(wheels.turn(), null);
    assert.deepEqual(steered.at(-1), { ...NEUTRAL_INTENTS, moveY: 1, turn: -0.2 });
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
    assert.equal(ridingListeners.size, 0);
  });
});
