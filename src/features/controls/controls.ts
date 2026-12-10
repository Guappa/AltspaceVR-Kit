import { TEXT } from "../../text.ts";
import { type ControlEvent, createIntentMapper, type InputNames } from "./mapper.ts";
import {
  CONTROL_SCHEMES,
  type ControlIntents,
  type ControlScheme,
  type ControlSchemeName,
  DEFAULT_CONTROL_SCHEME,
} from "./schemes.ts";

export interface ControlOptions {
  // a scheme by name, or one built with rebindControls
  scheme?: ControlSchemeName | ControlScheme;
  onChange(intents: ControlIntents): void;
  // the app's numbers for each name; read from BS once the app has loaded unless given
  names?: InputNames;
}

export interface Controls {
  current(): ControlIntents;
  dispose(): void;
}

export type ControlScene = Pick<BS.Scene, "On" | "Off">;

export function inputNamesOf(sdk: typeof BS): InputNames {
  return {
    key: (name) => sdk.KeyCode[name],
    button: (name) => sdk.ButtonType[name],
    hand: (name) => sdk.HandSide[name],
  };
}

// The local player's controller and keyboard input as named intents, told to `onChange` only when one changes.
export function watchControls(
  scene: ControlScene,
  { scheme = DEFAULT_CONTROL_SCHEME, onChange, names }: ControlOptions,
): Controls {
  const chosen = typeof scheme === "string" ? CONTROL_SCHEMES[scheme] : scheme;
  const mapper = createIntentMapper(chosen, names ?? inputNamesOf(BS));
  for (const { kind, name } of mapper.unknown) console.warn(TEXT.controls.unknownName(kind, name));
  const feed = (event: ControlEvent): void => {
    const changed = mapper.input(event);
    if (changed) onChange(changed);
  };
  const handlers = {
    "key-press": (event: CustomEvent<BS.KeyDetail>) => feed({ kind: "key", key: event.detail.key, down: true }),
    "key-release": (event: CustomEvent<BS.KeyDetail>) => feed({ kind: "key", key: event.detail.key, down: false }),
    "button-pressed": (event: CustomEvent<BS.ButtonDetail>) => feed({ kind: "button", ...event.detail, down: true }),
    "button-released": (event: CustomEvent<BS.ButtonDetail>) => feed({ kind: "button", ...event.detail, down: false }),
    "controller-axis-update": (event: CustomEvent<BS.StickDetail>) => feed({ kind: "stick", ...event.detail }),
    "trigger-axis-update": (event: CustomEvent<BS.TriggerDetail>) => feed({ kind: "trigger", ...event.detail }),
  };
  scene.On("key-press", handlers["key-press"]);
  scene.On("key-release", handlers["key-release"]);
  scene.On("button-pressed", handlers["button-pressed"]);
  scene.On("button-released", handlers["button-released"]);
  scene.On("controller-axis-update", handlers["controller-axis-update"]);
  scene.On("trigger-axis-update", handlers["trigger-axis-update"]);
  return {
    current: mapper.current,
    dispose() {
      for (const [event, handler] of Object.entries(handlers)) scene.Off(event, handler as (event: never) => void);
    },
  };
}
