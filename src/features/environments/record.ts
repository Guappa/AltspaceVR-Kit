import { isCount, isNumber } from "../../math/readers.ts";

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
  // counts every effect fired; the effects themselves go out from the host by one-shot, as anyone may write a record
  effect: number;
  // each player's own count of the effects the host served them, so two fired at once are both served and told apart
  effectsServed: readonly EffectServed[];
  // counts every change to who the owner lets switch
  grants: number;
  // shown on every page; the host decides from its own list, never from a record
  switchers: readonly string[];
}

export interface EffectServed {
  uid: string;
  request: number;
}

export type EnvironmentRequest =
  | { want: "switch"; preset: string; change: number }
  | { want: "effect"; effect: string; request: number }
  | { want: "grant" | "revoke"; uid: string; grants: number };

// a press as the player makes it, before the page names the change it asks for
export type EnvironmentPress =
  | { want: "switch"; preset: string }
  | { want: "effect"; effect: string }
  | { want: "grant" | "revoke"; uid: string };

export interface EnvironmentAuthority {
  grants: number;
  switchers: readonly string[];
}

// what the host tells every page by one-shot, which a page believes only from the host the room knows
export type HostNews = { effect: string; id: number } | EnvironmentAuthority;

export interface EnvironmentNames {
  presets: ReadonlySet<string>;
  effects: ReadonlySet<string>;
  rowLength: number;
}

const UID_LENGTH_LIMIT = 128;
export const SWITCHERS_LIMIT = 64;
// the players whose last served effect a record keeps; one dropped before seeing its answer would fire its effect twice
export const EFFECTS_SERVED_LIMIT = 64;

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
  effectsServed: [],
  grants: 0,
  switchers: [],
});

// space state drops a null leaf, so a record with no schedule applied travels without one
export function storedEnvironment(record: EnvironmentRecord): Record<string, unknown> {
  const { scheduled, ...rest } = record;
  return scheduled === null ? rest : { ...rest, scheduled };
}

function readSwitchers(value: unknown): string[] | null {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > SWITCHERS_LIMIT || !value.every(isUid)) return null;
  return [...value];
}

const isEffectServed = (value: unknown): value is EffectServed =>
  value !== null && typeof value === "object" && isUid((value as EffectServed).uid) && isCount((value as EffectServed).request);

function readEffectsServed(value: unknown): EffectServed[] | null {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > EFFECTS_SERVED_LIMIT || !value.every(isEffectServed)) return null;
  return value.map(({ uid, request }) => ({ uid, request }));
}

export const effectsServedTo = (record: EnvironmentRecord, uid: string): number =>
  record.effectsServed.find((served) => served.uid === uid)?.request ?? 0;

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
  const switchers = readSwitchers(fields.switchers);
  const effectsServed = readEffectsServed(fields.effectsServed);
  if (switchers === null || effectsServed === null) return null;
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
    effectsServed,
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
    const { effect, request } = message;
    return typeof effect === "string" && names.effects.has(effect) && isCount(request) ? { want, effect, request } : null;
  }
  if (want === "grant" || want === "revoke") {
    const { uid, grants } = message;
    return isUid(uid) && isCount(grants) ? { want, uid, grants } : null;
  }
  return null;
}

export function readHostNews(message: Record<string, unknown>, names: EnvironmentNames): HostNews | null {
  const { effect, id, grants } = message;
  if (typeof effect === "string") return names.effects.has(effect) && isCount(id) ? { effect, id } : null;
  const switchers = readSwitchers(message.switchers);
  return isCount(grants) && switchers !== null ? { grants, switchers } : null;
}

// the request for a press, naming the change after the record's (for an effect, after the asker's own), so a repeat of it is stale
export function requestFor(press: EnvironmentPress, record: EnvironmentRecord, uid: string): EnvironmentRequest {
  if (press.want === "switch") return { ...press, change: record.change + 1 };
  if (press.want === "effect") return { ...press, request: effectsServedTo(record, uid) + 1 };
  return { ...press, grants: record.grants + 1 };
}

// whether the record has moved past what the request asked for, served or not, so the page stops sending it
export function environmentAnswered(request: EnvironmentRequest, record: EnvironmentRecord, uid: string): boolean {
  if (request.want === "switch") return record.change >= request.change;
  if (request.want === "effect") return effectsServedTo(record, uid) >= request.request;
  return record.grants >= request.grants;
}
