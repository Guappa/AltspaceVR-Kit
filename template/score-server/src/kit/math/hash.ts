const FNV_OFFSET = 2_166_136_261;
const FNV_PRIME = 16_777_619;
const TWO_TO_32 = 4_294_967_296;

// FNV-1a over 32-bit words: every engine gives the same number, so two copies of a game compare by it
export function hashInts(values: readonly number[], start: number = FNV_OFFSET): number {
  let hash = start >>> 0;
  for (const value of values) {
    // -0 and 0 are the same position, and the high word keeps values past 2^32 apart
    const whole = value === 0 ? 0 : value;
    hash = Math.imul(hash ^ (whole | 0), FNV_PRIME) >>> 0;
    hash = Math.imul(hash ^ (Math.floor(whole / TWO_TO_32) | 0), FNV_PRIME) >>> 0;
  }
  return hash;
}

export function hashText(text: string): number {
  let hash = FNV_OFFSET;
  for (let index = 0; index < text.length; index++) hash = Math.imul(hash ^ text.charCodeAt(index), FNV_PRIME) >>> 0;
  return hash;
}

// xorshift32 kept as a plain number, so a game's random state saves, loads and hashes with the rest of it
export function nextRandomState(state: number): number {
  let mixed = state >>> 0 || 1;
  mixed ^= mixed << 13;
  mixed ^= mixed >>> 17;
  mixed ^= mixed << 5;
  return mixed >>> 0;
}
