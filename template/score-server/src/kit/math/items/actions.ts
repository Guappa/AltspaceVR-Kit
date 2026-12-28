import { MATH_TEXT } from "../messages.ts";
import { type ItemChange, type ItemsResult, itemsAfter, type Refused } from "./changes.ts";
import { entryOf, type Holdings, type ItemRules } from "./holdings.ts";

// what one ask may carry, wherever the items are kept
export const DETAILS_BYTES = 200;
export const ACTION_CHARACTERS = 64;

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

export function outcomeOf({ rules, actions }: ItemsOptions, action: string, ask: ItemAsk): ItemsResult | Refused<"notAllowed"> {
  const rule = entryOf(actions, action);
  if (!rule) return { ok: false, refusal: "badRequest", explanation: MATH_TEXT.items.unknownAction(action) };
  try {
    const wanted = rule(ask);
    return "refuse" in wanted
      ? { ok: false, refusal: "notAllowed", explanation: wanted.refuse }
      : itemsAfter(rules, ask.holdings, wanted);
  } catch (error) {
    // the keeper may run it on newer holdings than its writer thought of, and the player still needs an answer
    console.warn(MATH_TEXT.items.actionFailed(action, error instanceof Error ? error.message : String(error)));
    return { ok: false, refusal: "notAllowed", explanation: MATH_TEXT.items.turnedDown };
  }
}

const isLimit = (value: number | undefined): boolean => value === undefined || (Number.isSafeInteger(value) && value > 0);

// Every limit in the rules that isn't one, in words for the creator.
export function itemRulesProblems({ kinds, containers }: ItemRules): string[] {
  const limits: [what: string, value: number | undefined][] = [
    ...Object.entries(kinds).map(([name, { most }]): [string, number | undefined] => [`${name}'s most`, most]),
    ...Object.entries(containers).flatMap(([name, { slots, mostOf = {} }]): [string, number | undefined][] => [
      [`${name}'s slots`, slots],
      ...Object.entries(mostOf).map(([kind, most]): [string, number] => [`${name}'s mostOf ${kind}`, most]),
    ]),
  ];
  return limits.filter(([, value]) => !isLimit(value)).map(([what, value]) => MATH_TEXT.items.badNumber(what, String(value)));
}
