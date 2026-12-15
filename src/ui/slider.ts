import { deviceStorage } from "../sdk/deviceStorage.ts";
import { savedChoices } from "../sdk/savedChoices.ts";
import { TEXT } from "../text.ts";
import type { Tone } from "./theme.ts";

export interface SliderSpec {
  label: string;
  min: number;
  max: number;
  start: number;
  // snaps to multiples of this from `min`; 0 for none
  step?: number;
  // the read-out beside the rail, in the UI Kit's pattern (`0%` shows 0.5 as 50%)
  format?: string;
  tone?: Tone;
  // where this device keeps the player's last value, so it comes back on the next visit while `start` stays the same
  rememberAs?: string;
  change(value: number): void;
}

export interface Slider {
  set(value: number): void;
}

// The UI Kit's slider keeps a drag that strays off the rail and draws its read-out; `change` hears the starting value too.
export function slider(panel: BS.UIPanel, parent: BS.UIElement, spec: SliderSpec): Slider {
  const inRange = (value: unknown): value is number =>
    typeof value === "number" && Number.isFinite(value) && value >= spec.min && value <= spec.max;
  const saved = spec.rememberAs
    ? savedChoices({
        key: `world-kit slider ${spec.rememberAs}`,
        defaults: { value: spec.start },
        storage: deviceStorage((reason) => console.warn(TEXT.ui.notRemembered(spec.label, reason))),
        unversioned: (value) => (inRange(value) ? { value } : {}),
      })
    : null;
  const remembered = saved?.chosen().value;
  let current = inRange(remembered) ? remembered : spec.start;
  const made = new BS.UIKitSlider(panel, parent);
  made.SetStyles({ width: "100%" });
  made.label = spec.label;
  made.minValue = spec.min;
  made.maxValue = spec.max;
  if (spec.step) made.step = spec.step;
  made.showValue = true;
  if (spec.format) made.valueFormat = spec.format;
  if (spec.tone) made.tone = spec.tone;
  made.value = current;
  made.OnChange((event) => {
    if (!inRange(event.value) || event.value === current) return;
    current = event.value;
    saved?.choose({ value: current });
    spec.change(current);
  });
  spec.change(current);
  return {
    set(value) {
      if (value === current) return;
      current = value;
      made.value = value;
    },
  };
}
