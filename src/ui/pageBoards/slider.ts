import { TEXT } from "../../text.ts";
import { boardElement, boardText } from "./dom.ts";

export interface PageSliderOptions {
  action: string;
  label: string;
  min: number;
  max: number;
  step: number;
  valueText(value: number): string;
  change(value: number): void;
}

export interface PageSlider {
  root: HTMLElement;
  input: HTMLInputElement;
  set(value: number, disabled?: boolean): void;
  press(action: string, across: number): boolean;
  dispose(): void;
}

export function pageSlider(options: PageSliderOptions): PageSlider {
  const { min, max, step } = options;
  if (![min, max, step].every(Number.isFinite) || max <= min || step <= 0) throw new Error(TEXT.pageControls.badRange);
  const root = boardElement("page-slider");
  const label = boardElement("page-slider-label");
  const output = boardElement("page-slider-value");
  const input = document.createElement("input");
  input.className = "page-slider-input";
  input.type = "range";
  input.min = String(min);
  input.max = String(max);
  input.step = String(step);
  input.dataset.act = options.action;
  input.setAttribute("aria-label", options.label);
  boardText(label, options.label);
  root.append(label);
  root.append(input);
  root.append(output);
  let disposed = false;
  const rounded = (value: number): number => Math.max(min, Math.min(max, min + Math.round((value - min) / step) * step));
  const set = (value: number, disabled = false): void => {
    const next = rounded(value);
    input.value = String(next);
    input.disabled = disabled || disposed;
    input.setAttribute("aria-valuetext", options.valueText(next));
    boardText(output, options.valueText(next));
  };
  const choose = (value: number): void => {
    if (disposed || input.disabled || !Number.isFinite(value)) return;
    const next = rounded(value);
    set(next);
    options.change(next);
  };
  input.oninput = () => choose(Number(input.value));
  set(min);
  return {
    root,
    input,
    set,
    press(action, across) {
      if (action !== options.action || disposed || input.disabled || !Number.isFinite(across)) return false;
      choose(min + Math.max(0, Math.min(1, across)) * (max - min));
      return true;
    },
    dispose() {
      disposed = true;
      input.oninput = null;
      input.disabled = true;
    },
  };
}
