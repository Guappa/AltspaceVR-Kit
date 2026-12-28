import { isCount } from "../../math/readers.ts";
import { isPlainObject } from "../../sdk/stateKeys.ts";
import { sameStoredValue } from "../../sdk/store.ts";

export interface ItemKind {
  // how many share one slot; left out, any number
  most?: number;
  // the world's own words, for containers that take only some kinds and for its menus
  categories?: readonly string[];
  // whatever else the world wants to know of a kind: its name, picture, prefab, damage
  [detail: string]: unknown;
}

export interface ContainerRule {
  // how many slots it has; left out, as many as it needs
  slots?: number;
  // takes only kinds in one of these categories; left out, every kind
  accepts?: readonly string[];
  // the most of a kind it holds over all its slots
  mostOf?: Readonly<Record<string, number>>;
}

export interface ItemRules {
  kinds: Readonly<Record<string, ItemKind>>;
  containers: Readonly<Record<string, ContainerRule>>;
}

export interface ItemStack {
  readonly kind: string;
  readonly count: number;
  // what sets these apart from others of their kind, as plain JSON: rounds left, wear, a name. Only equal data shares a slot
  readonly data?: unknown;
}

// an empty slot between two filled ones is null, so a hotbar keeps its order
export type Slots = readonly (ItemStack | null)[];

export interface ItemPlace {
  // a player's uid, or a name of the world's own for a chest or the ground
  holder: string;
  container: string;
}

// what everyone holds: holder, then container, then slots
export type Holdings = Readonly<Record<string, Readonly<Record<string, Slots>>>>;

type PackedSlot = 0 | [kind: string, count: number, data?: unknown];
export type PackedHoldings = Record<string, Record<string, PackedSlot[]>>;

// names can come from another player's page, so an inherited property or a name that isn't text finds nothing
export const entryOf = <Value>(table: Readonly<Record<string, Value>> | undefined, name: string): Value | undefined =>
  table && typeof name === "string" && Object.hasOwn(table, name) ? table[name] : undefined;
export const kindOf = (rules: ItemRules, name: string): ItemKind | undefined => entryOf(rules.kinds, name);
export const containerOf = (rules: ItemRules, name: string): ContainerRule | undefined => entryOf(rules.containers, name);

export const slotsOf = (holdings: Holdings, { holder, container }: ItemPlace): Slots =>
  entryOf(entryOf(holdings, holder), container) ?? [];

export const stackAt = (holdings: Holdings, place: ItemPlace, slot: number): ItemStack | null =>
  isCount(slot) ? (slotsOf(holdings, place)[slot] ?? null) : null;

export const countOf = (holdings: Holdings, place: ItemPlace, kind: string): number =>
  slotsOf(holdings, place).reduce((total, stack) => total + (stack?.kind === kind ? stack.count : 0), 0);

const without = <Value>(table: Readonly<Record<string, Value>>, name: string): Record<string, Value> =>
  Object.fromEntries(Object.entries(table).filter(([key]) => key !== name));

export function withSlots(holdings: Holdings, { holder, container }: ItemPlace, slots: Slots): Holdings {
  const lastFilled = slots.reduce((last, stack, index) => (stack === null ? last : index), -1);
  const filled = slots.slice(0, lastFilled + 1);
  const others = without(entryOf(holdings, holder) ?? {}, container);
  const held = filled.length > 0 ? { ...others, [container]: filled } : others;
  return Object.keys(held).length > 0 ? { ...holdings, [holder]: held } : without(holdings, holder);
}

export const sharesSlot = (left: ItemStack, right: ItemStack): boolean =>
  left.kind === right.kind && sameStoredValue(left.data ?? null, right.data ?? null);

const packSlot = (stack: ItemStack | null): PackedSlot => {
  if (stack === null) return 0;
  return stack.data === undefined ? [stack.kind, stack.count] : [stack.kind, stack.count, stack.data];
};

// Holdings as short JSON, for a save or a shared value; readHoldings takes it back.
export const packHoldings = (holdings: Holdings): PackedHoldings =>
  Object.fromEntries(
    Object.entries(holdings).map(([holder, held]) => [
      holder,
      Object.fromEntries(Object.entries(held).map(([container, slots]) => [container, slots.map(packSlot)])),
    ]),
  );

function readSlot(packed: unknown): ItemStack | null {
  if (!Array.isArray(packed)) return null;
  const [kind, count, data] = packed as unknown[];
  if (typeof kind !== "string" || !isCount(count) || count === 0) return null;
  return data === undefined ? { kind, count } : { kind, count, data };
}

// Kinds and containers the rules no longer name are kept, so an older page or a changed item list never loses anyone's items.
export function readHoldings(packed: unknown): Holdings | null {
  if (!isPlainObject(packed)) return null;
  let holdings: Holdings = {};
  for (const [holder, held] of Object.entries(packed)) {
    if (!isPlainObject(held)) return null;
    for (const [container, slots] of Object.entries(held)) {
      if (!Array.isArray(slots)) return null;
      holdings = withSlots(holdings, { holder, container }, slots.map(readSlot));
    }
  }
  return holdings;
}
