import { type ItemsOptions, outcomeOf } from "../../math/items/actions.ts";
import { itemsAfter } from "../../math/items/changes.ts";
import type { Holdings } from "../../math/items/holdings.ts";
import { OWN_HOLDER } from "../../math/items/serverKept.ts";
import {
  checkRules,
  type HoldingsListener,
  type ItemEvent,
  type Items,
  type ItemsAnswer,
  listenersOf,
  refuse,
} from "./actions.ts";

// Items only this page's player has, kept by their own page: nobody else sees them, and a save is the world's to make.
export function wireOwnItems(options: ItemsOptions): Items {
  checkRules(options);
  const starts = options.starts ?? {};
  let holdings = starts;
  const holdingsHeard = listenersOf<Parameters<HoldingsListener>>();
  const actionsHeard = listenersOf<[ItemEvent]>();
  const show = (next: Holdings): void => {
    const previous = holdings;
    holdings = next;
    holdingsHeard.tell(next, previous);
  };
  const settle = (result: ReturnType<typeof outcomeOf>): ItemsAnswer => {
    if (!result.ok) return refuse(result.refusal, result.explanation);
    show(result.holdings);
    return { sent: true };
  };
  return {
    act(action, details = {}) {
      const answer = settle(outcomeOf(options, action, { by: OWN_HOLDER, owner: false, details, holdings, now: Date.now() }));
      if (answer.sent) actionsHeard.tell({ by: OWN_HOLDER, action, details, refused: null });
      return answer;
    },
    holdings: () => holdings,
    change: (changes) => settle(itemsAfter(options.rules, holdings, changes)),
    reset() {
      show(starts);
      return true;
    },
    subscribe(listener) {
      listener(holdings, null);
      return holdingsHeard.add(listener);
    },
    onAction: actionsHeard.add,
    dispose() {
      holdingsHeard.clear();
      actionsHeard.clear();
    },
  };
}
