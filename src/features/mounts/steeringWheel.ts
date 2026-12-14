import { type Quat, type Vec3, vec } from "../../math/geometry.ts";
import { watchTransform } from "../../sdk/transformWatch.ts";
import { TEXT } from "../../text.ts";
import { type ControlIntents, NEUTRAL_INTENTS } from "../controls/schemes.ts";
import { WHEEL_SHAPE, type WheelShape, wheelAngle, wheelShapeProblems, wheelSteer, withWheel } from "../controls/wheel.ts";
import type { Mounts } from "./mounts.ts";

export interface SteeringWheelParts {
  mount: number;
  // the grabbable body on the hinge, its grab handle on this object itself so the page hears its grab and drop
  wheel: BS.GameObject;
  // an object fixed to the mount holding the wheel's centred rotation (its column), which the angle is read against
  frame: BS.GameObject;
  // the hinge's axis in the frame's own space, pointing away from the rider, so a clockwise turn as they see it steers right
  axis?: Vec3;
}

export interface SteeringWheelOptions {
  mounts: Pick<Mounts, "riding" | "steer">;
  wheels: readonly SteeringWheelParts[];
  shape?: Partial<WheelShape>;
}

export interface SteeringWheels {
  // the controls' intents (watchControls' onChange); a held wheel's turn replaces theirs on the way to the mounts
  steer(intents: ControlIntents): void;
  // the ridden mount's wheel as a turn intent while its rider holds it, null otherwise
  turn(): number | null;
  dispose(): void;
}

type WheelObject = Pick<BS.GameObject, "On" | "Off"> & Partial<Pick<BS.GameObject, "ReleaseGrab">>;

// a wheel modelled facing the rider turns about its own forward axis
const FORWARD = vec(0, 0, 1);

interface WheelState {
  parts: SteeringWheelParts;
  frame: Quat | null;
  wheel: Quat | null;
  watched: boolean;
  // the local player's hands on this wheel, by BS.HandSide
  hands: Set<number>;
}

// Steering from a wheel the rider grabs and turns, read on the rider's page alone and fed to the mounts with the controls' throttle.
export function wireSteeringWheels({ mounts, wheels, shape: shapeChanges }: SteeringWheelOptions): SteeringWheels {
  const shape = { ...WHEEL_SHAPE, ...shapeChanges };
  const problems = wheelShapeProblems(shape);
  if (problems.length > 0) throw new Error(TEXT.wheels.badShape(problems));
  const states: WheelState[] = wheels.map((parts) => ({ parts, frame: null, wheel: null, watched: false, hands: new Set() }));
  let controls: ControlIntents = NEUTRAL_INTENTS;
  let turn: number | null = null;
  let releaseWarned = false;
  let disposed = false;

  const send = (): void => mounts.steer(withWheel(controls, turn));
  const setTurn = (next: number | null): void => {
    if (next === turn) return;
    turn = next;
    send();
  };
  const heldState = (): WheelState | undefined => states.find((state) => state.hands.size > 0);

  const letGo = (state: WheelState): void => {
    state.hands.clear();
    const wheel: WheelObject = state.parts.wheel;
    if (wheel.ReleaseGrab) void wheel.ReleaseGrab();
    else if (!releaseWarned) {
      releaseWarned = true;
      console.warn(TEXT.capabilities.missing("grabRelease", ["GameObject#ReleaseGrab"], TEXT.capabilities.without.grabRelease));
    }
  };

  // a rider who got off still holding the wheel lets go, and steering goes back to the controls
  const offTheMount = (state: WheelState): boolean => {
    if (mounts.riding() === state.parts.mount) return false;
    letGo(state);
    turn = null;
    return true;
  };

  const read = (state: WheelState): void => {
    if (disposed || state.hands.size === 0) return;
    if (offTheMount(state)) send();
    else if (state.frame && state.wheel)
      setTurn(wheelSteer(wheelAngle(state.frame, state.wheel, state.parts.axis ?? FORWARD), shape));
  };

  // watched from the rider's first grab, so pages of players who never drive stream nothing
  const watch = (state: WheelState): void => {
    if (state.watched) return;
    state.watched = true;
    watchTransform(state.parts.frame, [BS.PN.rotation], ({ rotation }) => {
      state.frame = rotation;
      read(state);
    });
    watchTransform(state.parts.wheel, [BS.PN.rotation], ({ rotation }) => {
      state.wheel = rotation;
      read(state);
    });
  };

  const handlers = states.map((state) => {
    const grab = (event: CustomEvent<{ side: number }>): void => {
      if (disposed) return;
      if (mounts.riding() !== state.parts.mount) {
        console.log(TEXT.wheels.notRider(state.parts.mount));
        letGo(state);
        return;
      }
      state.hands.add(event.detail.side);
      watch(state);
      read(state);
    };
    const drop = (event: CustomEvent<{ side: number }>): void => {
      state.hands.delete(event.detail.side);
      if (!disposed && state.hands.size === 0 && !heldState()) setTurn(null);
    };
    state.parts.wheel.On("grab", grab);
    state.parts.wheel.On("drop", drop);
    return { state, grab, drop };
  });

  return {
    steer(intents) {
      controls = intents;
      const held = heldState();
      if (held) offTheMount(held);
      send();
    },
    turn: () => turn,
    dispose() {
      disposed = true;
      for (const { state, grab, drop } of handlers) {
        state.parts.wheel.Off("grab", grab);
        state.parts.wheel.Off("drop", drop);
      }
    },
  };
}
