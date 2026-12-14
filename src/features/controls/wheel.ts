import { conjugate, multiply, type Quat, twistDegrees, type Vec3 } from "../../math/geometry.ts";
import { TEXT } from "../../text.ts";
import type { ControlIntents } from "./schemes.ts";

export interface WheelShape {
  // the hinge's limit each way: the wheel turned this far steers fully
  rangeDegrees: number;
  // a wheel this near centre steers straight, so a hand resting on the rim doesn't drift the mount
  deadZoneDegrees: number;
  // steering moves in steps of one over this, as a stick's axes do, so a hand's tremor changes no intent
  stepsPerUnit: number;
}

export const WHEEL_SHAPE: WheelShape = { rangeDegrees: 135, deadZoneDegrees: 5, stepsPerUnit: 10 };

// the twist read off a rotation is from -180 to 180 degrees, so a range past 180 would wrap round
const HALF_TURN_DEGREES = 180;

export function wheelShapeProblems(shape: WheelShape): string[] {
  const { rangeDegrees, deadZoneDegrees, stepsPerUnit } = shape;
  const problems: string[] = [];
  if (!(rangeDegrees > 0 && rangeDegrees < HALF_TURN_DEGREES)) problems.push(TEXT.wheels.badRange(rangeDegrees));
  if (!(deadZoneDegrees >= 0 && deadZoneDegrees < rangeDegrees)) problems.push(TEXT.wheels.badDeadZone(deadZoneDegrees));
  if (!(Number.isInteger(stepsPerUnit) && stepsPerUnit > 0)) problems.push(TEXT.wheels.badSteps(stepsPerUnit));
  return problems;
}

// The wheel's turn from centre in degrees, clockwise as the rider sees it positive when `axis` points away from them.
export function wheelAngle(frame: Quat, wheel: Quat, axis: Vec3): number {
  return twistDegrees(multiply(conjugate(frame), wheel), axis);
}

// A wheel angle as a turn intent from -1 to 1: nothing inside the dead zone, full at the range, stepped like a stick.
export function wheelSteer(degrees: number, shape: WheelShape): number {
  const beyond = Math.abs(degrees) - shape.deadZoneDegrees;
  if (beyond <= 0) return 0;
  const fraction = Math.min(1, beyond / (shape.rangeDegrees - shape.deadZoneDegrees));
  const stepped = Math.round(fraction * shape.stepsPerUnit) / shape.stepsPerUnit;
  return stepped === 0 ? 0 : Math.sign(degrees) * stepped;
}

// a held wheel's turn takes the place of the stick's and keys'; throttle and buttons stay the controls'
export const withWheel = (intents: ControlIntents, wheelTurn: number | null): ControlIntents =>
  wheelTurn === null ? intents : { ...intents, turn: wheelTurn };
