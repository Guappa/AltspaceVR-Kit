import { TEXT } from "../../text.ts";
import {
  appKeyBindings,
  CONTROL_AXES,
  CONTROL_BUTTONS,
  type ControlAxis,
  type ControlButton,
  type ControlIntents,
  type ControlScheme,
  type HandName,
  NEUTRAL_INTENTS,
} from "./schemes.ts";

// the SDK's input events, as the page hears them
export type ControlEvent =
  | { kind: "stick"; hand: number; x: number; y: number }
  | { kind: "trigger"; hand: number; value: number }
  | { kind: "button"; button: number; side: number; down: boolean }
  | { kind: "key"; key: number; down: boolean };

// the app's numbers for each name, undefined for a name it doesn't have
export interface InputNames {
  key(name: string): number | undefined;
  button(name: string): number | undefined;
  hand(name: HandName): number | undefined;
}

export interface IntentMapper {
  // the intents after this event, or null when it changed none
  input(event: ControlEvent): ControlIntents | null;
  current(): ControlIntents;
  // every binding whose name the app doesn't know, so it can be reported once
  unknown: readonly { kind: string; name: string }[];
}

interface ResolvedButton {
  button: number;
  hand: number | null;
}

const clamp = (value: number): number => Math.max(-1, Math.min(1, value));

const sameIntents = (left: ControlIntents, right: ControlIntents): boolean =>
  CONTROL_AXES.every((axis) => left[axis] === right[axis]) && CONTROL_BUTTONS.every((button) => left[button] === right[button]);

// Turns VR controller and desktop events into one set of intents, reporting a change only when an intent moves a step.
export function createIntentMapper(scheme: ControlScheme, names: InputNames, leftStickBlocked = false): IntentMapper {
  const onAppKeys = appKeyBindings(scheme, leftStickBlocked);
  if (onAppKeys.length > 0) throw new Error(TEXT.controls.appKeys(onAppKeys));
  const unknown: { kind: string; name: string }[] = [];
  const known = <Value>(kind: string, name: string, value: Value | undefined): Value | null => {
    if (value !== undefined) return value;
    if (!unknown.some((entry) => entry.kind === kind && entry.name === name)) unknown.push({ kind, name });
    return null;
  };
  const handOf = (name: HandName): number | null => known("hand", name, names.hand(name));
  const keysOf = (keyNames: readonly string[]): number[] => keyNames.flatMap((name) => known("key", name, names.key(name)) ?? []);
  const keyAxes = Object.fromEntries(
    CONTROL_AXES.map((axis) => [axis, { less: keysOf(scheme.keyAxes[axis].less), more: keysOf(scheme.keyAxes[axis].more) }]),
  ) as Record<ControlAxis, { less: number[]; more: number[] }>;
  const keyButtons = Object.fromEntries(CONTROL_BUTTONS.map((button) => [button, keysOf(scheme.keyButtons[button])])) as Record<
    ControlButton,
    number[]
  >;
  const buttons = Object.fromEntries(
    CONTROL_BUTTONS.map((intent) => [
      intent,
      scheme.buttons[intent].flatMap((binding): ResolvedButton[] => {
        const button = known("button", binding.button, names.button(binding.button));
        const hand = binding.hand === undefined ? null : handOf(binding.hand);
        return button === null || (binding.hand !== undefined && hand === null) ? [] : [{ button, hand }];
      }),
    ]),
  ) as Record<ControlButton, ResolvedButton[]>;
  const sticks = Object.fromEntries(
    CONTROL_AXES.map((axis) => {
      const stick = scheme.sticks[axis];
      const hand = stick === null ? null : handOf(stick.hand);
      return [axis, stick === null || hand === null ? null : { hand, along: stick.along }];
    }),
  ) as Record<ControlAxis, { hand: number; along: "x" | "y" } | null>;
  const triggers = Object.fromEntries(
    CONTROL_AXES.map((axis) => {
      const hand = scheme.triggers[axis];
      return [axis, hand === null ? null : handOf(hand)];
    }),
  ) as Record<ControlAxis, number | null>;

  const stickAt = new Map<number, { x: number; y: number }>();
  const triggerAt = new Map<number, number>();
  const keysDown = new Set<number>();
  const buttonsDown = new Set<string>();
  let intents: ControlIntents = { ...NEUTRAL_INTENTS };

  const stickPart = (axis: ControlAxis): number => {
    const stick = sticks[axis];
    const value = stick === null ? 0 : (stickAt.get(stick.hand)?.[stick.along] ?? 0);
    return Math.abs(value) < scheme.deadZone ? 0 : value;
  };
  const keyPart = (axis: ControlAxis): number =>
    (keyAxes[axis].more.some((key) => keysDown.has(key)) ? 1 : 0) - (keyAxes[axis].less.some((key) => keysDown.has(key)) ? 1 : 0);
  const triggerPart = (axis: ControlAxis): number => {
    const hand = triggers[axis];
    return hand === null ? 0 : (triggerAt.get(hand) ?? 0);
  };
  const axisValue = (axis: ControlAxis): number => {
    const stepped = Math.round(clamp(stickPart(axis) + triggerPart(axis) + keyPart(axis)) * scheme.stepsPerUnit);
    return stepped === 0 ? 0 : stepped / scheme.stepsPerUnit;
  };
  const buttonHeld = (intent: ControlButton): boolean =>
    keyButtons[intent].some((key) => keysDown.has(key)) ||
    buttons[intent].some(({ button, hand }) =>
      [...buttonsDown].some((held) => held === `${button}:${hand}` || (hand === null && held.startsWith(`${button}:`))),
    );

  const record = (event: ControlEvent): void => {
    switch (event.kind) {
      case "stick":
        stickAt.set(event.hand, { x: event.x, y: event.y });
        return;
      case "trigger":
        triggerAt.set(event.hand, event.value);
        return;
      case "button":
        if (event.down) buttonsDown.add(`${event.button}:${event.side}`);
        else buttonsDown.delete(`${event.button}:${event.side}`);
        return;
      case "key":
        if (event.down) keysDown.add(event.key);
        else keysDown.delete(event.key);
    }
  };

  return {
    unknown,
    current: () => intents,
    input(event) {
      record(event);
      const next: ControlIntents = {
        moveX: axisValue("moveX"),
        moveY: axisValue("moveY"),
        turn: axisValue("turn"),
        jump: buttonHeld("jump"),
        action: buttonHeld("action"),
        exit: buttonHeld("exit"),
      };
      if (sameIntents(next, intents)) return null;
      intents = next;
      return next;
    },
  };
}
