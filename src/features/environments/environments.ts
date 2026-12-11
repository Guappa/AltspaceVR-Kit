import { timelineStartedAt } from "../../math/timeline.ts";
import { guardOwned, type OwnedKey, PREDECESSOR_WRITE_MS } from "../../net/owned.ts";
import { CONFIRM_WITHIN_SECONDS, RESENDS_TO_SAME_HOST, wireRequests } from "../../net/requests.ts";
import type { HostedRoom } from "../../net/room.ts";
import { ownsWorld } from "../../sdk/roles.ts";
import type { Store } from "../../sdk/store.ts";
import { TEXT } from "../../text.ts";
import { type EnvironmentRefusal, maySwitch, servedEnvironment, type SwitchPolicy, switchedRecord } from "./host.ts";
import {
  blendLook,
  compileLooks,
  LOOK_PAYLOAD,
  type Look,
  type LookBook,
  lookPayload,
  lookRowLength,
  type PresetLook,
} from "./look.ts";
import {
  type EnvironmentNames,
  type EnvironmentRecord,
  type EnvironmentRequest,
  environmentAnswered,
  readEnvironmentRecord,
  readEnvironmentRequest,
  restingRecord,
  storedEnvironment,
} from "./record.ts";
import { type EnvironmentSchedule, scheduledEntry, scheduledPreset, scheduleProblems } from "./schedule.ts";

export interface EnvironmentOptions {
  // the space-state key of the room's one look record
  path: string;
  // the one-shot tag; requests travel as `${tag}:ask`
  tag: string;
  // the environment graph's name, the start of its Return IDs `${graph}:look` and `${graph}:effect`
  graph: string;
  // every channel the world changes, at its starting value; a preset changes only channels the base names
  base: Look;
  presets: Readonly<Record<string, PresetLook>>;
  // the preset a room starts in, when no schedule says otherwise
  initial: string;
  // the graph's Skies, Particles and Effects lists by name, in their order there
  skies?: readonly string[];
  particles?: readonly string[];
  effects?: readonly string[];
  // a preset without its own fadeSeconds fades this long
  fadeSeconds?: number;
  switchers?: SwitchPolicy;
  schedule?: EnvironmentSchedule;
  // runs on every page once per effect it hears fired, beside the graph's own particles (a sound, a page board)
  onEffect?: (effect: string) => void;
}

export interface EnvironmentView {
  preset: string;
  previous: string;
  // how far this page is through the fade to `preset`, 0..1
  progress: number;
  switchers: readonly string[];
  // whether this page's player may switch, as far as their own page knows; the host decides
  mayAsk: boolean;
}

export type EnvironmentAnswer = { sent: true } | { sent: false; refusal: EnvironmentRefusal; explanation: string };

export interface Environment {
  switchTo(preset: string): EnvironmentAnswer;
  fire(effect: string): EnvironmentAnswer;
  // the owner lets a player switch, or stops letting them; needs `switchers.ownerGrants`
  grant(uid: string): EnvironmentAnswer;
  revoke(uid: string): EnvironmentAnswer;
  view(): EnvironmentView;
  dispose(): void;
}

type EnvironmentScene = Pick<BS.Scene, "SendToVisualScripting">;

export const DEFAULT_FADE_SECONDS = 4;
const FEATURE = "Environment";
const CHECK_MS = 1000;
// a press the host never answered is past resending by then, so a switch waiting behind it goes on its own
const ASK_LAPSES_MS = (CONFIRM_WITHIN_SECONDS * (RESENDS_TO_SAME_HOST + 1) + 1) * 1000;
// enough fired effects remembered that a record put back from before can't fire one twice
const FIRED_REMEMBERED = 64;

const effectKey = (event: { id: number; at: number }): string => `${event.id}@${event.at}`;

function lookOptionsProblem(options: EnvironmentOptions, book: LookBook): string[] {
  const presets = new Set(book.values.keys());
  const problems = presets.has(options.initial)
    ? []
    : [TEXT.environments.unknownName("initial", "preset", options.initial, [...presets])];
  return options.schedule ? [...problems, ...scheduleProblems(options.schedule, presets)] : problems;
}

// The room's one look, switched through the host and faded by the scene's environment graph on every page alike.
export async function wireEnvironment(
  scene: BS.Scene,
  store: Store,
  room: HostedRoom,
  options: EnvironmentOptions,
): Promise<Environment> {
  const app: EnvironmentScene = scene;
  const lookScene = { skies: options.skies ?? [], particles: options.particles ?? [] };
  const book = compileLooks(options.base, options.presets, lookScene, options.fadeSeconds ?? DEFAULT_FADE_SECONDS);
  const problems = lookOptionsProblem(options, book);
  if (problems.length > 0) throw new Error(TEXT.environments.badLooks(problems));
  const names: EnvironmentNames = {
    presets: new Set(book.values.keys()),
    effects: new Set(options.effects ?? []),
    rowLength: lookRowLength(book.channels),
  };
  const policy = options.switchers ?? {};
  const schedule = options.schedule;

  const restingAt = (now: number): EnvironmentRecord => {
    const entry = schedule ? scheduledEntry(schedule, now) : null;
    const preset = schedule && entry !== null ? scheduledPreset(schedule, entry) : options.initial;
    return restingRecord(preset, book.values.get(preset)!, entry);
  };

  let record = restingAt(Date.now());
  // when the current record's fade began on this page's clock
  let startedAt = 0;
  let ownsHere = false;
  let asked: { request: Extract<EnvironmentRequest, { want: "switch" }>; at: number } | null = null;
  let waiting: string | null = null;
  let hostSince: number | null = null;
  let disposed = false;
  const fired = new Set<string>();

  void ownsWorld(scene).then((owns) => {
    ownsHere = owns;
  });

  const progressAt = (now: number): number =>
    record.fadeSeconds > 0 ? Math.min(1, Math.max(0, (now - startedAt) / (record.fadeSeconds * 1000))) : 1;

  const show = (now: number): void => {
    const progress = progressAt(now);
    const to = book.values.get(record.preset)!;
    const from = blendLook(book.channels, record.from, to, progress);
    const payload = lookPayload(book.channels, from, to, record.fadeSeconds * (1 - progress), progress);
    void app.SendToVisualScripting(`${options.graph}:${LOOK_PAYLOAD.lookMessage}`, payload);
  };

  const fire = (effect: string): void => {
    void app.SendToVisualScripting(`${options.graph}:${LOOK_PAYLOAD.effectMessage}`, (options.effects ?? []).indexOf(effect));
    options.onEffect?.(effect);
  };

  // a page joining after an effect went off never sees it; one hearing it live sees it once, whatever echoes after
  const fireNew = (next: EnvironmentRecord, live: boolean): void => {
    for (const event of next.effects) {
      const key = effectKey(event);
      if (fired.has(key)) continue;
      fired.add(key);
      if (live) fire(event.effect);
    }
    for (const key of [...fired].slice(0, Math.max(0, fired.size - FIRED_REMEMBERED))) fired.delete(key);
  };

  const sendWaiting = (): void => {
    if (asked || waiting === null) return;
    const preset = waiting;
    waiting = null;
    if (preset === record.preset) return;
    asked = { request: { want: "switch", preset, change: record.change + 1 }, at: Date.now() };
    requests.send(asked.request);
  };

  const follow = (next: EnvironmentRecord, live: boolean, first = false): void => {
    if (disposed) return;
    const previous = record;
    record = next;
    const now = Date.now();
    if (first || next.change !== previous.change || next.fadeStartedAt !== previous.fadeStartedAt) {
      startedAt = timelineStartedAt({ stampedAt: next.fadeStartedAt, leadSeconds: 0 }, live, now);
      show(now);
    }
    fireNew(next, live);
    if (asked && environmentAnswered(asked.request, next)) asked = null;
    sendWaiting();
  };

  const tookHostAt = (): number | null => {
    if (!room.isHost()) hostSince = null;
    else hostSince ??= Date.now();
    return hostSince;
  };
  // the outgoing host's last record can land after the handover, and putting the older one back would undo a switch
  const fromPredecessor = (value: unknown): boolean => {
    const since = tookHostAt();
    if (since === null || Date.now() - since > PREDECESSOR_WRITE_MS) return false;
    const stored = readEnvironmentRecord(value, names);
    return stored !== null && stored.serial > record.serial;
  };

  const key: OwnedKey = {
    path: options.path,
    feature: FEATURE,
    current: () => storedEnvironment(record),
    adopts: fromPredecessor,
  };
  const owned = guardOwned(store, room, [key]);
  const requests = wireRequests(scene, room, {
    tag: `${options.tag}:ask`,
    read: (message) => readEnvironmentRequest(message, names),
    // a switch pressed again replaces the earlier press, which then needs sending no more
    answered: (request) => (request.want === "switch" && request !== asked?.request) || environmentAnswered(request, record),
  });

  const apply = (next: EnvironmentRecord): void => {
    follow(next, true);
    void owned.write(key, storedEnvironment(next));
  };

  follow(readEnvironmentRecord(await store.read(options.path, FEATURE), names) ?? record, false, true);
  store.watch(options.path, (value, live) => {
    if (disposed) return;
    const adopted = room.isHost() && fromPredecessor(value);
    // the host's own record is the newest; an echo of an older write of its own would only turn it back
    if (room.isHost() && !adopted) return;
    follow(readEnvironmentRecord(value, names) ?? restingAt(Date.now()), live);
  });

  requests.serve((request, by, fromAdmin) => {
    if (disposed) return;
    const now = Date.now();
    const asker = { uid: by, owner: fromAdmin ?? ownsHere };
    const outcome = servedEnvironment(record, request, asker, { policy, book, progress: progressAt(now), now });
    if (typeof outcome === "string") {
      console.log(TEXT.environments.turnedDown(request.want, room.nameOf(by), TEXT.environments.refusals[outcome]));
      return;
    }
    apply(outcome);
  });

  const followSchedule = (now: number): void => {
    if (!schedule || !room.isHost() || room.watchOnly) return;
    const entry = scheduledEntry(schedule, now);
    if (entry === record.scheduled) return;
    const preset = scheduledPreset(schedule, entry);
    console.log(TEXT.environments.scheduled(preset));
    apply(switchedRecord(record, preset, { book, progress: progressAt(now), now }, entry));
  };

  const checkTimer = setInterval(() => {
    const now = Date.now();
    tookHostAt();
    if (asked && now - asked.at >= ASK_LAPSES_MS) {
      asked = null;
      sendWaiting();
    }
    followSchedule(now);
  }, CHECK_MS);

  const me = (): string => room.me() ?? "";
  const refuse = (refusal: EnvironmentRefusal, explanation: string): EnvironmentAnswer => {
    console.log(explanation);
    return { sent: false, refusal, explanation };
  };
  const mayAsk = (): boolean => maySwitch(policy, { uid: me(), owner: ownsHere }, record);
  const askGrant = (want: "grant" | "revoke", uid: string): EnvironmentAnswer => {
    if (!ownsHere) return refuse("ownerOnly", TEXT.environments.ownerOnly);
    if (policy.ownerGrants !== true) return refuse("noGrants", TEXT.environments.noGrants);
    requests.send({ want, uid, grants: record.grants + 1 });
    return { sent: true };
  };

  return {
    switchTo(preset) {
      if (!names.presets.has(preset)) return refuse("unknownPreset", TEXT.environments.unknownPreset(preset, [...names.presets]));
      if (!mayAsk()) return refuse("notAllowed", TEXT.environments.notAllowed);
      if (asked) {
        waiting = preset;
        return { sent: true };
      }
      if (preset === record.preset) return refuse("showing", TEXT.environments.showing(preset));
      waiting = preset;
      sendWaiting();
      return { sent: true };
    },
    fire(effect) {
      if (!names.effects.has(effect)) return refuse("unknownEffect", TEXT.environments.unknownEffect(effect, [...names.effects]));
      if (!mayAsk()) return refuse("notAllowed", TEXT.environments.notAllowed);
      requests.send({ want: "effect", effect, id: record.effect + 1 });
      return { sent: true };
    },
    grant: (uid) => askGrant("grant", uid),
    revoke: (uid) => askGrant("revoke", uid),
    view() {
      return {
        preset: record.preset,
        previous: record.previous,
        progress: progressAt(Date.now()),
        switchers: record.switchers,
        mayAsk: mayAsk(),
      };
    },
    dispose() {
      disposed = true;
      asked = null;
      waiting = null;
      clearInterval(checkTimer);
    },
  };
}
