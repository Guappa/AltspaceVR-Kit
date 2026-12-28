import { randomHex } from "./nonces.ts";

// a page's visit and its count of saves sent; the count orders one visit's saves when a reply is lost or a request comes late
const SAVE_ID = /^([A-Za-z0-9_-]{1,64})\.(\d{1,15})$/;
const ISSUED_VISIT_BYTES = 16;

export interface SaveIdentity {
  saveId: string;
  // the save the page's state grew from, null when it loaded an empty slot; absent from a page that never loaded the slot
  basedOn?: string | null;
}

export const isSaveId = (value: unknown): value is string => typeof value === "string" && SAVE_ID.test(value);

// for a save written without one, so pages holding the save it replaced still find theirs behind
export const issuedSaveId = (): string => `${randomHex(ISSUED_VISIT_BYTES)}.0`;

export function isBehind(heldId: string, { saveId, basedOn }: SaveIdentity): boolean {
  if (heldId === basedOn) return false;
  const [, heldVisit, heldCount] = SAVE_ID.exec(heldId) ?? [];
  const [, visit, count] = SAVE_ID.exec(saveId) ?? [];
  if (heldVisit === visit) return Number(heldCount) >= Number(count);
  return basedOn !== undefined;
}
