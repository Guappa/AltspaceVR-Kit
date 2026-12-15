import { type Quat, type Vec3, vec } from "../../math/geometry.ts";
import { watchTransform } from "../../sdk/transformWatch.ts";
import { TEXT } from "../../text.ts";
import { type ControlIntents, NEUTRAL_INTENTS } from "../controls/schemes.ts";
import { WHEEL_SHAPE, type WheelShape, wheelAngle, wheelShapeProblems, wheelSteer, withWheel } from "../controls/wheel.ts";
import type { Mounts } from "./mounts.ts";

export interface SteeringWheelParts {
  mount: number;
  // the grabbable body on the hinge with its grab handle, a child of a column fixed to the mount at the wheel's centred rotation
  wheel: BS.GameObject;
  // the hinge's axis in the column's space, pointing away from the rider
  axis?: Vec3;
}

export interface SteeringWheelOptions {
  mounts: Pick<Mounts, "riding" | "steer" | "onRidingChange">;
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
  // the wheel's rotation in its column's space, one reading, so the mount turning moves none of it
  local: Quat | null;
  stopWatching: (() => void) | null;
  // the local player's hands on this wheel, by BS.HandSide
  hands: Set<number>;
}

// Steering from a wheel the rider grabs and turns, read on the rider's page alone and fed to the mounts with the controls' throttle.
export function wireSteeringWheels({ mounts, wheels, shape: shapeChanges }: SteeringWheelOptions): SteeringWheels {
  const shape = { ...WHEEL_SHAPE, ...shapeChanges };
  const problems = wheelShapeProblems(shape);
  if (problems.length > 0) throw new Error(TEXT.wheels.badShape(problems));
  const states: WheelState[] = wheels.map((parts) => ({ parts, local: null, stopWatching: null, hands: new Set() }));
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

  const read = (state: WheelState): void => {
    if (disposed || state.hands.size === 0 || !state.local) return;
    setTurn(wheelSteer(wheelAngle(state.local, state.parts.axis ?? FORWARD), shape));
  };

  // watched only while the rider holds it, so pages of players who aren't driving stream nothing
  const watch = (state: WheelState): void => {
    if (state.stopWatching) return;
    state.stopWatching = watchTransform(state.parts.wheel, [BS.PN.localRotation], ({ localRotation }) => {
      state.local = localRotation;
      read(state);
    });
  };
  const unwatch = (state: WheelState): void => {
    state.stopWatching?.();
    state.stopWatching = null;
    state.local = null;
  };

  const letGo = (state: WheelState): void => {
    state.hands.clear();
    unwatch(state);
    const wheel: WheelObject = state.parts.wheel;
    if (wheel.ReleaseGrab) void wheel.ReleaseGrab();
    else if (!releaseWarned) {
      releaseWarned = true;
      console.warn(TEXT.capabilities.missing("grabRelease", ["GameObject#ReleaseGrab"], TEXT.capabilities.without.grabRelease));
    }
  };

  // a rider who got off still holding the wheel lets go, however they got off, and steering goes back to the controls
  const stopHearingRides = mounts.onRidingChange((mount) => {
    for (const state of states) {
      if (state.hands.size === 0 || state.parts.mount === mount) continue;
      letGo(state);
      turn = null;
    }
  });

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
      if (state.hands.size > 0) return;
      unwatch(state);
      if (!disposed && !heldState()) setTurn(null);
    };
    state.parts.wheel.On("grab", grab);
    state.parts.wheel.On("drop", drop);
    return { state, grab, drop };
  });

  return {
    steer(intents) {
      controls = intents;
      send();
    },
    turn: () => turn,
    dispose() {
      for (const state of states) if (state.hands.size > 0) letGo(state);
      setTurn(null);
      disposed = true;
      stopHearingRides();
      for (const { state, grab, drop } of handlers) {
        state.parts.wheel.Off("grab", grab);
        state.parts.wheel.Off("drop", drop);
      }
    },
  };
}
