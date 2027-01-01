import { isCount } from "../../math/readers.ts";
import { wireHostedRecord } from "../../net/hostedRecord.ts";
import { lingering } from "../../net/lingering.ts";
import { CONFIRM_WITHIN_SECONDS } from "../../net/requests.ts";
import type { HostedRoom } from "../../net/room.ts";
import type { DeviceStorage } from "../../sdk/deviceStorage.ts";
import { errorCode } from "../../sdk/errors.ts";
import { savedChoices } from "../../sdk/savedChoices.ts";
import type { Store } from "../../sdk/store.ts";
import { TEXT } from "../../text.ts";
import { BODY_JOINTS, HEAD_JOINTS, hungJoints } from "./joints.ts";
import {
  dress,
  emptySets,
  hangsFromHead,
  isDressedIn,
  isFullFor,
  type Outfit,
  readOutfit,
  readSets,
  readSizes,
  type SizeKind,
  setOf,
  type WardrobeRules,
  type WardrobeSets,
  type WardrobeSizes,
  withGarment,
  withoutLeavers,
} from "./outfits.ts";
import { type Arm, restingArms } from "./restingArms.ts";

// the words the page and unity/Editor/WardrobeGraphs.cs share; a test holds both sides to them
export const WARDROBE_WORDS = {
  shown: ":shown",
  mark: "|",
  garment: ":",
  clothesSize: "=",
  hatSize: "^",
  mine: "me",
  bends: "bends",
  rests: "rests",
} as const;

// as unity/Editor/Wardrobe.cs builds a wardrobe whose sizes the creator left alone
export const WARDROBE_DEFAULTS = {
  sizes: { clothes: 4, hat: 3 },
  startSizes: { clothes: 1, hat: 0 },
  absentSeconds: 15,
} as const;

export interface WardrobeOptions<Garment extends string> {
  // the wardrobe object's name in the scene, which its joints and its graph go by
  name: string;
  // how many sets the scene was built with: the players who can be dressed at once
  sets: number;
  // each garment's place, by its object's name in the scene: "head" for what hangs from the head, any word for the rest
  garments: Readonly<Record<Garment, string>>;
  sizes?: WardrobeSizes;
  startSizes?: WardrobeSizes;
  // keeps this player's sizes for their next visit
  storage: DeviceStorage;
  // asked on the player's page and again by the host; anyone may at any time, when left out
  mayChange?(uid: string): boolean;
  // what players can pick up, so that on a flat screen the sleeve of a hand that holds something follows it
  carried?: readonly BS.GameObject[];
  // how long someone gone from the room keeps their set
  absentSeconds?: number;
}

export type WardrobeRefusal = keyof typeof TEXT.wardrobe.refusals;
export type WardrobeAnswer = { done: true } | { done: false; refusal: WardrobeRefusal; explanation: string };

export interface WardrobeView<Garment extends string> {
  wears: readonly Garment[];
  sizes: WardrobeSizes;
  // whether every set is on somebody else
  isFull: boolean;
}

export interface Wardrobe<Garment extends string> {
  // in place of whatever this player wore there
  wear(garment: Garment): WardrobeAnswer;
  takeOff(garment: Garment): WardrobeAnswer;
  takeOffAll(): WardrobeAnswer;
  // one step tighter or looser; kept for the next garment while nothing is worn
  resize(kind: SizeKind, step: 1 | -1): WardrobeAnswer;
  view(): WardrobeView<Garment>;
  // what this player sees on the wardrobe's board, at once and after every change
  subscribe(listener: (view: WardrobeView<Garment>) => void): () => void;
  // what anyone wears, for the world's own rules
  wornBy(uid: string): readonly Garment[];
  // takes this player's clothes off and shows nobody's on this page
  dispose(): void;
}

const CHECK_MS = 300;
// said again and again, as a page may still be loading its graphs or have missed one
const REPEAT_MS = 1500;

function problemsOf<Garment extends string>({ sets, sizes, startSizes }: WardrobeRules<Garment>): string[] {
  const problems = isCount(sets) && sets > 0 ? [] : [TEXT.wardrobe.problems.badSets(sets)];
  for (const kind of ["clothes", "hat"] as const)
    if (!isCount(startSizes[kind]) || startSizes[kind] >= sizes[kind])
      problems.push(TEXT.wardrobe.problems.badSize(kind, startSizes[kind], sizes[kind]));
  return problems;
}

// the usual start, or the loosest size of a scene built with fewer
function startsFor(sizes: WardrobeSizes): WardrobeSizes {
  const { clothes, hat } = WARDROBE_DEFAULTS.startSizes;
  return { clothes: Math.min(clothes, sizes.clothes - 1), hat: Math.min(hat, sizes.hat - 1) };
}

// What the scene's graphs read: of each set what is worn and in which sizes, which one is this page's own and which of its arms rest.
export function shownWords<Garment extends string>(
  rules: WardrobeRules<Garment>,
  sets: WardrobeSets<Garment>,
  uid: string | undefined,
  resting: readonly Arm[],
): string {
  const { mark, garment: worn, clothesSize, hatSize, mine, bends, rests } = WARDROBE_WORDS;
  return sets
    .flatMap((wearer, index) => {
      if (!wearer) return [];
      const words = wearer.wears.map((garment) => worn + garment);
      words.push(clothesSize + wearer.sizes.clothes, hatSize + wearer.sizes.hat);
      if (wearer.wears.some((garment) => !hangsFromHead(rules, garment))) words.push(bends);
      if (wearer.uid === uid) words.push(mine, ...resting.map((arm) => rests + arm));
      return words.map((word) => `${mark}${index + 1}${word}${mark}`);
    })
    .join("");
}

// A wardrobe everyone shares: the host keeps who wears what, and each page hangs its own player's clothes on them for all to see.
export async function wireWardrobe<Garment extends string>(
  scene: BS.Scene,
  store: Store,
  room: HostedRoom,
  options: WardrobeOptions<Garment>,
): Promise<Wardrobe<Garment>> {
  const { name, storage, mayChange = () => true, absentSeconds = WARDROBE_DEFAULTS.absentSeconds } = options;
  const builtSizes = options.sizes ?? WARDROBE_DEFAULTS.sizes;
  const rules: WardrobeRules<Garment> = {
    sets: options.sets,
    garments: options.garments,
    sizes: builtSizes,
    startSizes: options.startSizes ?? startsFor(builtSizes),
  };
  const problems = problemsOf(rules);
  if (problems.length > 0) throw new Error(TEXT.wardrobe.badOptions(name, problems));

  const kept = savedChoices({ storage, key: `wardrobe.${name}`, defaults: rules.startSizes });
  let sizes = readSizes(rules, { ...rules.startSizes, ...kept.chosen() });
  // the whole outfit asked for last: an older one sent again would undo it
  let wish: Outfit<Garment> | null = null;
  // an earlier wish may still reach the host, so until then a record that fits the last one proves nothing
  let provenFrom = 0;
  const isGranted = (sets: WardrobeSets<Garment>, outfit: Outfit<Garment>): boolean =>
    Date.now() >= provenFrom && isDressedIn(sets, room.me(), outfit);
  const listeners = new Map<object, (view: WardrobeView<Garment>) => void>();
  const stillHere = lingering(room, absentSeconds);
  const resting = restingArms(await scene.IsVR(), options.carried ?? []);
  const joints = hungJoints(scene, name);

  const record = await wireHostedRecord<WardrobeSets<Garment>, Outfit<Garment>>(scene, store, room, {
    path: `wardrobe.${name}`,
    tag: `wardrobe.${name}`,
    feature: "Wardrobe",
    initial: emptySets(rules),
    read: (stored) => readSets(rules, stored),
    readRequest: (message) => readOutfit(rules, message),
    answered: (outfit, sets) => outfit !== wish || isGranted(sets, outfit),
    dropped(outfit) {
      if (outfit === wish) settleWish();
    },
    serve: (sets, outfit, { uid }) => (mayChange(uid) ? dress(sets, uid, outfit) : sets),
    step(sets, now) {
      const wearers = sets.flatMap((wearer) => (wearer ? [wearer.uid] : []));
      return withoutLeavers(sets, stillHere(wearers, now));
    },
  });

  const outfitOf = (uid: string | undefined): Outfit<Garment> | null => {
    const sets = record.value();
    return sets[setOf(sets, uid)] ?? null;
  };
  const wornBy = (uid: string | undefined): readonly Garment[] => outfitOf(uid)?.wears ?? [];
  const view = (): WardrobeView<Garment> => ({
    wears: wish?.wears ?? wornBy(room.me()),
    sizes,
    isFull: isFullFor(record.value(), room.me()),
  });
  const tell = (): void => {
    for (const listener of [...listeners.values()]) listener(view());
  };
  const choose = (chosen: WardrobeSizes): void => {
    sizes = chosen;
    kept.choose(chosen);
  };
  // the sizes the room shows on this player, also where the host turned others down
  const followRecord = (): void => {
    const worn = wish ? null : outfitOf(room.me())?.sizes;
    if (worn && (worn.clothes !== sizes.clothes || worn.hat !== sizes.hat)) choose(worn);
  };
  function settleWish(): void {
    wish = null;
    followRecord();
    tell();
  }

  let said = "";
  let saidAt = 0;
  const say = (words: string): void => {
    said = words;
    saidAt = Date.now();
    void scene
      .SendToVisualScripting(name + WARDROBE_WORDS.shown, words)
      .catch((error: unknown) => console.warn(TEXT.wardrobe.graphUnreached(name, errorCode(error))));
  };
  const show = (): void => {
    const words = shownWords(rules, record.value(), room.me(), resting.now());
    if (words === said && Date.now() - saidAt < REPEAT_MS) return;
    joints.retry();
    say(words);
  };
  let hungFor: string | undefined;
  const hang = (): void => {
    hungFor = room.me();
    const wears = wornBy(hungFor);
    joints.carry(setOf(record.value(), hungFor) + 1, [
      ...(wears.some((garment) => hangsFromHead(rules, garment)) ? HEAD_JOINTS : []),
      ...(wears.some((garment) => !hangsFromHead(rules, garment)) ? BODY_JOINTS : []),
    ]);
  };
  const refresh = (): void => {
    if (wish && isGranted(record.value(), wish)) wish = null;
    followRecord();
    hang();
    show();
    tell();
  };
  const follow = record.subscribe(refresh);
  const timer = setInterval(() => {
    // the app can name this player after the record came in
    if (room.me() === hungFor) show();
    else refresh();
  }, CHECK_MS);

  const refuse = (refusal: WardrobeRefusal): WardrobeAnswer => ({
    done: false,
    refusal,
    explanation: TEXT.wardrobe.refusals[refusal],
  });
  const refusalOf = (): WardrobeRefusal | null => {
    const uid = room.me();
    if (uid === undefined) return "notReady";
    if (room.watchOnly) return "watchOnly";
    return mayChange(uid) ? null : "notNow";
  };
  const ask = (wears: readonly Garment[]): void => {
    if (wish) provenFrom = Date.now() + CONFIRM_WITHIN_SECONDS * 1000;
    wish = { wears, sizes };
    record.ask(wish);
    // the host's own page is answered by now, unless the app has yet to say whether it owns the world
    if (room.isHost() && record.ownsHere() !== null) settleWish();
    else tell();
  };
  const change = (wears: readonly Garment[]): WardrobeAnswer => {
    const refusal = refusalOf();
    if (refusal) return refuse(refusal);
    if (wears.length > 0 && view().isFull) return refuse("full");
    ask(wears);
    return { done: true };
  };
  return {
    wear: (garment) => change(withGarment(rules, view().wears, garment)),
    takeOff: (garment) => change(view().wears.filter((worn) => worn !== garment)),
    takeOffAll: () => change([]),
    resize(kind, step) {
      const refusal = refusalOf();
      if (refusal) return refuse(refusal);
      const next = sizes[kind] + step;
      if (next < 0) return refuse("tightest");
      if (next >= rules.sizes[kind]) return refuse("loosest");
      const { wears } = view();
      choose({ ...sizes, [kind]: next });
      if (wears.length > 0) ask(wears);
      else tell();
      return { done: true };
    },
    view,
    subscribe(listener) {
      const subscription = {};
      listeners.set(subscription, listener);
      listener(view());
      return () => {
        listeners.delete(subscription);
      };
    },
    wornBy,
    dispose() {
      listeners.clear();
      clearInterval(timer);
      follow();
      resting.dispose();
      joints.carry(0, []);
      if (wornBy(room.me()).length > 0) record.ask({ wears: [], sizes });
      say("");
      record.dispose();
    },
  };
}
