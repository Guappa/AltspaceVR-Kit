import { errorCode } from "../sdk/errors.ts";
import { TEXT } from "../text.ts";

// the app offers a world this many buttons on each player's radial menu
const SLOTS = [1, 2] as const;

export interface RadialOptionSpec {
  // up to 32 characters of plain text, the most the app shows
  label: string;
  // a toggle stays on or off between presses and `press` hears which; a button hears false
  toggle?: { on: boolean };
  // shown only on the world owner's page, once the app's role token says so
  ownerOnly?: boolean;
  press(on: boolean): void;
}

export interface RadialOption {
  // for an option that applies only some of the time; it keeps its slot while hidden
  show(shown: boolean): void;
}

export interface RadialMenu {
  add(spec: RadialOptionSpec): RadialOption;
}

// Slots go out in the order options are added, so two never ask for the same one (the app would show only the later).
export function radialMenu(owner: Promise<boolean>): RadialMenu {
  const taken: string[] = [];
  return {
    add(spec) {
      const slot = SLOTS[taken.length];
      if (slot === undefined) throw new Error(TEXT.ui.radialFull(spec.label, taken, SLOTS.length));
      taken.push(spec.label);
      let wanted = true;
      const failed = (error: unknown): null => {
        console.warn(TEXT.ui.radialFailed(spec.label, errorCode(error)));
        return null;
      };
      const holder = (async (): Promise<BS.GameObject | null> => {
        if (spec.ownerOnly && !(await owner)) return null;
        const made = new BS.GameObject(`Radial option ${slot}`);
        const isToggle = spec.toggle !== undefined;
        await made.AddComponent(new BS.WorldOption({ slot, label: spec.label, isToggle, isOn: spec.toggle?.on ?? false }));
        made.On("world-option", (event) => spec.press(event.detail.isOn));
        if (!wanted) await made.SetActive(false);
        return made;
      })().catch(failed);
      return {
        show(shown) {
          if (shown === wanted) return;
          wanted = shown;
          // the button is on the radial menu exactly while its object is active
          void holder.then((made) => made?.SetActive(shown)).catch(failed);
        },
      };
    },
  };
}
