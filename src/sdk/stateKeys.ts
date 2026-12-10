import { hashInts, hashText } from "../math/hash.ts";
import { TEXT } from "../text.ts";

// the app refuses a key past these with invalid_path (the SDK's scene-api page, Limits); the store checks before it does
export const STATE_KEY_LIMITS = { partCharacters: 64, encodedPartBytes: 47, keyCharacters: 256, parts: 64 } as const;

const PLAIN_PART = /^[A-Za-z0-9_\-@]*$/;

export type Branch = { [key: string]: unknown };

export function isPlainObject(value: unknown): value is Branch {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

const utf8Bytes = (text: string): number => new TextEncoder().encode(text).length;

function partProblem(part: string): string | null {
  if (part === "") return TEXT.stateKeys.emptyPart;
  if (PLAIN_PART.test(part)) {
    return part.length > STATE_KEY_LIMITS.partCharacters
      ? TEXT.stateKeys.partTooLong(part, STATE_KEY_LIMITS.partCharacters)
      : null;
  }
  const bytes = utf8Bytes(part);
  return bytes > STATE_KEY_LIMITS.encodedPartBytes
    ? TEXT.stateKeys.encodedPartTooLong(part, bytes, STATE_KEY_LIMITS.encodedPartBytes)
    : null;
}

// why the app would refuse this key, or null when it fits
export function stateKeyProblem(path: string): string | null {
  const parts = path.split(".");
  if (parts.length > STATE_KEY_LIMITS.parts) return TEXT.stateKeys.tooManyParts(parts.length, STATE_KEY_LIMITS.parts);
  if (path.length > STATE_KEY_LIMITS.keyCharacters) {
    return TEXT.stateKeys.keyTooLong(path.length, STATE_KEY_LIMITS.keyCharacters);
  }
  for (const part of parts) {
    const problem = partProblem(part);
    if (problem) return problem;
  }
  return null;
}

// space state keeps an object as its leaves, so each member's name is a part of the key it lands under
export function stateWriteProblem(path: string, value: unknown): string | null {
  const problem = stateKeyProblem(path);
  if (problem || !isPlainObject(value)) return problem;
  for (const [member, memberValue] of Object.entries(value)) {
    const memberProblem = stateWriteProblem(`${path}.${member}`, memberValue);
    if (memberProblem) return memberProblem;
  }
  return null;
}

const TWO_TO_32 = 4_294_967_296;
const hex = (hash: number): string => (TWO_TO_32 + hash).toString(16).slice(1);

// Text that fits a key part stays as it is; longer text, or text with a dot, becomes the same short hash on every page, so the value names the original.
export function keyPart(text: string): string {
  if (!text.includes(".") && partProblem(text) === null) return text;
  return `h${hex(hashText(text))}${hex(hashInts(Array.from(text, (character) => character.codePointAt(0) ?? 0)))}`;
}
