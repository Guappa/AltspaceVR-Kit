import { boardElement, boardText } from "./dom.ts";

export type TransportAction = "previous" | "play" | "pause" | "next";

export interface PageTransportOptions {
  actionPrefix: string;
  label: string;
  words: Readonly<Record<TransportAction, string>>;
  press(action: TransportAction): void;
}

export interface PageTransport {
  root: HTMLElement;
  set(playing: boolean, disabled?: boolean): void;
  press(action: string): boolean;
  dispose(): void;
}

export function pageTransport(options: PageTransportOptions): PageTransport {
  const root = boardElement("page-transport");
  root.setAttribute("role", "group");
  root.setAttribute("aria-label", options.label);
  let disposed = false;
  const controls = (["previous", "play", "pause", "next"] as const).map((action) => {
    const button = document.createElement("button");
    button.className = "page-transport-button";
    button.type = "button";
    button.dataset.act = `${options.actionPrefix}:${action}`;
    button.setAttribute("aria-label", options.words[action]);
    boardText(button, options.words[action]);
    root.append(button);
    const press = (): void => {
      if (!disposed && !button.disabled && !button.hidden) options.press(action);
    };
    button.onclick = press;
    return { action, button, press };
  });
  const set = (playing: boolean, disabled = false): void => {
    for (const { action, button } of controls) {
      button.hidden = (action === "play" && playing) || (action === "pause" && !playing);
      button.disabled = disabled || disposed;
    }
  };
  set(false);
  return {
    root,
    set,
    press(action) {
      const control = controls.find(({ button }) => button.dataset.act === action);
      if (!control || disposed || control.button.disabled || control.button.hidden) return false;
      control.press();
      return true;
    },
    dispose() {
      disposed = true;
      for (const { button } of controls) {
        button.onclick = null;
        button.disabled = true;
      }
    },
  };
}
