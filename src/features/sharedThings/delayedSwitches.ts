import { isCount, isNumber } from "../../math/readers.ts";
import type { HostedRoom } from "../../net/room.ts";
import type { Store } from "../../sdk/store.ts";
import { TEXT } from "../../text.ts";
import { type Turned, wireNamedThings } from "./namedThings.ts";

const WANTS = ["on", "off"] as const;
type Want = (typeof WANTS)[number];

export interface DelayedSwitchRule {
  startsOn?: boolean;
  // how long after the press the change comes, each way
  onDelaySeconds?: number;
  offDelaySeconds?: number;
  // how long after a change it can't be turned on, and off
  onRestSeconds?: number;
  offRestSeconds?: number;
  // the state it goes back to by itself after this long, for an alarm that ends or a door that shuts
  returns?: { to: Want; afterSeconds: number };
}

export interface DelayedSwitchState extends Turned {
  readonly isOn: boolean;
  // the room's clock at the last change
  readonly since: number;
  // the room's clock when the change under way comes; null when none is
  readonly dueAt: number | null;
}

export interface SwitchView {
  isOn: boolean;
  // seconds until it changes, null when no change is under way
  changesIn: number | null;
}

export type SwitchRefusal = "notAllowed" | "resting" | "alreadySo";
export type SwitchAnswer = { sent: true } | { sent: false; refusal: SwitchRefusal; explanation: string };

export interface DelayedSwitchOptions<Name extends string> {
  // the space-state key of the record, and the one-shot tag presses travel under
  path: string;
  tag: string;
  // one for each area or system, however many levers in the scene work it
  switches: Readonly<Record<Name, DelayedSwitchRule>>;
  // anyone may, when left out
  allowed?(name: Name, want: Want, uid: string): boolean;
}

export interface DelayedSwitches<Name extends string> {
  // asking for the state it is in calls off a change under way
  turn(name: Name, want: Want): SwitchAnswer;
  view(name: Name): SwitchView;
  // tells the listener every switch at once, then each one as it changes; `live` is false for how things already stood
  subscribe(listener: (name: Name, view: SwitchView, live: boolean) => void): () => void;
  // the host's own, for a round that starts afresh; false on any other page
  reset(): boolean;
  dispose(): void;
}

const isWanted = (state: DelayedSwitchState, want: Want): boolean =>
  state.isOn === (want === "on") ? state.dueAt === null : state.dueAt !== null;

function refusalOf(rule: DelayedSwitchRule, state: DelayedSwitchState, want: Want, now: number): SwitchRefusal | null {
  if (isWanted(state, want)) return "alreadySo";
  const rest = (want === "on" ? rule.onRestSeconds : rule.offRestSeconds) ?? 0;
  const isResting = state.since > 0 && now - state.since < rest * 1000;
  return isResting && state.dueAt === null ? "resting" : null;
}

const changed = (state: DelayedSwitchState, isOn: boolean, now: number): DelayedSwitchState => ({
  ...state,
  isOn,
  since: now,
  dueAt: null,
});

export function turned(rule: DelayedSwitchRule, state: DelayedSwitchState, want: Want, now: number): DelayedSwitchState {
  if (refusalOf(rule, state, want, now) !== null) return state;
  if (state.dueAt !== null) return { ...state, dueAt: null };
  const delay = (want === "on" ? rule.onDelaySeconds : rule.offDelaySeconds) ?? 0;
  return delay > 0 ? { ...state, dueAt: now + delay * 1000 } : changed(state, want === "on", now);
}

export function ticked(rule: DelayedSwitchRule, state: DelayedSwitchState, now: number): DelayedSwitchState {
  if (state.dueAt !== null) return now >= state.dueAt ? changed(state, !state.isOn, now) : state;
  const { returns } = rule;
  const isDue =
    returns && state.since > 0 && state.isOn !== (returns.to === "on") && now - state.since >= returns.afterSeconds * 1000;
  return isDue ? changed(state, !state.isOn, now) : state;
}

function readState({ turn, isOn, since, dueAt }: Record<string, unknown>): DelayedSwitchState | null {
  const isWhole = isCount(turn) && typeof isOn === "boolean" && isNumber(since) && (dueAt === null || isNumber(dueAt));
  return isWhole ? { turn, isOn, since, dueAt } : null;
}

// Switches that change a whole area some time after the press, the same for everyone; what the change does is the world's.
export async function wireDelayedSwitches<Name extends string>(
  scene: BS.Scene,
  store: Store,
  room: HostedRoom,
  { path, tag, switches, allowed = () => true }: DelayedSwitchOptions<Name>,
): Promise<DelayedSwitches<Name>> {
  const names = Object.keys(switches) as Name[];
  const start = (name: Name): DelayedSwitchState => ({ turn: 0, isOn: switches[name].startsOn === true, since: 0, dueAt: null });
  const shared = await wireNamedThings<Name, DelayedSwitchState, Want>(scene, store, room, {
    path,
    tag,
    feature: "Delayed switches",
    initial: Object.fromEntries(names.map((name) => [name, start(name)])) as Record<Name, DelayedSwitchState>,
    wants: WANTS,
    read: readState,
    press: (name, state, want, uid, now) => (allowed(name, want, uid) ? turned(switches[name], state, want, now) : state),
    pass: (name, state, now) => ticked(switches[name], state, now),
  });
  const viewOf = ({ isOn, dueAt }: DelayedSwitchState): SwitchView => ({
    isOn,
    changesIn: dueAt === null ? null : Math.max(0, (dueAt - shared.now()) / 1000),
  });
  return {
    turn(name, want) {
      const uid = room.me();
      const isAllowed = uid !== undefined && allowed(name, want, uid);
      const refusal = isAllowed ? refusalOf(switches[name], shared.state(name), want, shared.now()) : "notAllowed";
      if (refusal !== null) return { sent: false, refusal, explanation: TEXT.delayedSwitches.refusals[refusal] };
      shared.ask(name, want);
      return { sent: true };
    },
    view: (name) => viewOf(shared.state(name)),
    subscribe: (listener) => shared.subscribe((name, state, live) => listener(name, viewOf(state), live)),
    reset: shared.reset,
    dispose: shared.dispose,
  };
}
