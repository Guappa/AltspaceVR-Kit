import type { TEXT } from "../../text.ts";
import { blendLook, type LookBook } from "./look.ts";
import {
  EFFECTS_SERVED_LIMIT,
  type EnvironmentRecord,
  type EnvironmentRequest,
  effectsServedTo,
  SWITCHERS_LIMIT,
} from "./record.ts";

// Who may switch the look and fire effects; the world's owner alone grants and revokes.
export interface SwitchPolicy {
  // the world's owner, as the app vouches for on each message (one-shot `fromAdmin`)
  owner?: boolean;
  // players the world names by uid
  uids?: readonly string[];
  // players the owner names in play, kept in the record
  ownerGrants?: boolean;
}

export interface Asker {
  uid: string;
  // vouched for by the app: `fromAdmin` on a one-shot, which the request queue fills on the host's own page from whether it owns the world
  owner: boolean;
}

export type EnvironmentRefusal = keyof typeof TEXT.environments.refusals;

export interface ServeContext {
  policy: SwitchPolicy;
  book: LookBook;
  // how far the record's fade has gone on the host's page, 0..1
  progress: number;
  now: number;
}

export function maySwitch(policy: SwitchPolicy, asker: Asker, record: EnvironmentRecord): boolean {
  if (asker.owner && policy.owner !== false) return true;
  if (policy.uids?.includes(asker.uid)) return true;
  return policy.ownerGrants === true && record.switchers.includes(asker.uid);
}

// The record after a switch to `preset`, fading from what players see now, so a switch mid-fade turns round from there.
export function switchedRecord(
  record: EnvironmentRecord,
  preset: string,
  context: Omit<ServeContext, "policy">,
  scheduled: number | null = record.scheduled,
): EnvironmentRecord {
  const { book, progress, now } = context;
  if (preset === record.preset) return { ...record, serial: record.serial + 1, scheduled };
  return {
    ...record,
    serial: record.serial + 1,
    change: record.change + 1,
    preset,
    previous: record.preset,
    from: blendLook(book.channels, record.from, book.values.get(record.preset)!, progress),
    fadeStartedAt: now,
    fadeSeconds: book.fadeSeconds.get(preset)!,
    scheduled,
  };
}

function servedSwitch(
  record: EnvironmentRecord,
  preset: string,
  change: number,
  context: ServeContext,
): EnvironmentRecord | EnvironmentRefusal {
  if (change !== record.change + 1) return "stale";
  if (preset === record.preset) return "showing";
  return switchedRecord(record, preset, context);
}

// each asker counts their own effects, so two fired at once are both served and the host numbers them in turn
function servedEffect(record: EnvironmentRecord, request: number, uid: string): EnvironmentRecord | EnvironmentRefusal {
  if (request !== effectsServedTo(record, uid) + 1) return "stale";
  const others = record.effectsServed.filter((served) => served.uid !== uid);
  return {
    ...record,
    serial: record.serial + 1,
    effect: record.effect + 1,
    effectsServed: [...others, { uid, request }].slice(-EFFECTS_SERVED_LIMIT),
  };
}

function servedGrant(
  record: EnvironmentRecord,
  request: Extract<EnvironmentRequest, { uid: string }>,
  asker: Asker,
  policy: SwitchPolicy,
): EnvironmentRecord | EnvironmentRefusal {
  if (!asker.owner) return "ownerOnly";
  if (policy.ownerGrants !== true) return "noGrants";
  if (request.grants !== record.grants + 1) return "stale";
  const others = record.switchers.filter((uid) => uid !== request.uid);
  if (request.want === "grant" && others.length >= SWITCHERS_LIMIT) return "tooMany";
  return {
    ...record,
    serial: record.serial + 1,
    grants: request.grants,
    switchers: request.want === "grant" ? [...others, request.uid] : others,
  };
}

// The record a request leads to, or why the host turns it down.
export function servedEnvironment(
  record: EnvironmentRecord,
  request: EnvironmentRequest,
  asker: Asker,
  context: ServeContext,
): EnvironmentRecord | EnvironmentRefusal {
  if ("uid" in request) return servedGrant(record, request, asker, context.policy);
  if (!maySwitch(context.policy, asker, record)) return "notAllowed";
  if ("effect" in request) return servedEffect(record, request.request, asker.uid);
  return servedSwitch(record, request.preset, request.change, context);
}
