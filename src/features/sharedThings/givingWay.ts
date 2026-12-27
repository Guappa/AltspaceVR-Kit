import { isCount, isNumber } from "../../math/readers.ts";
import type { HostedRoom } from "../../net/room.ts";
import type { Store } from "../../sdk/store.ts";
import { TEXT } from "../../text.ts";
import { type Turned, wireNamedThings } from "./namedThings.ts";

const WANTS = ["try", "close", "open"] as const;
type Want = (typeof WANTS)[number];
const STANDINGS = ["closed", "giving", "open"] as const;

export interface GivesWayRule {
  // how many tries it takes; 1 gives way at the first
  tries: number;
  // the least time between two tries, whoever makes them
  pauseSeconds?: number;
  // tries nobody follows up are forgotten after this long; left out, they count until it opens
  forgetSeconds?: number;
  // how long it takes to give way after the last try, for a safe that whirs or a machine that warms up
  waitSeconds?: number;
  // how long it stays open before it closes by itself; left out, it stays open until someone closes it
  closesAfterSeconds?: number;
  // how long it can't be closed again after it gave way, and after someone opened it who may
  mendSeconds?: number;
  restSeconds?: number;
  startsOpen?: boolean;
}

export interface GivesWayState extends Turned {
  readonly standing: (typeof STANDINGS)[number];
  readonly tries: number;
  // the room's clock at the last try or change
  readonly since: number;
  // until then it can't be closed
  readonly restsUntil: number;
}

export type GivesWayRefusal = "notAllowed" | "tooSoon" | "resting" | "alreadySo";
export type GivesWayAnswer = { sent: true } | { sent: false; refusal: GivesWayRefusal; explanation: string };

export interface GivesWayOptions<Name extends string> {
  // the space-state key of the record, and the one-shot tag presses travel under
  path: string;
  tag: string;
  things: Readonly<Record<Name, GivesWayRule>>;
  // who may do what: `open` is for those who need no tries (a key, the inside of a door); everyone may try and close, and nobody open, when left out
  allowed?(name: Name, want: Want, uid: string): boolean;
}

export interface GivingWay<Name extends string> {
  attempt(name: Name): GivesWayAnswer;
  close(name: Name): GivesWayAnswer;
  open(name: Name): GivesWayAnswer;
  state(name: Name): GivesWayState;
  // tells the listener every thing at once, then each one as it changes; `live` is false for how things already stood
  subscribe(listener: (name: Name, state: GivesWayState, live: boolean) => void): () => void;
  // the host's own, for a round that starts afresh; false on any other page
  reset(): boolean;
  dispose(): void;
}

const seconds = (count = 0): number => count * 1000;

function refusalOf(rule: GivesWayRule, state: GivesWayState, want: Want, now: number): GivesWayRefusal | null {
  if (want === "close") {
    if (state.standing === "closed") return "alreadySo";
    return now < state.restsUntil ? "resting" : null;
  }
  if (state.standing === "open" || (want === "try" && state.standing === "giving")) return "alreadySo";
  return want === "try" && state.tries > 0 && now - state.since < seconds(rule.pauseSeconds) ? "tooSoon" : null;
}

const opened = (state: GivesWayState, now: number, restSeconds = 0): GivesWayState => ({
  ...state,
  standing: "open",
  tries: 0,
  since: now,
  restsUntil: now + seconds(restSeconds),
});

export function pressed(rule: GivesWayRule, state: GivesWayState, want: Want, now: number): GivesWayState {
  if (refusalOf(rule, state, want, now) !== null) return state;
  if (want === "close") return { ...state, standing: "closed", tries: 0, since: now };
  if (want === "open") return opened(state, now, rule.restSeconds);
  const tried = { ...state, tries: state.tries + 1, since: now };
  if (tried.tries < rule.tries) return tried;
  return rule.waitSeconds ? { ...tried, standing: "giving" } : opened(tried, now, rule.mendSeconds);
}

export function settled(rule: GivesWayRule, state: GivesWayState, now: number): GivesWayState {
  const isPast = (limit: number | undefined): boolean => limit !== undefined && now - state.since >= seconds(limit);
  if (state.standing === "giving") return isPast(rule.waitSeconds) ? opened(state, now, rule.mendSeconds) : state;
  if (state.standing === "open")
    return state.since > 0 && isPast(rule.closesAfterSeconds) ? { ...state, standing: "closed", since: now } : state;
  return state.tries > 0 && isPast(rule.forgetSeconds) ? { ...state, tries: 0 } : state;
}

function readState({ turn, standing, tries, since, restsUntil }: Record<string, unknown>): GivesWayState | null {
  if (!isCount(turn) || !isCount(tries) || !isNumber(since) || !isNumber(restsUntil)) return null;
  const known = STANDINGS.find((name) => name === standing);
  return known ? { turn, standing: known, tries, since, restsUntil } : null;
}

// Things that hold until they have been tried often enough or long enough, the same for everyone.
export async function wireGivingWay<Name extends string>(
  scene: BS.Scene,
  store: Store,
  room: HostedRoom,
  { path, tag, things, allowed = (_name, want) => want !== "open" }: GivesWayOptions<Name>,
): Promise<GivingWay<Name>> {
  const names = Object.keys(things) as Name[];
  const bad = names.filter((name) => !Number.isInteger(things[name].tries) || things[name].tries < 1);
  if (bad.length > 0) throw new Error(TEXT.givingWay.badTries(bad));
  const start = (name: Name): GivesWayState => ({
    turn: 0,
    standing: things[name].startsOpen ? "open" : "closed",
    tries: 0,
    since: 0,
    restsUntil: 0,
  });
  const shared = await wireNamedThings<Name, GivesWayState, Want>(scene, store, room, {
    path,
    tag,
    feature: "Giving way",
    initial: Object.fromEntries(names.map((name) => [name, start(name)])) as Record<Name, GivesWayState>,
    wants: WANTS,
    read: readState,
    press: (name, state, want, uid, now) => (allowed(name, want, uid) ? pressed(things[name], state, want, now) : state),
    pass: (name, state, now) => settled(things[name], state, now),
  });
  const ask = (name: Name, want: Want): GivesWayAnswer => {
    const uid = room.me();
    const isAllowed = uid !== undefined && allowed(name, want, uid);
    const refusal = isAllowed ? refusalOf(things[name], shared.state(name), want, shared.now()) : "notAllowed";
    if (refusal !== null) return { sent: false, refusal, explanation: TEXT.givingWay.refusals[refusal] };
    shared.ask(name, want);
    return { sent: true };
  };
  return {
    attempt: (name) => ask(name, "try"),
    close: (name) => ask(name, "close"),
    open: (name) => ask(name, "open"),
    state: shared.state,
    subscribe: shared.subscribe,
    reset: shared.reset,
    dispose: shared.dispose,
  };
}
