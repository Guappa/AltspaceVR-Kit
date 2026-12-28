import { DETAILS_BYTES, type ItemsOptions, itemRulesProblems } from "../../math/items/actions.ts";
import type { ItemChange, ItemRefusal } from "../../math/items/changes.ts";
import type { Holdings } from "../../math/items/holdings.ts";
import { MATH_TEXT } from "../../math/messages.ts";
import { jsonBytes } from "../../math/plainData.ts";
import { errorCode } from "../../sdk/errors.ts";
import { TEXT } from "../../text.ts";

export interface ItemEvent {
  by: string;
  action: string;
  details: Readonly<Record<string, unknown>>;
  // why it was turned down after all, told only to the player who asked; null when it was done
  refused: string | null;
}

export type ItemsAnswer =
  | { sent: true }
  | {
      sent: false;
      refusal: ItemRefusal | "notAllowed" | "tooMuch" | "notKeptHere" | "notReady" | "ownerUnknown" | "watchOnly";
      explanation: string;
    };
export type HoldingsListener = (holdings: Holdings, previous: Holdings | null) => void;

export interface Items {
  // asks for an action by name; the answer is this page's own check, at once
  act(action: string, details?: Record<string, unknown>): ItemsAnswer;
  // what everyone holds, this player's own actions on their way included
  holdings(): Holdings;
  // changes outside any action, such as a round's starting kit; only where the items are kept
  change(changes: readonly ItemChange[]): ItemsAnswer;
  // everything back as it starts; only where the items are kept, false elsewhere
  reset(): boolean;
  // tells the listener what is held at once, then on every change
  subscribe(listener: HoldingsListener): () => void;
  // tells the listener of each action once it is done, for the world to spawn, attach, heal or play a sound
  onAction(listener: (event: ItemEvent) => void): () => void;
  dispose(): void;
}

export const refuse = (
  refusal: Extract<ItemsAnswer, { sent: false }>["refusal"],
  explanation: string,
): Extract<ItemsAnswer, { sent: false }> => ({ sent: false, refusal, explanation });

export function checkRules({ rules }: ItemsOptions): void {
  const problems = itemRulesProblems(rules);
  if (problems.length > 0) throw new Error(TEXT.items.badRules(problems));
}

type Details = Record<string, unknown>;

// The details as the keeper will read them, or why they can't be sent.
export function sendable(action: string, details: Details): { ok: true; details: Details } | { ok: false; explanation: string } {
  const bytes = jsonBytes(details);
  if (bytes > DETAILS_BYTES) return { ok: false, explanation: MATH_TEXT.items.detailsTooLong(action, bytes, DETAILS_BYTES) };
  return { ok: true, details: JSON.parse(JSON.stringify(details)) as Details };
}

export interface Listeners<Heard extends unknown[]> {
  add(listener: (...heard: Heard) => void): () => void;
  tell(...heard: Heard): void;
  clear(): void;
}

export function listenersOf<Heard extends unknown[]>(): Listeners<Heard> {
  const listeners = new Map<object, (...heard: Heard) => void>();
  let untold: Heard[] = [];
  const tellAll = (heard: Heard): void => {
    for (const listener of [...listeners.values()]) {
      try {
        listener(...heard);
      } catch (error) {
        // one menu's fault mustn't keep the rest, or the host, from hearing
        console.warn(TEXT.items.listenerFailed(errorCode(error)));
      }
    }
  };
  return {
    add(listener) {
      const subscription = {};
      listeners.set(subscription, listener);
      return () => {
        listeners.delete(subscription);
      };
    },
    // what a listener causes waits until everyone has heard this, so no listener hears the newer news first
    tell(...heard) {
      untold.push(heard);
      if (untold.length > 1) return;
      for (let index = 0; index < untold.length; index += 1) tellAll(untold[index]!);
      untold = [];
    },
    clear: () => listeners.clear(),
  };
}
