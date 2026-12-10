import { isNumber } from "../math/readers.ts";
import { type DeviceStorage, deviceStorage } from "../sdk/deviceStorage.ts";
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

export const COMFORT_DEFAULTS: ComfortChoices = {
  turning: "smooth",
  snapDegrees: 30,
  reducedFlashing: false,
  reducedMotion: false,
};

export const COMFORT_STORAGE_KEY = "altspacevr-kit.comfort";

// a value saved by another build, or edited by hand, keeps only the fields that still read right
function readChoices(saved: unknown, defaults: ComfortChoices): ComfortChoices {
  const fields = typeof saved === "object" && saved !== null ? (saved as Record<string, unknown>) : {};
  return {
    turning: fields.turning === "snap" || fields.turning === "smooth" ? fields.turning : defaults.turning,
    snapDegrees: isNumber(fields.snapDegrees) && fields.snapDegrees > 0 ? fields.snapDegrees : defaults.snapDegrees,
    reducedFlashing: typeof fields.reducedFlashing === "boolean" ? fields.reducedFlashing : defaults.reducedFlashing,
    reducedMotion: typeof fields.reducedMotion === "boolean" ? fields.reducedMotion : defaults.reducedMotion,
  };
}

export function comfortSettings(
  defaults: ComfortChoices = COMFORT_DEFAULTS,
  storage: DeviceStorage = deviceStorage((reason) => console.warn(TEXT.ui.notRemembered(TEXT.comfort.label, reason))),
): ComfortSettings {
  let choices = readChoices(storage.read(COMFORT_STORAGE_KEY), defaults);
  const listeners = new Set<(choices: ComfortChoices) => void>();
  return {
    current: () => choices,
    change(changed) {
      choices = readChoices({ ...choices, ...changed }, choices);
      storage.write(COMFORT_STORAGE_KEY, choices);
      for (const listener of listeners) listener(choices);
    },
    watch(listener) {
      listeners.add(listener);
      listener(choices);
      return () => listeners.delete(listener);
    },
  };
}
