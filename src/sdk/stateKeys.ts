import { hashInts, hashText } from "../math/hash.ts";
import { TEXT } from "../text.ts";

// the app refuses a key past these with invalid_path (the SDK's scene-api page, Limits); the store checks before it does
export const STATE_KEY_LIMITS = { partCharacters: 64, encodedPartBytes: 47, keyCharacters: 256, parts: 64 } as const;

const PLAIN_PART = /^[A-Za-z0-9_\-@]*$/;
const UNPAIRED_SURROGATE = /\p{Surrogate}/u;
const HASHED_PART = /^h[0-9a-f]{16}$/;
// a page rebuilding an object from its leaves would reach a prototype through these, so no key may hold them
const PROTOTYPE_PARTS: ReadonlySet<string> = new Set(["__proto__", "prototype", "constructor"]);

export const reachesPrototype = (parts: readonly string[]): boolean => parts.some((part) => PROTOTYPE_PARTS.has(part));

export type Branch = { [key: string]: unknown };

export function isPlainObject(value: unknown): value is Branch {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

const utf8Bytes = (text: string): number => new TextEncoder().encode(text).length;

// the app sends a part that isn't plain as ':' and the unpadded base64url of its UTF-8
const encodedPartLength = (part: string): number =>
  PLAIN_PART.test(part) ? part.length : 1 + Math.ceil((utf8Bytes(part) * 4) / 3);

function partProblem(part: string): string | null {
  if (part === "") return TEXT.stateKeys.emptyPart;
  if (PROTOTYPE_PARTS.has(part)) return TEXT.stateKeys.prototypePart(part);
  if (PLAIN_PART.test(part)) {
    return part.length > STATE_KEY_LIMITS.partCharacters
      ? TEXT.stateKeys.partTooLong(part, STATE_KEY_LIMITS.partCharacters)
      : null;
  }
  // UTF-8 turns every lone surrogate into the same replacement character, so the app refuses them
  if (UNPAIRED_SURROGATE.test(part)) return TEXT.stateKeys.unpairedSurrogate(part);
  const bytes = utf8Bytes(part);
  return bytes > STATE_KEY_LIMITS.encodedPartBytes
    ? TEXT.stateKeys.encodedPartTooLong(part, bytes, STATE_KEY_LIMITS.encodedPartBytes)
    : null;
}

function partsProblem(parts: readonly string[]): string | null {
  if (parts.length > STATE_KEY_LIMITS.parts) return TEXT.stateKeys.tooManyParts(parts.length, STATE_KEY_LIMITS.parts);
  for (const part of parts) {
    const problem = partProblem(part);
    if (problem) return problem;
  }
  const encodedLength = parts.reduce((length, part) => length + encodedPartLength(part), parts.length - 1);
  return encodedLength > STATE_KEY_LIMITS.keyCharacters
    ? TEXT.stateKeys.keyTooLong(encodedLength, STATE_KEY_LIMITS.keyCharacters)
    : null;
}

// why the app would refuse this key, or null when it fits
export function stateKeyProblem(path: string): string | null {
  return partsProblem(path.split("."));
}

// space state keeps an object as its leaves, so each member's name is one part of the key it lands under
function writeProblem(parts: readonly string[], value: unknown): string | null {
  const problem = partsProblem(parts);
  if (problem || !isPlainObject(value)) return problem;
  for (const [member, memberValue] of Object.entries(value)) {
    if (memberValue === undefined) continue;
    const memberProblem = writeProblem([...parts, member], memberValue);
    if (memberProblem) return memberProblem;
  }
  return null;
}

export function stateWriteProblem(path: string, value: unknown): string | null {
  return writeProblem(path.split("."), value);
}

const TWO_TO_32 = 4_294_967_296;
const hex = (hash: number): string => (TWO_TO_32 + hash).toString(16).slice(1);

// Text that fits a key part stays as it is; longer text, text with a dot, or text shaped like a hash becomes the same short hash on every page, so the value names the original.
export function keyPart(text: string): string {
  if (!text.includes(".") && !HASHED_PART.test(text) && partProblem(text) === null) return text;
  return `h${hex(hashText(text))}${hex(hashInts(Array.from(text, (character) => character.codePointAt(0) ?? 0)))}`;
}
