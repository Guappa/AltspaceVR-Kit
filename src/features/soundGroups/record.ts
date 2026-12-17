export interface SoundGroupRecord {
  serial: number;
  muted: string[];
}

export interface SoundGroupRequest {
  serial: number;
  group: string;
  muted: boolean;
}

const serialNumber = (value: unknown): value is number => Number.isSafeInteger(value) && Number(value) >= 0;

export function readSoundGroupRecord(value: unknown, groups: readonly string[]): SoundGroupRecord | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  if (!serialNumber(record.serial) || !Array.isArray(record.muted)) return null;
  if (!record.muted.every((group) => typeof group === "string" && groups.includes(group))) return null;
  if (new Set(record.muted).size !== record.muted.length) return null;
  return { serial: record.serial, muted: groups.filter((group) => (record.muted as string[]).includes(group)) };
}

export function readSoundGroupRequest(value: Record<string, unknown>, groups: readonly string[]): SoundGroupRequest | null {
  return serialNumber(value.serial) &&
    typeof value.group === "string" &&
    groups.includes(value.group) &&
    typeof value.muted === "boolean"
    ? { serial: value.serial, group: value.group, muted: value.muted }
    : null;
}

export function switchSoundGroup(record: SoundGroupRecord, request: SoundGroupRequest): SoundGroupRecord | null {
  if (
    request.serial !== record.serial ||
    record.serial === Number.MAX_SAFE_INTEGER ||
    record.muted.includes(request.group) === request.muted
  )
    return null;
  return {
    serial: record.serial + 1,
    muted: request.muted ? [...record.muted, request.group].sort() : record.muted.filter((group) => group !== request.group),
  };
}
