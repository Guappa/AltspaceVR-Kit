import type { DeviceStorage } from "../../sdk/deviceStorage.ts";
import { errorCode } from "../../sdk/errors.ts";
import { TEXT } from "../../text.ts";

// the user-state key each page publishes its public sealing key under; user state is written by its own player alone
export const SEAL_KEY_PATH = "sealKey";
// worlds can share a device's page storage, so each keeps its own pair
const storedKeysOf = (world: string): string => `kit.sealKeys.${world}`;
const CURVE = { name: "ECDH", namedCurve: "P-256" } as const;
const IV_BYTES = 12;
const SALT_BYTES = 16;
const COMMITMENT = /^[0-9a-f]{64}$/;
// a seat's key as String(seat) writes it, so "01" or "1.0" can't name a seat the showdown looks up as "1"
const SEAT_KEY = /^(0|[1-9][0-9]*)$/;

export interface SealKeys {
  // what other pages seal to, published in this player's user state
  publicKey: string;
  // the plain text of a box sealed to this page for `context`, or null for one it can't open
  open(box: SealedBox, context: string): Promise<string | null>;
}

export interface SealedBox {
  // the sealer's one-time public key
  from: string;
  iv: string;
  box: string;
}

// what a seat's player opens at showdown, which every page checks against the seat's commitment
export interface Opening {
  items: string[];
  salt: string;
}

export interface SealedSeat {
  commitment: string;
  box: SealedBox;
}

export interface SealedDeal {
  // goes into the table's state: every page sees it, only each seat's player can open their own box
  seats: Record<string, SealedSeat>;
  // stays on the dealer's page, so it can show every seat at showdown itself
  openings: Map<number, Opening>;
}

export interface ShowdownCheck {
  // seats whose opening matches their commitment, items unique across the table and in the pile
  held: number[];
  broken: number[];
}

const encoded = (text: string): Uint8Array<ArrayBuffer> => new TextEncoder().encode(text);

const toBase64 = (bytes: ArrayBuffer | Uint8Array): string =>
  btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");

function fromBase64(text: string): Uint8Array<ArrayBuffer> {
  const plain = atob(text.replaceAll("-", "+").replaceAll("_", "/"));
  return Uint8Array.from(plain, (letter) => letter.charCodeAt(0));
}

// 256 added and its leading 1 dropped, so every byte reads as two hex digits
const toHex = (bytes: Uint8Array): string => Array.from(bytes, (byte) => (byte + 256).toString(16).slice(1)).join("");

const importPublic = (text: string): Promise<CryptoKey> => crypto.subtle.importKey("raw", fromBase64(text), CURVE, true, []);

// ECDH, then HKDF bound to the context, so a box moved to another table, deal or seat no longer opens
async function boxKey(own: CryptoKey, other: CryptoKey, context: string): Promise<CryptoKey> {
  const shared = await crypto.subtle.deriveBits({ name: "ECDH", public: other }, own, 256);
  const material = await crypto.subtle.importKey("raw", shared, "HKDF", false, ["deriveKey"]);
  const info = encoded(context);
  const params = { name: "HKDF", hash: "SHA-256", salt: new Uint8Array(0), info };
  return crypto.subtle.deriveKey(params, material, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}

async function keysFrom(pair: CryptoKeyPair): Promise<SealKeys> {
  const publicKey = toBase64(await crypto.subtle.exportKey("raw", pair.publicKey));
  return {
    publicKey,
    async open(sealed, context) {
      try {
        const key = await boxKey(pair.privateKey, await importPublic(sealed.from), context);
        const params = { name: "AES-GCM", iv: fromBase64(sealed.iv), additionalData: encoded(context) };
        return new TextDecoder().decode(await crypto.subtle.decrypt(params, key, fromBase64(sealed.box)));
      } catch {
        return null;
      }
    },
  };
}

async function storedPair(storage: DeviceStorage, world: string): Promise<CryptoKeyPair | null> {
  const stored = storage.read(storedKeysOf(world)) as { publicKey?: JsonWebKey; privateKey?: JsonWebKey } | null;
  if (!stored?.publicKey || !stored.privateKey) return null;
  try {
    return {
      publicKey: await crypto.subtle.importKey("jwk", stored.publicKey, CURVE, true, []),
      privateKey: await crypto.subtle.importKey("jwk", stored.privateKey, CURVE, true, ["deriveBits"]),
    };
  } catch (error) {
    console.warn(TEXT.sealed.storedKeysUnreadable(errorCode(error)));
    return null;
  }
}

// This page's sealing keys, kept on the device so a reload mid-deal still opens what was sealed to it.
export async function sealKeys(storage: DeviceStorage, world: string): Promise<SealKeys> {
  const kept = await storedPair(storage, world);
  if (kept) return keysFrom(kept);
  const pair = await crypto.subtle.generateKey(CURVE, true, ["deriveBits"]);
  storage.write(storedKeysOf(world), {
    publicKey: await crypto.subtle.exportKey("jwk", pair.publicKey),
    privateKey: await crypto.subtle.exportKey("jwk", pair.privateKey),
  });
  return keysFrom(pair);
}

export async function publishSealKey(scene: Pick<BS.Scene, "UserStateSet">, keys: SealKeys): Promise<void> {
  try {
    await scene.UserStateSet(SEAL_KEY_PATH, keys.publicKey);
  } catch (error) {
    console.warn(TEXT.sealed.notPublished(errorCode(error)));
  }
}

// null for a player who published none (a page from before sealing, or the app refused it)
export async function sealKeyOf(scene: Pick<BS.Scene, "UserStateGet">, uid: string): Promise<string | null> {
  try {
    const key = await scene.UserStateGet(SEAL_KEY_PATH, uid);
    return typeof key === "string" && key !== "" ? key : null;
  } catch {
    return null;
  }
}

// A box only the holder of `publicKey` opens, sealed with a one-time key so nothing ties two boxes together.
export async function sealTo(publicKey: string, plain: string, context: string): Promise<SealedBox> {
  const once = await crypto.subtle.generateKey(CURVE, true, ["deriveBits"]);
  const key = await boxKey(once.privateKey, await importPublic(publicKey), context);
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const box = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: encoded(context) }, key, encoded(plain));
  return { from: toBase64(await crypto.subtle.exportKey("raw", once.publicKey)), iv: toBase64(iv), box: toBase64(box) };
}

const digest = async (opening: Opening): Promise<string> =>
  toHex(new Uint8Array(await crypto.subtle.digest("SHA-256", encoded(`${opening.salt}\n${JSON.stringify(opening.items)}`))));

// The salt keeps a small hand from being guessed by hashing every possible one.
export async function commitTo(items: readonly string[]): Promise<{ commitment: string; opening: Opening }> {
  const opening = { items: [...items], salt: toHex(crypto.getRandomValues(new Uint8Array(SALT_BYTES))) };
  return { commitment: await digest(opening), opening };
}

export const opens = async (commitment: string, opening: Opening): Promise<boolean> => (await digest(opening)) === commitment;

export const sealContext = (tag: string, table: number, dealId: string, seat: number): string =>
  `${tag}:${table}:${dealId}:${seat}`;

// The dealer commits to each seat's items and seals them to that seat's player; it knows every seat, and nobody else does.
export async function dealSealed(
  hands: ReadonlyMap<number, { items: readonly string[]; publicKey: string }>,
  context: (seat: number) => string,
): Promise<SealedDeal> {
  const seats: Record<string, SealedSeat> = {};
  const openings = new Map<number, Opening>();
  for (const [seat, { items, publicKey }] of hands) {
    const { commitment, opening } = await commitTo(items);
    seats[String(seat)] = { commitment, box: await sealTo(publicKey, JSON.stringify(opening), context(seat)) };
    openings.set(seat, opening);
  }
  return { seats, openings };
}

function readOpening(text: string): Opening | null {
  try {
    const value = JSON.parse(text) as Partial<Opening>;
    const readable = Array.isArray(value.items) && value.items.every((item) => typeof item === "string");
    return readable && typeof value.salt === "string" ? { items: value.items as string[], salt: value.salt } : null;
  } catch {
    return null;
  }
}

// This player's own seat, opened and checked against its commitment, so a dealer can't seal one hand and commit another.
export async function openSeat(keys: SealKeys, seat: SealedSeat, context: string): Promise<Opening | null> {
  const plain = await keys.open(seat.box, context);
  const opening = plain === null ? null : readOpening(plain);
  return opening && (await opens(seat.commitment, opening)) ? opening : null;
}

// Every page runs this on the openings shown at the end: a seat holds only if it opens its commitment with items no other seat's commitment opens to.
export async function checkShowdown(
  seats: Readonly<Record<string, SealedSeat>>,
  openings: ReadonlyMap<number, Opening>,
  pile?: readonly string[],
): Promise<ShowdownCheck> {
  const inPile = pile ? new Set(pile) : null;
  const matching = new Map<number, Opening>();
  for (const [seat, opening] of openings) {
    const sealed = seats[String(seat)];
    if (sealed && (await opens(sealed.commitment, opening))) matching.set(seat, opening);
  }
  // any player can show a forged opening, so only one that matches its commitment can speak against another seat
  const shownBy = new Map<string, number>();
  for (const [, opening] of matching) for (const item of opening.items) shownBy.set(item, (shownBy.get(item) ?? 0) + 1);
  const held: number[] = [];
  const broken: number[] = [];
  for (const [seat, opening] of [...openings].sort(([first], [second]) => first - second)) {
    const unique = opening.items.every((item) => shownBy.get(item) === 1 && (inPile?.has(item) ?? true));
    if (matching.has(seat) && unique) held.push(seat);
    else broken.push(seat);
  }
  return { held, broken };
}

const isText = (value: unknown): value is string => typeof value === "string" && value.length > 0;

// For a table game's readState: the sealed seats as the dealer put them in the state, or null for any other shape.
export function readSealedSeats(value: unknown, seats: number): Record<string, SealedSeat> | null {
  // space state drops an empty object, so a deal nobody was sealed into arrives as nothing
  if (value === undefined) return {};
  if (value === null || typeof value !== "object" || Array.isArray(value)) return null;
  const entries = Object.entries(value as Record<string, unknown>);
  const readable = entries.every(([seat, sealed]) => {
    if (!SEAT_KEY.test(seat) || Number(seat) >= seats) return false;
    const { commitment, box } = (sealed ?? {}) as Partial<SealedSeat>;
    return (
      typeof commitment === "string" && COMMITMENT.test(commitment) && isText(box?.from) && isText(box.iv) && isText(box.box)
    );
  });
  return readable ? (Object.fromEntries(entries) as Record<string, SealedSeat>) : null;
}
