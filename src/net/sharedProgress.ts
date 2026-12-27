import { isCount, isNumber } from "../math/readers.ts";
import { localPlayer } from "../sdk/localPlayer.ts";
import { keyPart } from "../sdk/stateKeys.ts";
import { roomJoined, type Store } from "../sdk/store.ts";
import { TEXT } from "../text.ts";

// what a value does when two pages disagree: only its highest or lowest stands, or each player keeps a total of their own
export type ProgressRule = "highest" | "lowest" | "total";
export type ProgressRules = { readonly [name: string]: ProgressRule };

type Named<Rules extends ProgressRules, Rule extends ProgressRule> = {
  [Name in keyof Rules]: Rules[Name] extends Rule ? Name : never;
}[keyof Rules] &
  string;

export interface SharedProgress<Rules extends ProgressRules> {
  // goes up by one at each new start, so what a round lays out can be drawn from it alike on every page
  round(): number;
  // undefined until someone has set it this round; a total's items are the players' uids
  at(name: keyof Rules & string, item: string): number | undefined;
  // a value the item is already past changes nothing
  reach(name: Named<Rules, "highest" | "lowest">, item: string, value: number): void;
  add(name: Named<Rules, "total">, amount: number): void;
  total(name: Named<Rules, "total">): number;
  startOver(): void;
}

export interface ProgressOptions<Rules extends ProgressRules> {
  path: string;
  // the name a player reads when something can't be shared
  feature: string;
  rules: Rules;
  // this page's changes and the room's alike
  onChange(): void;
}

interface Entry {
  round: number;
  value: number;
}

interface StateChange {
  path: string;
  value?: unknown;
  deleted: boolean;
}

// a player the app never names is alone, as in Play mode
const NAMELESS = "alone";
// every page that knows better may put a value back, so each waits its own moment and most find it done
const PUT_BACK_WITHIN_MS = 1000;
const LOOK_AGAIN_MS = 500;

const isBranch = (value: unknown): value is object => value !== null && typeof value === "object" && !Array.isArray(value);

function leavesOf(path: string, value: unknown): StateChange[] {
  if (value === undefined) return [];
  if (!isBranch(value)) return [{ path, value, deleted: false }];
  return Object.entries(value).flatMap(([key, member]) => leavesOf(`${path}.${key}`, member));
}

// the round key carries a round and no value, so it reads as an entry like the rest
function readEntry(wire: unknown): Entry | undefined {
  if (!Array.isArray(wire) || wire.length !== 2) return undefined;
  const [round, value] = wire as unknown[];
  return isCount(round) && isNumber(value) ? { round, value } : undefined;
}

const isAhead = (entry: Entry, other: Entry | undefined, rule: ProgressRule): boolean => {
  if (!other || entry.round !== other.round) return !other || entry.round > other.round;
  return rule === "lowest" ? entry.value < other.value : entry.value > other.value;
};

// a total counted before the player is named, or before the room's values are here, would be lost to the one already there
async function namedInTheRoom(scene: BS.Scene): Promise<void> {
  while (!(await roomJoined(scene)) || !localPlayer(scene)?.uid) {
    await new Promise<void>((resolve) => setTimeout(resolve, LOOK_AGAIN_MS));
  }
}

// Shared values nobody runs: every page merges them by the same rule, so it doesn't matter who writes, in what order or how late.
export async function wireSharedProgress<const Rules extends ProgressRules>(
  scene: BS.Scene,
  store: Store,
  { path, feature, rules, onChange }: ProgressOptions<Rules>,
): Promise<SharedProgress<Rules>> {
  const roundPath = `${path}.round`;
  const valuesUnder = `${path}.values.`;
  const ruleOf = new Map(Object.entries(rules).map(([name, rule]) => [keyPart(name), rule]));
  const known = new Map<string, Entry>();
  const inRoom = new Map<string, Entry | undefined>();
  const puttingBack = new Set<string>();
  let isReady = false;

  const itemsUnder = (name: string): string => `${valuesUnder}${keyPart(name)}.`;
  const pathOf = (name: string, item: string): string => `${itemsUnder(name)}${keyPart(item)}`;
  const ruleAt = (key: string): ProgressRule | undefined => {
    if (key === roundPath) return "highest";
    const [name = "", item, ...deeper] = key.startsWith(valuesUnder) ? key.slice(valuesUnder.length).split(".") : [];
    return item !== undefined && deeper.length === 0 ? ruleOf.get(name) : undefined;
  };
  const round = (): number => known.get(roundPath)?.round ?? 0;
  const current = (key: string): number | undefined => {
    const entry = known.get(key);
    return entry?.round === round() ? entry.value : undefined;
  };

  // worked out again at each try, so a write that waited out a lost connection carries what the page knows by then
  const share = (key: string): void => {
    void store.write(
      key,
      () => {
        const entry = known.get(key)!;
        return [entry.round, entry.value];
      },
      feature,
    );
  };
  const isBehind = (key: string): boolean => {
    const entry = known.get(key);
    // a value from a round that is over stays as it is, as every page passes over it
    return entry !== undefined && entry.round === round() && isAhead(entry, inRoom.get(key), ruleAt(key)!);
  };
  const putBack = (key: string): void => {
    if (puttingBack.has(key) || !isBehind(key)) return;
    puttingBack.add(key);
    setTimeout(() => {
      puttingBack.delete(key);
      if (isBehind(key)) share(key);
    }, Math.random() * PUT_BACK_WITHIN_MS);
  };
  const learn = (key: string, entry: Entry, rule: ProgressRule): boolean => {
    if (!isAhead(entry, known.get(key), rule)) return false;
    known.set(key, entry);
    // the round key can arrive after the first value of its round
    if (entry.round > round()) known.set(roundPath, { round: entry.round, value: 0 });
    return true;
  };
  const hear = (changes: readonly StateChange[], isWhole: boolean): void => {
    if (isWhole) inRoom.clear();
    let changed = false;
    for (const change of changes) {
      for (const { path: key, value } of change.deleted ? [change] : leavesOf(change.path, change.value)) {
        const rule = ruleAt(key);
        if (!rule) continue;
        const entry = change.deleted ? undefined : readEntry(value);
        inRoom.set(key, entry);
        if (entry && learn(key, entry, rule)) changed = true;
      }
    }
    for (const key of isWhole ? known.keys() : inRoom.keys()) putBack(key);
    if (changed && isReady) onChange();
  };
  const change = (key: string, entry: Entry, rule: ProgressRule): void => {
    if (!isCount(entry.round) || !isNumber(entry.value)) {
      console.warn(TEXT.sharedProgress.unusable(feature, key, entry.round, entry.value));
      return;
    }
    if (!learn(key, entry, rule)) return;
    share(key);
    onChange();
  };

  scene.On("space-state", ({ detail }) => hear(detail.changes, detail.full));
  if (store.shared) await namedInTheRoom(scene);
  const me = localPlayer(scene)?.uid ?? NAMELESS;
  hear(leavesOf(path, await store.read(path, feature)), false);
  isReady = true;

  return {
    round,
    at: (name, item) => current(pathOf(name, item)),
    reach: (name, item, value) => change(pathOf(name, item), { round: round(), value }, rules[name]!),
    add(name, amount) {
      const key = pathOf(name, me);
      change(key, { round: round(), value: (current(key) ?? 0) + amount }, "total");
    },
    total(name) {
      let sum = 0;
      for (const key of known.keys()) if (key.startsWith(itemsUnder(name))) sum += current(key) ?? 0;
      return sum;
    },
    startOver: () => change(roundPath, { round: round() + 1, value: 0 }, "highest"),
  };
}
