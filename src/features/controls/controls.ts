import { CAPABILITIES } from "../../sdk/capabilities.ts";
import { TEXT } from "../../text.ts";
import { type ControlEvent, createIntentMapper, type InputNames } from "./mapper.ts";
import {
  type ControlIntents,
  type ControlScheme,
  type ControlSchemeName,
  DEFAULT_CONTROL_SCHEME,
  resolveScheme,
} from "./schemes.ts";

export interface ControlOptions {
  // a scheme by name, or one built with rebindControls
  scheme?: ControlSchemeName | ControlScheme;
  onChange(intents: ControlIntents): void;
  // the app's numbers for each name; read from BS once the app has loaded unless given
  names?: InputNames;
  // keyboard: only the desktop keys, for a mount whose drive graph reads the VR controller itself
  devices?: "all" | "keyboard";
  // the page blocks the app's left stick, as a ride does, which frees the walk keys W, A, S and D to drive with
  leftStickBlocked?: boolean;
}

export interface Controls {
  current(): ControlIntents;
  dispose(): void;
}

export type ControlScene = Pick<BS.Scene, "On" | "Off">;

// an older app may lack any of the three, and then every name of that kind is simply unknown
export function inputNamesOf(sdk: Partial<Pick<typeof BS, "KeyCode" | "ButtonType" | "HandSide">>): InputNames {
  return {
    key: (name) => sdk.KeyCode?.[name],
    button: (name) => sdk.ButtonType?.[name],
    hand: (name) => sdk.HandSide?.[name],
  };
}

const missingInputNames = (sdk: Partial<typeof BS>): string[] =>
  CAPABILITIES.inputNames.filter((path) => {
    const [owner = "", member = ""] = path.split(".");
    return Reflect.get(Reflect.get(sdk, owner) ?? {}, member) === undefined;
  });

// the app's names, or with them missing one warning for the capability rather than one for every binding of that kind
function appInputNames(): { names: InputNames; warned: boolean } {
  const missing = missingInputNames(BS);
  if (missing.length > 0) console.warn(TEXT.capabilities.missing("inputNames", missing, TEXT.capabilities.without.inputNames));
  return { names: inputNamesOf(BS), warned: missing.length > 0 };
}

// The local player's controller and keyboard input as named intents, told to `onChange` only when one changes.
export function watchControls(
  scene: ControlScene,
  { scheme = DEFAULT_CONTROL_SCHEME, onChange, names, devices = "all", leftStickBlocked = false }: ControlOptions,
): Controls {
  const app = names ? { names, warned: false } : appInputNames();
  const mapper = createIntentMapper(resolveScheme(scheme), app.names, leftStickBlocked);
  if (!app.warned) for (const { kind, name } of mapper.unknown) console.warn(TEXT.controls.unknownName(kind, name));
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
  if (devices === "all") {
    scene.On("button-pressed", handlers["button-pressed"]);
    scene.On("button-released", handlers["button-released"]);
    scene.On("controller-axis-update", handlers["controller-axis-update"]);
    scene.On("trigger-axis-update", handlers["trigger-axis-update"]);
  }
  return {
    current: mapper.current,
    dispose() {
      for (const [event, handler] of Object.entries(handlers)) scene.Off(event, handler as (event: never) => void);
    },
  };
}
