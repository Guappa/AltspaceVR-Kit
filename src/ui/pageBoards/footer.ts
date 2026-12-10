import type { MenuAction } from "../menu.ts";
import { boardElement, boardHidden, boardText } from "./dom.ts";
import { pageButton } from "./offer.ts";
import type { MeasurePageText, PageTextStyle } from "./textFit.ts";

export function pageFooter(
  measure: MeasurePageText,
  style: PageTextStyle,
  slots: readonly { action: string; variant: MenuAction["variant"]; className?: string }[],
): { root: HTMLElement; set(note: string | null, actions: readonly MenuAction[]): void; press(action: string): void } {
  const root = boardElement("foot");
  const note = boardElement("note");
  root.append(note);
  const controls = slots.map((slot) => {
    const element = boardElement(`btn ${slot.className ?? slot.variant}`);
    element.dataset.act = slot.action;
    root.append(element);
    return { element, label: pageButton(element, measure, style) };
  });
  // actions carry no name, so the n-th slot of a variant takes the n-th action of that variant
  const actionFor = (actions: readonly MenuAction[], slotIndex: number): MenuAction | undefined => {
    const variant = slots[slotIndex]?.variant;
    const rank = slots.slice(0, slotIndex).filter((slot) => slot.variant === variant).length;
    return actions.filter((action) => action.variant === variant)[rank];
  };
  let latest: readonly MenuAction[] = [];
  return {
    root,
    set(words, actions) {
      latest = actions;
      boardText(note, words ?? "");
      for (const [index, control] of controls.entries()) {
        const action = actionFor(actions, index);
        boardHidden(control.element, !action);
        if (action) control.label(action.label());
      }
    },
    press(name) {
      const action = actionFor(
        latest,
        slots.findIndex((slot) => slot.action === name),
      );
      if (action?.label().open) action.press();
    },
  };
}
