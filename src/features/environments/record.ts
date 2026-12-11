import { isCount, isNumber } from "../../math/readers.ts";

export interface EffectEvent {
  id: number;
  effect: string;
  // the host's clock when it fired
  at: number;
}

// The room's one look as the host keeps it; each counter names what a request means, so a repeat is stale.
export interface EnvironmentRecord {
  // counts every write, so the next host can tell its predecessor's last record from an older one
  serial: number;
  // counts every switch
  change: number;
  preset: string;
  previous: string;
  // the look players saw when the switch landed, four numbers a channel, so a quick switch turns round from there
  from: readonly number[];
  // the host's clock when the fade began; a page that hears it live counts from then, a late joiner from the stamp
  fadeStartedAt: number;
  fadeSeconds: number;
  // the schedule's entry the host last applied, so a switch by hand holds until the schedule's next boundary
  scheduled: number | null;
  // counts every effect fired
  effect: number;
  effects: readonly EffectEvent[];
  // counts every change to who the owner lets switch
  grants: number;
  switchers: readonly string[];
}

export type EnvironmentRequest =
  | { want: "switch"; preset: string; change: number }
  | { want: "effect"; effect: string; id: number }
  | { want: "grant" | "revoke"; uid: string; grants: number };

export interface EnvironmentNames {
  presets: ReadonlySet<string>;
  effects: ReadonlySet<string>;
  rowLength: number;
}

// a few kept is enough for every page to hear each one, as a page fires only those newer than it has heard
export const EFFECTS_KEPT = 8;
const UID_LENGTH_LIMIT = 128;
export const SWITCHERS_LIMIT = 64;

const isUid = (value: unknown): value is string =>
  typeof value === "string" && value.length > 0 && value.length <= UID_LENGTH_LIMIT;

export const restingRecord = (preset: string, row: readonly number[], scheduled: number | null): EnvironmentRecord => ({
  serial: 0,
  change: 0,
  preset,
  previous: preset,
  from: row,
  fadeStartedAt: 0,
  fadeSeconds: 0,
  scheduled,
  effect: 0,
  effects: [],
  grants: 0,
  switchers: [],
});

// space state drops a null leaf, so a record with no schedule applied travels without one
export function storedEnvironment(record: EnvironmentRecord): Record<string, unknown> {
  const { scheduled, ...rest } = record;
  return scheduled === null ? rest : { ...rest, scheduled };
}

function readEffects(value: unknown, names: EnvironmentNames): EffectEvent[] | null {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > EFFECTS_KEPT) return null;
  const events: EffectEvent[] = [];
  for (const entry of value as unknown[]) {
    if (entry === null || typeof entry !== "object") return null;
    const { id, effect, at } = entry as Record<string, unknown>;
    if (!isCount(id) || typeof effect !== "string" || !names.effects.has(effect) || !isNumber(at)) return null;
    events.push({ id, effect, at });
  }
  return events;
}

function readSwitchers(value: unknown): string[] | null {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > SWITCHERS_LIMIT || !value.every(isUid)) return null;
  return [...value];
}

export function readEnvironmentRecord(value: unknown, names: EnvironmentNames): EnvironmentRecord | null {
  if (value === null || typeof value !== "object") return null;
  const fields = value as Record<string, unknown>;
  const { serial, change, preset, previous, from, fadeStartedAt, fadeSeconds, scheduled, effect, grants } = fields;
  if (![serial, change, effect, grants].every(isCount)) return null;
  if (typeof preset !== "string" || !names.presets.has(preset)) return null;
  if (typeof previous !== "string" || !names.presets.has(previous)) return null;
  if (!Array.isArray(from) || from.length !== names.rowLength || !from.every(isNumber)) return null;
  if (!isNumber(fadeStartedAt) || !isNumber(fadeSeconds) || fadeSeconds < 0) return null;
  if (scheduled !== undefined && scheduled !== null && !(Number.isInteger(scheduled) && (scheduled as number) >= -1)) return null;
  const effects = readEffects(fields.effects, names);
  const switchers = readSwitchers(fields.switchers);
  if (effects === null || switchers === null) return null;
  return {
    serial: serial as number,
    change: change as number,
    preset,
    previous,
    from: from as number[],
    fadeStartedAt,
    fadeSeconds,
    scheduled: (scheduled as number | undefined) ?? null,
    effect: effect as number,
    effects,
    grants: grants as number,
    switchers,
  };
}

export function readEnvironmentRequest(message: Record<string, unknown>, names: EnvironmentNames): EnvironmentRequest | null {
  const { want } = message;
  if (want === "switch") {
    const { preset, change } = message;
    return typeof preset === "string" && names.presets.has(preset) && isCount(change) ? { want, preset, change } : null;
  }
  if (want === "effect") {
    const { effect, id } = message;
    return typeof effect === "string" && names.effects.has(effect) && isCount(id) ? { want, effect, id } : null;
  }
  if (want === "grant" || want === "revoke") {
    const { uid, grants } = message;
    return isUid(uid) && isCount(grants) ? { want, uid, grants } : null;
  }
  return null;
}

// whether the record has moved past what the request asked for, served or not, so the page stops sending it
export function environmentAnswered(request: EnvironmentRequest, record: EnvironmentRecord): boolean {
  if (request.want === "switch") return record.change >= request.change;
  if (request.want === "effect") return record.effect >= request.id;
  return record.grants >= request.grants;
}
