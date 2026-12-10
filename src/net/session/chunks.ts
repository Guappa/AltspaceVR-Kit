// what one character adds to a JSON string on the wire: an escape for quotes, backslashes and controls, else its UTF-8 bytes
function wireBytesOf(code: number): number {
  if (code === 0x22 || code === 0x5c) return 2;
  if (code < 0x20) return 6;
  return code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
}

// Splits text into parts whose JSON string form stays within `mostBytes`, never inside a character.
export function splitForWire(text: string, mostBytes: number): string[] {
  const parts: string[] = [];
  let part = "";
  let bytes = 0;
  for (const character of text) {
    const size = wireBytesOf(character.codePointAt(0)!);
    if (bytes + size > mostBytes && part !== "") {
      parts.push(part);
      part = "";
      bytes = 0;
    }
    part += character;
    bytes += size;
  }
  if (part !== "" || parts.length === 0) parts.push(part);
  return parts;
}

export interface ChunkCollector {
  // the whole text once every part of the newest snapshot has arrived, else null
  add(id: number, part: number, parts: number, data: string): string | null;
}

// Gathers one snapshot's parts in any order; a part of a newer snapshot drops what an older one left half done.
export function collectChunks(): ChunkCollector {
  let current = -1;
  let gathered: (string | undefined)[] = [];
  return {
    add(id, part, parts, data) {
      if (id < current || part >= parts) return null;
      if (id > current || gathered.length !== parts) {
        current = id;
        gathered = new Array<string | undefined>(parts).fill(undefined);
      }
      gathered[part] = data;
      if (gathered.some((piece) => piece === undefined)) return null;
      current += 1;
      const whole = gathered.join("");
      gathered = [];
      return whole;
    },
  };
}
