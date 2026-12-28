export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

// space state keeps an object only as its leaves, so an undefined member or an empty object never comes back
function storedForm(value: unknown): unknown {
  if (!isPlainObject(value)) return value;
  const members = Object.entries(value).flatMap(([key, member]) => {
    const stored = storedForm(member);
    return stored === undefined ? [] : [[key, stored] as const];
  });
  return members.length === 0 ? undefined : Object.fromEntries(members);
}

function sameShape(left: unknown, right: unknown): boolean {
  if (left === right) return true;
  if (left === null || right === null || typeof left !== "object" || typeof right !== "object") return false;
  if (Array.isArray(left) !== Array.isArray(right)) return false;
  const leftMembers = Object.entries(left);
  const rightMembers = right as Record<string, unknown>;
  return (
    leftMembers.length === Object.keys(right).length &&
    leftMembers.every(([key, member]) => key in rightMembers && sameShape(member, rightMembers[key]))
  );
}

// whether two values read back from space state the same, whatever order their members arrived in
export function sameStoredValue(left: unknown, right: unknown): boolean {
  return sameShape(storedForm(left), storedForm(right));
}

// what a value takes as JSON in UTF-8, which is how the app counts it
export function jsonBytes(value: string | object): number {
  let bytes = 0;
  for (const character of JSON.stringify(value)) {
    const code = character.codePointAt(0)!;
    bytes += code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
  }
  return bytes;
}
