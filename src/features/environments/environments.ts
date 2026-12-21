import { timelineStartedAt } from "../../math/timeline.ts";
import { fromRoomHost, guardOwned, hostTenure, type OwnedKey } from "../../net/owned.ts";
import { CONFIRM_WITHIN_SECONDS, RESENDS_TO_SAME_HOST, wireRequests } from "../../net/requests.ts";
import type { HostedRoom } from "../../net/room.ts";
import { errorCode } from "../../sdk/errors.ts";
import { ownsWorld } from "../../sdk/roles.ts";
import { type Store, sameStoredValue } from "../../sdk/store.ts";
import { TEXT } from "../../text.ts";
import { type EnvironmentRefusal, maySwitch, servedEnvironment, type SwitchPolicy, switchedRecord } from "./host.ts";
import {
  blendLook,
  compileLooks,
  type EnvironmentState,
  LOOK_PAYLOAD,
  type Look,
  type LookBook,
  lookPayload,
  lookRowLength,
  type PresetLook,
} from "./look.ts";
import {
  type EnvironmentAuthority,
  type EnvironmentNames,
  type EnvironmentPress,
  type EnvironmentRecord,
  type EnvironmentRequest,
  environmentAnswered,
  type HostNews,
  readEnvironmentRecord,
  readEnvironmentRequest,
  readHostNews,
  requestFor,
  restingRecord,
  storedEnvironment,
} from "./record.ts";
import { type EnvironmentSchedule, scheduledEntry, scheduledPreset, scheduleProblems } from "./schedule.ts";

export interface EnvironmentOptions {
  // the space-state key of the room's one look record
  path: string;
  // the one-shot tag; requests travel as `${tag}:ask`, the host's effects and grants as `${tag}:host`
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

export interface EnvironmentView extends EnvironmentState {
  previous: string;
  // how far this page is through the fade to `preset`, 0..1
  progress: number;
  switchers: readonly string[];
  // whether this page's player may switch, as far as their own page knows; the host decides
  mayAsk: boolean;
}

export type EnvironmentAnswer = { sent: true } | { sent: false; refusal: EnvironmentRefusal; explanation: string };

export type EnvironmentListener = (current: EnvironmentState, previous: EnvironmentState | null) => void;

export interface Environment {
  switchTo(preset: string): EnvironmentAnswer;
  fire(effect: string): EnvironmentAnswer;
  // the owner lets a player switch, or stops letting them; needs `switchers.ownerGrants`
  grant(uid: string): EnvironmentAnswer;
  revoke(uid: string): EnvironmentAnswer;
  view(): EnvironmentView;
  subscribe(listener: EnvironmentListener, field?: keyof EnvironmentState): () => void;
  dispose(): void;
}

type EnvironmentScene = Pick<BS.Scene, "On" | "Off" | "OneShot" | "SendToVisualScripting">;

// one request of each kind in flight, each naming the change the one before it left, so none reuses another's
interface Lane {
  asked: { request: EnvironmentRequest; at: number } | null;
  waiting: EnvironmentPress[];
}

export const DEFAULT_FADE_SECONDS = 4;
const FEATURE = "Environment";
const CHECK_MS = 1000;
// a press the host never answered is past resending by then, so a press waiting behind it goes on its own
const ASK_LAPSES_MS = (CONFIRM_WITHIN_SECONDS * (RESENDS_TO_SAME_HOST + 1) + 1) * 1000;

const laneName = (want: EnvironmentPress["want"]): "switch" | "effect" | "grants" =>
  want === "switch" || want === "effect" ? want : "grants";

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
  const hostTag = `${options.tag}:host`;

  const restingAt = (now: number): EnvironmentRecord => {
    const entry = schedule ? scheduledEntry(schedule, now) : null;
    const preset = schedule && entry !== null ? scheduledPreset(schedule, entry) : options.initial;
    return restingRecord(preset, book.values.get(preset)!, entry);
  };

  let record = restingAt(Date.now());
  // when the current record's fade began on this page's clock
  let startedAt = 0;
  // null until the app answers
  let ownsHere: boolean | null = null;
  const lanes: Record<ReturnType<typeof laneName>, Lane> = {
    switch: { asked: null, waiting: [] },
    effect: { asked: null, waiting: [] },
    grants: { asked: null, waiting: [] },
  };
  let draining = false;
  // who the owner lets switch, as this page last served it or heard it from the host the room knows; anyone may write a record
  let heard: EnvironmentAuthority = { grants: 0, switchers: [] };
  const tenure = hostTenure(room);
  // a resting record differs with each page's clock, so until one is stored the host stores its own for every page to follow
  let stored = false;
  let disposed = false;
  const listeners = new Map<object, { listener: EnvironmentListener; field: keyof EnvironmentState }>();
  const me = (): string => room.me() ?? "";

  const state = (): EnvironmentState => book.states.get(record.preset)!;
  const notify = (listener: EnvironmentListener, current: EnvironmentState, previous: EnvironmentState | null): void => {
    try {
      listener(current, previous);
    } catch (error) {
      console.warn(TEXT.environments.listenerFailed(errorCode(error)));
    }
  };

  const ownership = ownsWorld(scene);
  void ownership.then((owns) => {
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
    try {
      options.onEffect?.(effect);
    } catch (error) {
      console.warn(TEXT.environments.effectFailed(effect, errorCode(error)));
    }
  };

  // a record numbering a change to the switchers this page never heard announced may hide a revoke, so it trusts none
  const withAuthority = (next: EnvironmentRecord): EnvironmentRecord => {
    const grants = Math.max(next.grants, heard.grants);
    return { ...next, grants, switchers: grants === heard.grants ? heard.switchers : [] };
  };

  // a host serving its own press comes back in here, so the outer pass sends what the inner one would have
  const drain = (): void => {
    if (draining) return;
    draining = true;
    for (let sent = true; sent; ) {
      sent = false;
      for (const lane of Object.values(lanes)) {
        if (lane.asked && environmentAnswered(lane.asked.request, record, me())) lane.asked = null;
        const press = lane.asked ? undefined : lane.waiting.shift();
        if (!press || (press.want === "switch" && press.preset === record.preset)) continue;
        lane.asked = { request: requestFor(press, record, me()), at: Date.now() };
        requests.send(lane.asked.request);
        sent = true;
      }
    }
    draining = false;
  };

  // a press served on this page goes out in full before the next waiting one is sent, so effects play in the order pressed
  const delivering = (work: () => void): void => {
    const insideDrain = draining;
    draining = true;
    work();
    draining = insideDrain;
    if (!insideDrain) drain();
  };

  const follow = (next: EnvironmentRecord, live: boolean, first = false): void => {
    if (disposed) return;
    const previous = record;
    record = next;
    const now = Date.now();
    if (
      first ||
      next.change !== previous.change ||
      next.fadeStartedAt !== previous.fadeStartedAt ||
      next.preset !== previous.preset
    ) {
      startedAt = timelineStartedAt({ stampedAt: next.fadeStartedAt, leadSeconds: 0 }, live, now);
      show(now);
    }
    delivering(() => {
      if (next.preset === previous.preset) return;
      const current = state();
      const before = book.states.get(previous.preset)!;
      for (const [subscription, { listener, field }] of [...listeners]) {
        if (disposed) break;
        if (listeners.has(subscription) && current[field] !== before[field]) notify(listener, current, before);
      }
    });
  };

  // the outgoing host's last record can land after the handover, but so can anyone's, so only its look is taken on
  const adoptsPredecessor = (value: unknown): boolean => {
    if (!tenure.justTookOver()) return false;
    const stored = readEnvironmentRecord(value, names);
    if (stored === null || stored.serial <= record.serial) return false;
    const look = withAuthority(stored);
    follow(look, true);
    return sameStoredValue(storedEnvironment(look), value);
  };

  const key: OwnedKey = {
    path: options.path,
    feature: FEATURE,
    current: () => storedEnvironment(record),
    adopts: adoptsPredecessor,
  };
  const owned = guardOwned(store, room, [key]);
  const requests = wireRequests(scene, room, {
    tag: `${options.tag}:ask`,
    read: (message) => readEnvironmentRequest(message, names),
    needsAdmin: true,
    ownership,
    // a switch pressed again, or a press given up on, needs sending no more
    answered: (request) => request !== lanes[laneName(request.want)].asked?.request || environmentAnswered(request, record, me()),
    // a press the queue let go of is never sent again, so the press waiting behind it goes on its own
    dropped: (request) => {
      const lane = lanes[laneName(request.want)];
      if (lane.asked?.request !== request) return;
      lane.asked = null;
      drain();
    },
  });

  // the record goes out before this page acts on it, so a press served on the way can't be overtaken by an older record
  const apply = (next: EnvironmentRecord): void => {
    const served = withAuthority(next);
    stored = true;
    void owned.write(key, storedEnvironment(served));
    follow(served, true);
  };

  const tell = (news: HostNews): void => {
    void app
      .OneShot({ ...news, tag: hostTag })
      .catch((error: unknown) => console.warn(TEXT.environments.newsMissed(errorCode(error))));
  };

  const initial = readEnvironmentRecord(await store.read(options.path, FEATURE), names);
  stored = initial !== null;
  follow(initial ?? record, false, true);
  store.watch(options.path, (value, live) => {
    // the host's own record is the newest, and a predecessor's it takes on is adopted before this
    if (disposed || room.isHost()) return;
    const heardRecord = readEnvironmentRecord(value, names);
    stored ||= heardRecord !== null;
    follow(heardRecord ?? restingAt(Date.now()), live);
  });

  // a record can't say who wrote it, so effects and grants are believed only from the host the room knows
  const hear = (event: CustomEvent<BS.OneShotDetail>): void => {
    const word = fromRoomHost(scene, room, event.detail, hostTag);
    if (disposed || !word) return;
    const news = readHostNews(word.message, names);
    if (news === null) return;
    if ("effect" in news) fire(news.effect);
    else if (news.grants >= heard.grants) heard = news;
  };
  app.On("one-shot", hear);

  requests.serve((request, by, fromAdmin) => {
    if (disposed) return;
    const now = Date.now();
    const asker = { uid: by, owner: fromAdmin === true };
    const outcome = servedEnvironment(withAuthority(record), request, asker, { policy, book, progress: progressAt(now), now });
    if (typeof outcome === "string") {
      console.log(TEXT.environments.turnedDown(request.want, room.nameOf(by), TEXT.environments.refusals[outcome]));
      return;
    }
    if ("uid" in request) heard = { grants: outcome.grants, switchers: outcome.switchers };
    delivering(() => {
      apply(outcome);
      if ("uid" in request) tell(heard);
      if (request.want === "effect") {
        fire(request.effect);
        tell({ effect: request.effect, id: outcome.effect });
      }
    });
  });

  const followSchedule = (now: number): void => {
    if (!schedule || !room.isHost() || room.watchOnly) return;
    const entry = scheduledEntry(schedule, now);
    if (entry === record.scheduled) return;
    const preset = scheduledPreset(schedule, entry);
    console.log(TEXT.environments.scheduled(preset));
    apply(switchedRecord(record, preset, { book, progress: progressAt(now), now }, entry));
  };

  // a page taking over hosts from what it followed, which anyone could have written, so it puts back the switchers it trusts
  const restoreAuthority = (): void => {
    if (!room.isHost() || room.watchOnly || sameStoredValue(record, withAuthority(record))) return;
    apply({ ...record, serial: record.serial + 1 });
  };

  const publishResting = (): void => {
    if (stored || !room.isHost() || room.watchOnly) return;
    apply(record);
  };

  const checkTimer = setInterval(() => {
    const now = Date.now();
    tenure.mark();
    publishResting();
    restoreAuthority();
    // the host's own press waits in the queue for the ownership answer, so its ask lapses only once that has come
    const lapses = ownsHere !== null || !room.isHost();
    for (const lane of Object.values(lanes)) if (lapses && lane.asked && now - lane.asked.at >= ASK_LAPSES_MS) lane.asked = null;
    drain();
    followSchedule(now);
  }, CHECK_MS);

  const refuse = (refusal: EnvironmentRefusal, explanation: string): EnvironmentAnswer => {
    console.log(explanation);
    return { sent: false, refusal, explanation };
  };
  const mayAsk = (): boolean => maySwitch(policy, { uid: me(), owner: ownsHere === true }, record);
  const press = (next: EnvironmentPress): EnvironmentAnswer => {
    const lane = lanes[laneName(next.want)];
    // only the last look pressed matters, so a switch replaces one still waiting; every effect and grant goes in turn
    lane.waiting = next.want === "switch" ? [next] : [...lane.waiting, next];
    drain();
    return { sent: true };
  };
  const askGrant = (want: "grant" | "revoke", uid: string): EnvironmentAnswer => {
    if (ownsHere !== true) return refuse("ownerOnly", TEXT.environments.ownerOnly);
    if (policy.ownerGrants !== true) return refuse("noGrants", TEXT.environments.noGrants);
    return press({ want, uid });
  };

  return {
    switchTo(preset) {
      if (!names.presets.has(preset)) return refuse("unknownPreset", TEXT.environments.unknownPreset(preset, [...names.presets]));
      if (!mayAsk()) return refuse("notAllowed", TEXT.environments.notAllowed);
      if (!lanes.switch.asked && preset === record.preset) return refuse("showing", TEXT.environments.showing(preset));
      return press({ want: "switch", preset });
    },
    fire(effect) {
      if (!names.effects.has(effect)) return refuse("unknownEffect", TEXT.environments.unknownEffect(effect, [...names.effects]));
      if (!mayAsk()) return refuse("notAllowed", TEXT.environments.notAllowed);
      return press({ want: "effect", effect });
    },
    grant: (uid) => askGrant("grant", uid),
    revoke: (uid) => askGrant("revoke", uid),
    view() {
      return {
        ...state(),
        previous: record.previous,
        progress: progressAt(Date.now()),
        switchers: record.switchers,
        mayAsk: mayAsk(),
      };
    },
    subscribe(listener, field = "preset") {
      if (disposed) return () => {};
      const subscription = {};
      listeners.set(subscription, { listener, field });
      delivering(() => notify(listener, state(), null));
      return () => {
        listeners.delete(subscription);
      };
    },
    dispose() {
      disposed = true;
      listeners.clear();
      for (const lane of Object.values(lanes)) {
        lane.asked = null;
        lane.waiting = [];
      }
      app.Off("one-shot", hear);
      clearInterval(checkTimer);
      owned.dispose();
    },
  };
}
