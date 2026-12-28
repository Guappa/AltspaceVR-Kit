import { MATH_TEXT } from "../messages.ts";
import { type ItemsOptions, itemRulesProblems } from "./actions.ts";
import { entryOf } from "./holdings.ts";

// the holder this page's player goes by where only they are kept, the same in every visit, so a save fits the next one
export const OWN_HOLDER = "me";
// the most asks one request to the server carries
export const MOST_ASKS_AT_ONCE = 20;

// Items a world's server keeps, written once for the server and the page, which both run it.
export interface ServerKept extends ItemsOptions {
  // holders of the world's own that every player reads and acts on, such as a shop's stock
  shared?: readonly string[];
  // for each action between two players, which of its details names the other one's account
  partners?: Readonly<Record<string, string>>;
}

export const sharedHolders = ({ shared = [] }: ServerKept): readonly string[] => shared;

export const partnerDetail = ({ partners }: ServerKept, action: string): string | undefined => entryOf(partners, action);

export function serverKeptProblems(kept: ServerKept): string[] {
  const { rules, actions, starts = {}, partners = {} } = kept;
  const holders = [OWN_HOLDER, ...sharedHolders(kept)];
  return [
    ...itemRulesProblems(rules),
    ...(new Set(holders).size < holders.length || holders.includes("") ? [MATH_TEXT.items.badShared] : []),
    ...Object.keys(starts)
      .filter((holder) => !holders.includes(holder))
      .map(MATH_TEXT.items.startsForNobody),
    ...Object.keys(partners)
      .filter((action) => !Object.hasOwn(actions, action))
      .map(MATH_TEXT.items.partnerWithoutAction),
  ];
}
