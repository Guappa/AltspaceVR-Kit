import { isCount } from "../../math/readers.ts";

// clothes at this place hang from the head and take the hat's size; at any other they bend with the body
export const HEAD_PLACE = "head";

export interface WardrobeSizes {
  readonly clothes: number;
  readonly hat: number;
}
export type SizeKind = keyof WardrobeSizes;

export interface Outfit<Garment extends string> {
  readonly wears: readonly Garment[];
  // the step each is at, 0 for the tightest
  readonly sizes: WardrobeSizes;
}

interface Wearer<Garment extends string> extends Outfit<Garment> {
  readonly uid: string;
}

// one entry for each set of joints in the scene, null while nobody has it
export type WardrobeSets<Garment extends string> = readonly (Wearer<Garment> | null)[];

export interface WardrobeRules<Garment extends string> {
  readonly sets: number;
  // every garment's place on the body; a player wears one thing in each
  readonly garments: Readonly<Record<Garment, string>>;
  // how many steps each size has, as the scene was built
  readonly sizes: WardrobeSizes;
  readonly startSizes: WardrobeSizes;
}

export const hangsFromHead = <Garment extends string>({ garments }: WardrobeRules<Garment>, garment: Garment): boolean =>
  garments[garment] === HEAD_PLACE;

export const emptySets = <Garment extends string>({ sets }: WardrobeRules<Garment>): WardrobeSets<Garment> =>
  Array.from({ length: sets }, () => null);

export const setOf = <Garment extends string>(sets: WardrobeSets<Garment>, uid: string | undefined): number =>
  sets.findIndex((wearer) => wearer !== null && wearer.uid === uid);

export const isFullFor = <Garment extends string>(sets: WardrobeSets<Garment>, uid: string | undefined): boolean =>
  setOf(sets, uid) < 0 && !sets.includes(null);

const isSameOutfit = <Garment extends string>(one: Outfit<Garment>, other: Outfit<Garment>): boolean =>
  one.sizes.clothes === other.sizes.clothes &&
  one.sizes.hat === other.sizes.hat &&
  one.wears.length === other.wears.length &&
  one.wears.every((garment) => other.wears.includes(garment));

export function isDressedIn<Garment extends string>(
  sets: WardrobeSets<Garment>,
  uid: string | undefined,
  outfit: Outfit<Garment>,
): boolean {
  const wearer = sets[setOf(sets, uid)];
  return wearer ? isSameOutfit(wearer, outfit) : outfit.wears.length === 0;
}

export function withGarment<Garment extends string>(
  { garments }: WardrobeRules<Garment>,
  wears: readonly Garment[],
  garment: Garment,
): readonly Garment[] {
  return [...wears.filter((worn) => garments[worn] !== garments[garment]), garment];
}

// the same sets when it changes nothing or every set is taken
export function dress<Garment extends string>(
  sets: WardrobeSets<Garment>,
  uid: string,
  outfit: Outfit<Garment>,
): WardrobeSets<Garment> {
  if (isDressedIn(sets, uid, outfit)) return sets;
  const own = setOf(sets, uid);
  const at = own >= 0 ? own : sets.indexOf(null);
  if (at < 0) return sets;
  const wearer = outfit.wears.length === 0 ? null : { uid, wears: outfit.wears, sizes: outfit.sizes };
  return sets.map((current, index) => (index === at ? wearer : current));
}

export const withoutLeavers = <Garment extends string>(
  sets: WardrobeSets<Garment>,
  present: ReadonlySet<string>,
): WardrobeSets<Garment> => {
  const hasLeft = (wearer: Wearer<Garment> | null): boolean => wearer !== null && !present.has(wearer.uid);
  return sets.some(hasLeft) ? sets.map((wearer) => (hasLeft(wearer) ? null : wearer)) : sets;
};

// a size this page doesn't know is the one the world starts at
export function readSizes<Garment extends string>(rules: WardrobeRules<Garment>, value: unknown): WardrobeSizes {
  const given = (value ?? {}) as Record<string, unknown>;
  const stepOf = (kind: SizeKind): number => {
    const step = given[kind];
    return isCount(step) && step < rules.sizes[kind] ? step : rules.startSizes[kind];
  };
  return { clothes: stepOf("clothes"), hat: stepOf("hat") };
}

export function readOutfit<Garment extends string>(
  rules: WardrobeRules<Garment>,
  { wears, sizes }: Record<string, unknown>,
): Outfit<Garment> | null {
  if (!Array.isArray(wears)) return null;
  const isKnown = (garment: unknown): garment is Garment => typeof garment === "string" && Object.hasOwn(rules.garments, garment);
  const known = wears.filter(isKnown);
  const onePerPlace = known.reduce<readonly Garment[]>((worn, garment) => withGarment(rules, worn, garment), []);
  return { wears: onePerPlace, sizes: readSizes(rules, sizes) };
}

export function readSets<Garment extends string>(rules: WardrobeRules<Garment>, stored: unknown): WardrobeSets<Garment> | null {
  if (!Array.isArray(stored)) return null;
  return emptySets(rules).map((emptySet, index) => {
    const wearer = (stored[index] ?? {}) as Record<string, unknown>;
    const outfit = readOutfit(rules, wearer);
    return typeof wearer.uid === "string" && outfit && outfit.wears.length > 0 ? { uid: wearer.uid, ...outfit } : emptySet;
  });
}
