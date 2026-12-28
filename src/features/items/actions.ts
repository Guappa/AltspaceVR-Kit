import { errorCode } from "../../sdk/errors.ts";
import { TEXT } from "../../text.ts";
import { type ItemChange, type ItemRefusal, type ItemsResult, itemsAfter, type Refused } from "./changes.ts";
import { entryOf, type Holdings, type ItemRules } from "./holdings.ts";

export interface ItemAsk {
  by: string;
  // the app's word that the world's owner asks
  owner: boolean;
  // what the player's page sent along; check it, as a changed page sends what it likes
  details: Readonly<Record<string, unknown>>;
  holdings: Holdings;
  // milliseconds on the clock of whoever keeps the items
  now: number;
}

// runs on the asking page and again where the items are kept, so it works from the ask alone and changes nothing itself
export type ItemAction = (ask: ItemAsk) => readonly ItemChange[] | { refuse: string };
export type ItemActions = Readonly<Record<string, ItemAction>>;

export interface ItemsOptions {
  rules: ItemRules;
  // everything players may do with items, by name; a page can ask for nothing else
  actions: ItemActions;
  // what is held before anyone does anything, and after reset()
  starts?: Holdings;
}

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
      refusal: ItemRefusal | "notAllowed" | "tooMuch" | "notHost" | "notReady" | "ownerUnknown" | "watchOnly";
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

export function outcomeOf({ rules, actions }: ItemsOptions, action: string, ask: ItemAsk): ItemsResult | Refused<"notAllowed"> {
  const rule = entryOf(actions, action);
  if (!rule) return { ok: false, refusal: "badRequest", explanation: TEXT.items.unknownAction(action) };
  try {
    const wanted = rule(ask);
    return "refuse" in wanted
      ? { ok: false, refusal: "notAllowed", explanation: wanted.refuse }
      : itemsAfter(rules, ask.holdings, wanted);
  } catch (error) {
    // the host may run it on newer holdings than its writer thought of, and the player still needs an answer
    console.warn(TEXT.items.actionFailed(action, errorCode(error)));
    return { ok: false, refusal: "notAllowed", explanation: TEXT.items.turnedDown };
  }
}

const isLimit = (value: number | undefined): boolean => value === undefined || (Number.isSafeInteger(value) && value > 0);

export function checkRules({ kinds, containers }: ItemRules): void {
  const limits: [what: string, value: number | undefined][] = [
    ...Object.entries(kinds).map(([name, { most }]): [string, number | undefined] => [`${name}'s most`, most]),
    ...Object.entries(containers).flatMap(([name, { slots, mostOf = {} }]): [string, number | undefined][] => [
      [`${name}'s slots`, slots],
      ...Object.entries(mostOf).map(([kind, most]): [string, number] => [`${name}'s mostOf ${kind}`, most]),
    ]),
  ];
  const problems = limits
    .filter(([, value]) => !isLimit(value))
    .map(([what, value]) => TEXT.items.badNumber(what, String(value)));
  if (problems.length > 0) throw new Error(TEXT.items.badRules(problems));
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
