import { MATH_TEXT } from "../messages.ts";
import { isCount } from "../readers.ts";
import {
  containerOf,
  countOf,
  entryOf,
  type Holdings,
  type ItemPlace,
  type ItemRules,
  type ItemStack,
  kindOf,
  sharesSlot,
  type Slots,
  slotsOf,
  stackAt,
  withSlots,
} from "./holdings.ts";

// Which items: those in one slot, or a number of a kind wherever they lie. A count left out means all of them.
export type ItemPick = { slot: number; count?: number } | { kind: string; count?: number };

export type ItemChange =
  | { do: "add"; to: ItemPlace; toSlot?: number; kind: string; count: number; data?: unknown }
  | ({ do: "take"; from: ItemPlace } & ItemPick)
  | ({ do: "move"; from: ItemPlace; to: ItemPlace; toSlot?: number } & ItemPick)
  // two slots trade what they hold; one of them may be empty
  | { do: "swap"; from: ItemPlace; slot: number; to: ItemPlace; toSlot: number }
  // everything in a container, or everything a holder has when no container is named; nothing to move is fine
  | { do: "moveAll"; from: { holder: string; container?: string }; to: ItemPlace }
  // new data for the whole stack in a slot
  | { do: "alter"; at: ItemPlace; slot: number; data: unknown };

export type ItemRefusal = "full" | "atLimit" | "notAccepted" | "notEnough" | "nothingThere" | "badRequest";
export interface Refused<Refusal extends string> {
  ok: false;
  refusal: Refusal;
  explanation: string;
}
export type ItemsResult = { ok: true; holdings: Holdings } | Refused<ItemRefusal>;
type Taken = { ok: true; holdings: Holdings; taken: readonly ItemStack[] } | Refused<ItemRefusal>;

// a container without a number of slots still ends somewhere, so a slip in a count can't fill the page's memory
const SLOTS_WITHOUT_LIMIT = 1000;

const refused = (refusal: Exclude<ItemRefusal, "badRequest">): Refused<ItemRefusal> => ({
  ok: false,
  refusal,
  explanation: MATH_TEXT.items.refusals[refusal],
});
const badRequest = (explanation: string): Refused<ItemRefusal> => ({ ok: false, refusal: "badRequest", explanation });

const mostPerSlot = (rules: ItemRules, kind: string): number => kindOf(rules, kind)?.most ?? Number.MAX_SAFE_INTEGER;
const slotCount = (rules: ItemRules, { container }: ItemPlace): number =>
  containerOf(rules, container)?.slots ?? SLOTS_WITHOUT_LIMIT;

function accepts(rules: ItemRules, { container }: ItemPlace, kind: string): boolean {
  const accepted = containerOf(rules, container)?.accepts;
  return !accepted || (kindOf(rules, kind)?.categories ?? []).some((category) => accepted.includes(category));
}

const leftUnderLimit = (rules: ItemRules, holdings: Holdings, place: ItemPlace, kind: string): number =>
  Math.max(
    0,
    (entryOf(containerOf(rules, place.container)?.mostOf, kind) ?? Number.MAX_SAFE_INTEGER) - countOf(holdings, place, kind),
  );

const roomIn = (stack: ItemStack | null, added: ItemStack, most: number): number => {
  if (stack === null) return most;
  return sharesSlot(stack, added) ? Math.max(0, most - stack.count) : 0;
};

function spread(slots: Slots, added: ItemStack, most: number, size: number): Slots | null {
  const next = [...slots];
  let left = added.count;
  const fill = (index: number): void => {
    const fitting = Math.min(left, roomIn(next[index] ?? null, added, most));
    if (fitting === 0) return;
    next[index] = { ...added, count: (next[index]?.count ?? 0) + fitting };
    left -= fitting;
  };
  // stacks already begun fill up before an empty slot is used
  for (let index = 0; index < slots.length && left > 0; index += 1) if (slots[index]) fill(index);
  for (let index = 0; index < size && left > 0; index += 1) fill(index);
  return left === 0 ? Array.from(next, (stack) => stack ?? null) : null;
}

const withStack = (holdings: Holdings, place: ItemPlace, slot: number, stack: ItemStack | null): Holdings => {
  const next = [...slotsOf(holdings, place)];
  while (next.length <= slot) next.push(null);
  next[slot] = stack;
  return withSlots(holdings, place, next);
};

function put(rules: ItemRules, holdings: Holdings, place: ItemPlace, added: ItemStack, slot?: number): ItemsResult {
  if (!containerOf(rules, place.container)) return badRequest(MATH_TEXT.items.unknownContainer(place.container));
  if (!accepts(rules, place, added.kind)) return refused("notAccepted");
  if (added.count > leftUnderLimit(rules, holdings, place, added.kind)) return refused("atLimit");
  const most = mostPerSlot(rules, added.kind);
  const size = slotCount(rules, place);
  const slots = slotsOf(holdings, place);
  if (slot === undefined) {
    const filled = spread(slots, added, most, size);
    return filled ? { ok: true, holdings: withSlots(holdings, place, filled) } : refused("full");
  }
  if (!isCount(slot) || slot >= size) return badRequest(MATH_TEXT.items.unknownSlot(place.container, String(slot)));
  const there = stackAt(holdings, place, slot);
  if (added.count > roomIn(there, added, most)) return refused("full");
  return { ok: true, holdings: withStack(holdings, place, slot, { ...added, count: (there?.count ?? 0) + added.count }) };
}

function putAll(
  rules: ItemRules,
  holdings: Holdings,
  place: ItemPlace,
  stacks: readonly ItemStack[],
  slot?: number,
): ItemsResult {
  let result: ItemsResult = { ok: true, holdings };
  for (const stack of stacks) {
    if (!result.ok) return result;
    result = put(rules, result.holdings, place, stack, slot);
  }
  return result;
}

function takeSlot(holdings: Holdings, place: ItemPlace, slot: number, count?: number): Taken {
  const stack = stackAt(holdings, place, slot);
  if (!stack) return refused("nothingThere");
  const wanted = count ?? stack.count;
  if (wanted > stack.count) return refused("notEnough");
  const left = wanted === stack.count ? null : { ...stack, count: stack.count - wanted };
  return {
    ok: true,
    holdings: withStack(holdings, place, slot, left),
    taken: [{ ...stack, count: wanted }],
  };
}

function takeKind(holdings: Holdings, place: ItemPlace, kind: string, count?: number): Taken {
  const held = countOf(holdings, place, kind);
  if (held === 0 || (count ?? 0) > held) return refused("notEnough");
  const next = [...slotsOf(holdings, place)];
  const taken: ItemStack[] = [];
  let left = count ?? held;
  for (let index = next.length - 1; index >= 0 && left > 0; index -= 1) {
    const stack = next[index];
    if (stack?.kind !== kind) continue;
    const share = Math.min(left, stack.count);
    taken.unshift({ ...stack, count: share });
    next[index] = share === stack.count ? null : { ...stack, count: stack.count - share };
    left -= share;
  }
  return { ok: true, holdings: withSlots(holdings, place, next), taken };
}

function take(holdings: Holdings, place: ItemPlace, pick: ItemPick): Taken {
  if (pick.count !== undefined && (!isCount(pick.count) || pick.count === 0))
    return badRequest(MATH_TEXT.items.badCount(String(pick.count)));
  return "slot" in pick ? takeSlot(holdings, place, pick.slot, pick.count) : takeKind(holdings, place, pick.kind, pick.count);
}

function takeAll(
  holdings: Holdings,
  { holder, container }: { holder: string; container?: string },
): Extract<Taken, { ok: true }> {
  const containers = container === undefined ? Object.keys(entryOf(holdings, holder) ?? {}) : [container];
  const places = containers.map((name) => ({ holder, container: name }));
  return {
    ok: true,
    holdings: places.reduce((left, place) => withSlots(left, place, []), holdings),
    taken: places.flatMap((place) => slotsOf(holdings, place).filter((stack) => stack !== null)),
  };
}

function swap(rules: ItemRules, holdings: Holdings, change: Extract<ItemChange, { do: "swap" }>): ItemsResult {
  const { from, slot, to, toSlot } = change;
  const first = takeSlot(holdings, from, slot);
  const second = takeSlot(first.ok ? first.holdings : holdings, to, toSlot);
  if (!first.ok && !second.ok) return refused("nothingThere");
  let result: ItemsResult = second.ok ? second : first.ok ? first : second;
  if (first.ok && result.ok) result = putAll(rules, result.holdings, to, first.taken, toSlot);
  if (second.ok && result.ok) result = putAll(rules, result.holdings, from, second.taken, slot);
  return result;
}

// what a player sends can end up in a change, and a name that isn't text would land on another place's items
const isNamed = (place: { holder: string; container?: string } | undefined): boolean =>
  typeof place?.holder === "string" &&
  place.holder !== "" &&
  (place.container === undefined || typeof place.container === "string");
const placesOf = (change: ItemChange): { holder: string; container?: string }[] =>
  "at" in change ? [change.at] : [...("from" in change ? [change.from] : []), ...("to" in change ? [change.to] : [])];

function applied(rules: ItemRules, holdings: Holdings, change: ItemChange): ItemsResult {
  switch (change.do) {
    case "add": {
      const { to, toSlot, kind, count, data } = change;
      if (!kindOf(rules, kind)) return badRequest(MATH_TEXT.items.unknownKind(kind));
      if (!isCount(count) || count === 0) return badRequest(MATH_TEXT.items.badCount(String(count)));
      return put(rules, holdings, to, data === undefined ? { kind, count } : { kind, count, data }, toSlot);
    }
    case "take":
      return take(holdings, change.from, change);
    case "move": {
      const lifted = take(holdings, change.from, change);
      return lifted.ok ? putAll(rules, lifted.holdings, change.to, lifted.taken, change.toSlot) : lifted;
    }
    case "swap":
      return swap(rules, holdings, change);
    case "moveAll": {
      const lifted = takeAll(holdings, change.from);
      return putAll(rules, lifted.holdings, change.to, lifted.taken);
    }
    case "alter": {
      const stack = stackAt(holdings, change.at, change.slot);
      if (!stack) return refused("nothingThere");
      const { kind, count } = stack;
      const altered = change.data === undefined ? { kind, count } : { kind, count, data: change.data };
      return { ok: true, holdings: withStack(holdings, change.at, change.slot, altered) };
    }
  }
}

// What everyone holds after the changes, in order; one that can't be done undoes them all.
export function itemsAfter(rules: ItemRules, holdings: Holdings, changes: readonly ItemChange[]): ItemsResult {
  let result: ItemsResult = { ok: true, holdings };
  for (const change of changes) {
    if (!result.ok) return result;
    if (!placesOf(change).every(isNamed)) return badRequest(MATH_TEXT.items.unnamedPlace(JSON.stringify(change)));
    result = applied(rules, result.holdings, change);
  }
  return result.ok ? { ok: true, holdings: result.holdings } : result;
}

// How many more of an item the place takes, to pick up only what fits.
export function roomFor(rules: ItemRules, holdings: Holdings, place: ItemPlace, item: Pick<ItemStack, "kind" | "data">): number {
  if (!kindOf(rules, item.kind) || !containerOf(rules, place.container) || !accepts(rules, place, item.kind)) return 0;
  const most = mostPerSlot(rules, item.kind);
  const slots = slotsOf(holdings, place);
  let room = 0;
  for (let index = 0; index < slotCount(rules, place); index += 1)
    room += roomIn(slots[index] ?? null, { ...item, count: 0 }, most);
  return Math.min(room, leftUnderLimit(rules, holdings, place, item.kind));
}
