import { isNumber } from "../math/readers.ts";
import { type DeviceStorage, deviceStorage } from "../sdk/deviceStorage.ts";
import { errorCode } from "../sdk/errors.ts";
import { savedChoices } from "../sdk/savedChoices.ts";
import { TEXT } from "../text.ts";

// A player's own comfort choices, kept on their device: what the world itself turns, flashes or shakes follows them.
export interface ComfortChoices {
  // how the world turns this player when it does (a mount, a ride's view), never the app's own stick turning
  turning: "snap" | "smooth";
  snapDegrees: number;
  // flicker, strobes and flashes held to a steady light
  reducedFlashing: boolean;
  // camera shake, bobbing and sway left out
  reducedMotion: boolean;
}

export interface ComfortSettings {
  current(): ComfortChoices;
  change(choices: Partial<ComfortChoices>): void;
  // told at once with the current choices, then on every change; the returned function stops it
  watch(listener: (choices: ComfortChoices) => void): () => void;
}

export interface ComfortOptions {
  defaults?: ComfortChoices;
  // the settings version at which the world reset a choice whose default stayed the same but whose meaning changed
  resetAt?: Partial<Record<keyof ComfortChoices, number>>;
  storage?: DeviceStorage;
}

export const COMFORT_DEFAULTS: ComfortChoices = {
  turning: "smooth",
  snapDegrees: 30,
  reducedFlashing: false,
  reducedMotion: false,
};

export const COMFORT_STORAGE_KEY = "altspacevr-kit.comfort";

// past half a turn a snap turns the other way round, and below a degree it is no turn at all
const SNAP_DEGREES = { least: 1, most: 180 };

// a value saved by another build, or edited by hand, keeps only the fields that still read right
function readChoices(saved: unknown, defaults: ComfortChoices): Readonly<ComfortChoices> {
  const fields = typeof saved === "object" && saved !== null ? (saved as Record<string, unknown>) : {};
  return Object.freeze({
    turning: fields.turning === "snap" || fields.turning === "smooth" ? fields.turning : defaults.turning,
    snapDegrees: isNumber(fields.snapDegrees)
      ? Math.min(SNAP_DEGREES.most, Math.max(SNAP_DEGREES.least, fields.snapDegrees))
      : defaults.snapDegrees,
    reducedFlashing: typeof fields.reducedFlashing === "boolean" ? fields.reducedFlashing : defaults.reducedFlashing,
    reducedMotion: typeof fields.reducedMotion === "boolean" ? fields.reducedMotion : defaults.reducedMotion,
  });
}

function tell(listener: (choices: ComfortChoices) => void, choices: ComfortChoices): void {
  try {
    listener(choices);
  } catch (error) {
    console.warn(TEXT.comfort.watcherFailed(errorCode(error)));
  }
}

export function comfortSettings(options: ComfortOptions = {}): ComfortSettings {
  const defaults = options.defaults ?? COMFORT_DEFAULTS;
  const saved = savedChoices({
    key: COMFORT_STORAGE_KEY,
    defaults,
    resetAt: options.resetAt,
    unversioned: (saved) => readChoices(saved, defaults),
    storage: options.storage ?? deviceStorage((reason) => console.warn(TEXT.ui.notRemembered(TEXT.comfort.label, reason))),
  });
  let choices = readChoices(saved.chosen(), defaults);
  const listeners = new Set<(choices: ComfortChoices) => void>();
  return {
    current: () => choices,
    change(changed) {
      choices = readChoices({ ...choices, ...changed }, choices);
      saved.choose(Object.fromEntries(Object.keys(changed).map((field) => [field, choices[field as keyof ComfortChoices]])));
      for (const listener of listeners) tell(listener, choices);
    },
    watch(listener) {
      listeners.add(listener);
      listener(choices);
      return () => listeners.delete(listener);
    },
  };
}
