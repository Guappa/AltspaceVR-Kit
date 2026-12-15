// a nonce lives as long as the token it goes into could, plus a minute for the page to ask the app for that token
export const NONCE_LIFE_MS = 6 * 60_000;
// a replayed game's run, from the seed the server issues to the run's submission
export const RUN_LIFE_MS = 30 * 60_000;
export const MIN_SECRET_LENGTH = 32;
const RANDOM_BYTES = 8;
// half an HMAC-SHA256, so an issued nonce still fits a run id
const MAC_BYTES = 16;

export interface Issued {
  nonce: string;
  // the random part of the nonce, which a replayed game plays from
  seed: string;
}

export interface Verified {
  seed: string;
  // when the nonce runs out for the life it was checked against
  expiresAt: number;
}

// Where spent nonces are kept until they run out; the hosts keep them in SQLite, so a restart forgets none.
export interface SpentNonces {
  // true when the nonce wasn't already spent, and marks it spent until `until`
  markSpent(nonce: string, until: number, now: number): boolean;
}

export interface NonceBook {
  issue(now: number): Promise<Issued>;
  // the seed and expiry of a nonce this server signed less than `life` ago, spent or not
  verify(nonce: string, now: number, life: number): Promise<Verified | null>;
  // true once per nonce: marks it spent until it runs out
  markSpent(nonce: string, verified: Verified, now: number): boolean;
  spend(nonce: string, now: number, life: number): Promise<Verified | null>;
}

export const usableSecret = (secret: string | undefined): secret is string =>
  typeof secret === "string" && secret.length >= MIN_SECRET_LENGTH;

const hex = (bytes: Uint8Array): string => Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");

export const randomHex = (bytes: number): string => hex(crypto.getRandomValues(new Uint8Array(bytes)));

export function sameText(first: string, second: string): boolean {
  if (first.length !== second.length) return false;
  let difference = 0;
  for (let index = 0; index < first.length; index++) difference |= first.charCodeAt(index) ^ second.charCodeAt(index);
  return difference === 0;
}

// A nonce is its issue time, random and an HMAC over both, so issuing keeps nothing; only spent nonces are held, each
// until it runs out, and spending takes a real signed token, so that book grows only with real players' requests.
export function nonceBook(
  secret: string,
  spent: SpentNonces,
  seedHex: () => string = () => randomHex(RANDOM_BYTES),
): NonceBook {
  const key = crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, [
    "sign",
  ]);
  const macOf = async (payload: string): Promise<string> =>
    hex(new Uint8Array(await crypto.subtle.sign("HMAC", await key, new TextEncoder().encode(payload))).slice(0, MAC_BYTES));
  const book: NonceBook = {
    async issue(now) {
      const seed = seedHex();
      const payload = `${now.toString(36)}_${seed}`;
      return { nonce: `${payload}_${await macOf(payload)}`, seed };
    },
    async verify(nonce, now, life) {
      const [time, seed, mac, ...rest] = nonce.split("_");
      if (time === undefined || seed === undefined || mac === undefined || rest.length > 0) return null;
      const issuedAt = Number.parseInt(time, 36);
      if (!Number.isSafeInteger(issuedAt) || issuedAt > now || now - issuedAt >= life) return null;
      if (!sameText(mac, await macOf(`${time}_${seed}`))) return null;
      return { seed, expiresAt: issuedAt + life };
    },
    markSpent: (nonce, verified, now) => spent.markSpent(nonce, verified.expiresAt, now),
    async spend(nonce, now, life) {
      const verified = await book.verify(nonce, now, life);
      return verified && book.markSpent(nonce, verified, now) ? verified : null;
    },
  };
  return book;
}
