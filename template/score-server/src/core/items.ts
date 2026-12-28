import { type ItemsOptions, outcomeOf } from "../kit/math/items/actions.ts";
import { entryOf, type Holdings, packHoldings } from "../kit/math/items/holdings.ts";
import { MOST_ASKS_AT_ONCE, OWN_HOLDER, partnerDetail, type ServerKept, serverKeptProblems, sharedHolders } from "../kit/math/items/serverKept.ts";
import { MATH_TEXT } from "../kit/math/messages.ts";
import { jsonBytes, sameStoredValue } from "../kit/math/plainData.ts";
import type { Held, ItemStore, ServedVisit } from "./itemStore.ts";
import { type ItemAskRequest, SLOT } from "./requests.ts";

export type ItemDefinitions = Readonly<Record<string, ServerKept>>;

// the most one holder may have, as JSON, so no account fills the server
export const MOST_HELD_BYTES = 64 * 1024;
// page loads remembered a player; a copy of an ask from before these is long past
const MOST_VISITS = 8;
const EXPLANATION_CHARACTERS = 300;

const TOO_MUCH = "The server can't keep more of these. Use up or clear some and try again.";
const NO_PARTNER = "They can't take part: they haven't been here to get things of their own yet.";

const heldBytes = (held: Held): number => jsonBytes(packHoldings({ [OWN_HOLDER]: held }));

export function itemsProblem(definitions: ItemDefinitions): string | null {
  for (const [name, kept] of Object.entries(definitions)) {
    if (!SLOT.test(name)) return `the items "${name}" need a name of letters, digits, _ and -, 40 at most`;
    const [problem] = serverKeptProblems(kept);
    if (problem) return `the items "${name}" have a problem: ${problem.replace(/\.$/, "")}`;
    const heavy = Object.entries(kept.starts ?? {}).find(([, held]) => heldBytes(held) > MOST_HELD_BYTES);
    if (heavy) return `the items "${name}" start "${heavy[0]}" with more than the ${MOST_HELD_BYTES} bytes one holder may have`;
  }
  return null;
}

export interface ItemsSetup {
  name: string;
  kept: ServerKept;
  store: ItemStore;
}

export interface ItemsAsker {
  player: string;
  owner: boolean;
  visit: string;
  // asks up to this one are answered or given up by the page
  settled: number;
  asks: readonly ItemAskRequest[];
}

export interface ItemsServed {
  // the player's own things and the shared holders', and nobody else's
  held: Holdings;
  turnedDown: ServedVisit["turnedDown"];
}

type Outcome = { ok: true; holdings: Holdings } | { ok: false; explanation: string };

const turnedDown = (explanation: string): Outcome => ({ ok: false, explanation });
const heldBy = (holdings: Holdings, holder: string): Held => entryOf(holdings, holder) ?? {};
const only = (holdings: Holdings, holders: readonly string[]): Holdings =>
  Object.fromEntries(holders.map((holder) => [holder, heldBy(holdings, holder)]));

function doneFor(options: ItemsOptions, reach: Holdings, { action, details }: ItemAskRequest, owner: boolean, now: number): Outcome {
  const result = outcomeOf(options, action, { by: OWN_HOLDER, owner, details, holdings: reach, now });
  if (!result.ok) return result;
  if (Object.keys(result.holdings).some((holder) => !Object.hasOwn(reach, holder))) return turnedDown(MATH_TEXT.items.outOfReach(action));
  const holders = Object.keys(reach);
  const isTooMuch = holders.some((holder) => {
    const bytes = heldBytes(heldBy(result.holdings, holder));
    return bytes > MOST_HELD_BYTES && bytes > heldBytes(heldBy(reach, holder));
  });
  return isTooMuch ? turnedDown(TOO_MUCH) : { ok: true, holdings: only(result.holdings, holders) };
}

// Does a page's asks in order, each once, and keeps what they lead to in one write; nothing here awaits, so no two players' asks mix.
export function serveItems({ name, kept, store }: ItemsSetup, asker: ItemsAsker, now: number): ItemsServed {
  const { player, owner, visit, settled, asks } = asker;
  const shared = sharedHolders(kept);
  const visible = [OWN_HOLDER, ...shared];
  const known = store.player(name, player);
  const startOf = (holder: string): Held => heldBy(kept.starts ?? {}, holder);
  const before: Record<string, Held> = Object.fromEntries([
    [OWN_HOLDER, known?.held ?? startOf(OWN_HOLDER)],
    ...shared.map((holder) => [holder, store.shared(name, holder) ?? startOf(holder)]),
  ]);
  let holdings: Holdings = before;

  const partnerOf = ({ action, details }: ItemAskRequest): string | null | undefined => {
    const detail = partnerDetail(kept, action);
    if (detail === undefined) return undefined;
    const partner = details[detail];
    if (typeof partner !== "string" || partner === player || visible.includes(partner)) return null;
    if (Object.hasOwn(before, partner)) return partner;
    const theirs = store.player(name, partner);
    if (!theirs) return null;
    before[partner] = theirs.held;
    holdings = { ...holdings, [partner]: theirs.held };
    return partner;
  };
  const serve = (ask: ItemAskRequest): string | null => {
    const partner = partnerOf(ask);
    if (partner === null) return NO_PARTNER;
    const result = doneFor(kept, only(holdings, partner === undefined ? visible : [...visible, partner]), ask, owner, now);
    if (!result.ok) return result.explanation;
    holdings = { ...holdings, ...result.holdings };
    return null;
  };

  const last = known?.served.find((entry) => entry.visit === visit);
  const served = Math.max(last?.number ?? 0, settled);
  const refusals = (last?.turnedDown ?? []).filter(([number]) => number > settled);
  for (const ask of asks) {
    if (ask.number <= served) continue;
    const explanation = serve(ask);
    if (explanation !== null) refusals.push([ask.number, explanation.slice(0, EXPLANATION_CHARACTERS)]);
  }
  // one request's worth: a page asks again only for the asks of its last request
  const turnedDownLast = refusals.slice(-MOST_ASKS_AT_ONCE);
  const number = Math.max(served, asks.at(-1)?.number ?? 0);
  const isNews = known === null || number > (last?.number ?? 0);
  if (isNews) {
    const hasChanged = (holder: string): boolean => !sameStoredValue(holdings[holder], before[holder]);
    const partners = Object.keys(before).filter((holder) => !visible.includes(holder) && hasChanged(holder));
    const others = (known?.served ?? []).filter((entry) => entry.visit !== visit);
    store.keep(name, {
      player,
      served: [...others, { visit, number, turnedDown: turnedDownLast }].slice(-MOST_VISITS),
      players: [
        ...(known === null || hasChanged(OWN_HOLDER) ? [{ holder: player, held: heldBy(holdings, OWN_HOLDER) }] : []),
        ...partners.map((holder) => ({ holder, held: heldBy(holdings, holder) })),
      ],
      shared: shared.filter(hasChanged).map((holder) => ({ holder, held: heldBy(holdings, holder) })),
    });
  }
  return { held: only(holdings, visible), turnedDown: turnedDownLast };
}
