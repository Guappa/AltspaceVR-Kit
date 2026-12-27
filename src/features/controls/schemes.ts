import { TEXT } from "../../text.ts";

export type ControlAxis = "moveX" | "moveY" | "turn";
export type ControlButton = "jump" | "action" | "exit";

// what a player means, whatever they hold: axes from -1 to 1 (right and forward positive), buttons held or not
export interface ControlIntents {
  moveX: number;
  moveY: number;
  turn: number;
  jump: boolean;
  action: boolean;
  exit: boolean;
}

export const CONTROL_AXES: readonly ControlAxis[] = ["moveX", "moveY", "turn"];
export const CONTROL_BUTTONS: readonly ControlButton[] = ["jump", "action", "exit"];

export const NEUTRAL_INTENTS: ControlIntents = { moveX: 0, moveY: 0, turn: 0, jump: false, action: false, exit: false };

// names as the SDK's enums spell them (BS.HandSide, BS.ButtonType, BS.KeyCode), read only once the app has loaded
export type HandName = "LEFT" | "RIGHT";

export interface StickAxis {
  hand: HandName;
  along: "x" | "y";
}

// a button on one hand, or on either when `hand` is left out
export interface ButtonBinding {
  button: string;
  hand?: HandName;
}

export interface KeyAxis {
  less: readonly string[];
  more: readonly string[];
}

export interface ControlScheme {
  sticks: Readonly<Record<ControlAxis, StickAxis | null>>;
  // a trigger pushes its axis forward as far as it is pulled, as a throttle does
  triggers: Readonly<Record<ControlAxis, HandName | null>>;
  buttons: Readonly<Record<ControlButton, readonly ButtonBinding[]>>;
  keyAxes: Readonly<Record<ControlAxis, KeyAxis>>;
  keyButtons: Readonly<Record<ControlButton, readonly string[]>>;
  // a stick resting off-centre reads as still below this
  deadZone: number;
  // axes move in steps of one over this, so a hand's tremor changes no intent
  stepsPerUnit: number;
}

export type ControlRebinding = { [Part in keyof ControlScheme]?: Partial<ControlScheme[Part]> };

// device-neutral grab and trigger come from every device; the right A and B are blocked from the app while riding, and the left Y still opens its menu
const SHARED_BUTTONS: ControlScheme["buttons"] = {
  jump: [{ button: "PRIMARY", hand: "RIGHT" }],
  action: [{ button: "TRIGGER_ACTION" }],
  exit: [{ button: "SECONDARY" }],
};

// the app's own desktop keys by BS.KeyCode name, and what it does on each (the SDK's testing-in-play-mode page, plus what the installed app and its player package bind)
export const APP_DESKTOP_KEYS: Readonly<Record<string, string>> = TEXT.controls.appDesktopKeys;

// blocking the left stick also stops walking on desktop (the SDK's scene settings, Input Blocking), so a ride drives on these
const WALK_KEYS: ReadonlySet<string> = new Set(["W", "A", "S", "D"]);

const SHARED_KEY_BUTTONS: ControlScheme["keyButtons"] = { jump: ["Return"], action: ["Alpha4"], exit: ["Backspace"] };

const NO_TRIGGERS: ControlScheme["triggers"] = { moveX: null, moveY: null, turn: null };

const STEER_KEYS: ControlScheme["keyAxes"] = {
  moveX: { less: [], more: [] },
  moveY: { less: ["S"], more: ["W"] },
  turn: { less: ["A"], more: ["D"] },
};

const STEER: ControlScheme = {
  sticks: { moveX: null, moveY: { hand: "LEFT", along: "y" }, turn: { hand: "LEFT", along: "x" } },
  triggers: NO_TRIGGERS,
  buttons: SHARED_BUTTONS,
  keyAxes: STEER_KEYS,
  keyButtons: SHARED_KEY_BUTTONS,
  deadZone: 0.15,
  stepsPerUnit: 10,
};

// steer: one stick drives and turns; twin-stick: one moves, the other turns, for what strafes; throttle: a trigger drives
export const CONTROL_SCHEMES = {
  steer: STEER,
  "twin-stick": {
    ...STEER,
    sticks: { moveX: { hand: "LEFT", along: "x" }, moveY: { hand: "LEFT", along: "y" }, turn: { hand: "RIGHT", along: "x" } },
    keyAxes: {
      moveX: { less: ["A"], more: ["D"] },
      moveY: { less: ["S"], more: ["W"] },
      turn: { less: ["U"], more: ["O"] },
    },
  },
  throttle: {
    ...STEER,
    triggers: { ...NO_TRIGGERS, moveY: "LEFT" },
    buttons: { ...SHARED_BUTTONS, action: [{ button: "TRIGGER_ACTION", hand: "RIGHT" }] },
  },
} as const satisfies Record<string, ControlScheme>;

export type ControlSchemeName = keyof typeof CONTROL_SCHEMES;

export const DEFAULT_CONTROL_SCHEME: ControlSchemeName = "steer";

export const resolveScheme = (scheme: ControlSchemeName | ControlScheme): ControlScheme =>
  typeof scheme === "string" ? CONTROL_SCHEMES[scheme] : scheme;

// the app's own uses of a control the page can block, each by the name after `SetBlock` on the SDK's scene settings page
export type AppControl =
  | "LeftThumbstick"
  | "RightThumbstick"
  | "RightPrimary"
  | "RightSecondary"
  | "LeftTrigger"
  | "RightTrigger"
  | "LeftThumbstickClick"
  | "RightThumbstickClick";

const SIDES = { LEFT: "Left", RIGHT: "Right" } as const;

// The app's controls a scheme's sticks, stick clicks, triggers and A or B buttons also drive; the left X and Y are left out because no block stops their mute and menu on a VR controller, while either stick click has one (running, recentring a seated player).
export function takenControls(scheme: ControlScheme): AppControl[] {
  const taken = new Set<AppControl>();
  for (const axis of CONTROL_AXES) {
    const stick = scheme.sticks[axis];
    const trigger = scheme.triggers[axis];
    if (stick !== null) taken.add(`${SIDES[stick.hand]}Thumbstick`);
    if (trigger !== null) taken.add(`${SIDES[trigger]}Trigger`);
  }
  for (const intent of CONTROL_BUTTONS) {
    for (const { button, hand } of scheme.buttons[intent]) {
      if (button === "THUMBSTICKCLICK") {
        if (hand !== "RIGHT") taken.add("LeftThumbstickClick");
        if (hand !== "LEFT") taken.add("RightThumbstickClick");
      }
      if (hand === "LEFT") continue;
      if (button === "PRIMARY") taken.add("RightPrimary");
      if (button === "SECONDARY") taken.add("RightSecondary");
    }
  }
  return [...taken];
}

// Each key binding on one of the app's own desktop keys, which would do the app's action as well as the scheme's.
export function appKeyBindings(
  scheme: ControlScheme,
  leftStickBlocked = false,
): { key: string; binding: string; appUse: string }[] {
  const bindings = [
    ...CONTROL_AXES.flatMap((axis) =>
      [...scheme.keyAxes[axis].less, ...scheme.keyAxes[axis].more].map((key) => ({ key, binding: axis })),
    ),
    ...CONTROL_BUTTONS.flatMap((button) => scheme.keyButtons[button].map((key) => ({ key, binding: button }))),
  ];
  return bindings.flatMap(({ key, binding }) => {
    if (leftStickBlocked && WALK_KEYS.has(key)) return [];
    const appUse = Object.hasOwn(APP_DESKTOP_KEYS, key) ? APP_DESKTOP_KEYS[key] : undefined;
    return appUse === undefined ? [] : [{ key, binding, appUse }];
  });
}

// A scheme with some bindings changed; each part named replaces only the entries it names.
export function rebindControls(scheme: ControlScheme, changes: ControlRebinding): ControlScheme {
  return {
    sticks: { ...scheme.sticks, ...changes.sticks },
    triggers: { ...scheme.triggers, ...changes.triggers },
    buttons: { ...scheme.buttons, ...changes.buttons },
    keyAxes: { ...scheme.keyAxes, ...changes.keyAxes },
    keyButtons: { ...scheme.keyButtons, ...changes.keyButtons },
    deadZone: changes.deadZone ?? scheme.deadZone,
    stepsPerUnit: changes.stepsPerUnit ?? scheme.stepsPerUnit,
  };
}
