import { isCount } from "../../math/readers.ts";
import { wireHostedRecord } from "../../net/hostedRecord.ts";
import type { HostedRoom } from "../../net/room.ts";
import type { Store } from "../../sdk/store.ts";

// what every named thing carries: a count of its changes, so a press sent twice or overtaken by another's is told apart
export interface Turned {
  readonly turn: number;
}

type ThingsRecord<Name extends string, State extends Turned> = Readonly<Record<Name, State>>;

interface ThingRequest<Name extends string, Want extends string> {
  name: Name;
  want: Want;
  // the thing's turn as the player saw it
  turn: number;
}

export interface NamedThingsOptions<Name extends string, State extends Turned, Want extends string> {
  // the space-state key of the record, and the one-shot tag presses travel under
  path: string;
  tag: string;
  feature: string;
  initial: ThingsRecord<Name, State>;
  wants: readonly Want[];
  read(stored: Record<string, unknown>): State | null;
  // the state a press leads to; the same state turns it down
  press(name: Name, state: State, want: Want, uid: string, now: number): State;
  // what time alone changes
  pass(name: Name, state: State, now: number): State;
}

export type ThingListener<Name extends string, State> = (name: Name, state: State, live: boolean) => void;

export interface NamedThings<Name extends string, State extends Turned, Want extends string> {
  state(name: Name): State;
  now(): number;
  ask(name: Name, want: Want): void;
  // the host's own change; false on any other page and when nothing changes
  change(name: Name, rule: (state: State, now: number) => State): boolean;
  // the host's own, for a round that starts afresh: everything as the world starts it; false on any other page
  reset(): boolean;
  // tells the listener every thing at once, then each one as it changes
  subscribe(listener: ThingListener<Name, State>): () => void;
  dispose(): void;
}

// Things that each keep a small state the host decides, in one record: a press is served once, against the state its player saw.
export async function wireNamedThings<Name extends string, State extends Turned, Want extends string>(
  scene: BS.Scene,
  store: Store,
  room: HostedRoom,
  options: NamedThingsOptions<Name, State, Want>,
): Promise<NamedThings<Name, State, Want>> {
  type Things = ThingsRecord<Name, State>;
  const names = Object.keys(options.initial) as Name[];
  const withState = (things: Things, name: Name, state: State): Things => {
    if (state === things[name]) return things;
    return { ...things, [name]: { ...state, turn: things[name].turn + 1 } };
  };
  const record = await wireHostedRecord<Things, ThingRequest<Name, Want>>(scene, store, room, {
    path: options.path,
    tag: options.tag,
    feature: options.feature,
    initial: options.initial,
    read(stored) {
      if (stored === null || typeof stored !== "object") return null;
      // a thing the record doesn't have, or has wrong, is as the world starts it, so a page with a new one still reads the rest
      const states = names.map((name) => {
        const state = (stored as Record<string, unknown>)[name];
        const read = state !== null && typeof state === "object" ? options.read(state as Record<string, unknown>) : null;
        return [name, read ?? options.initial[name]];
      });
      return Object.fromEntries(states) as Things;
    },
    readRequest({ name, want, turn }) {
      const isKnown = names.includes(name as Name) && options.wants.includes(want as Want) && isCount(turn);
      return isKnown ? { name: name as Name, want: want as Want, turn } : null;
    },
    answered: ({ name, turn }, things) => things[name].turn !== turn,
    serve: (things, { name, want, turn }, { uid }, now) =>
      things[name].turn === turn ? withState(things, name, options.press(name, things[name], want, uid, now)) : things,
    step: (things, now) => names.reduce((passed, name) => withState(passed, name, options.pass(name, passed[name], now)), things),
  });
  return {
    state: (name) => record.value()[name],
    now: record.now,
    ask: (name, want) => record.ask({ name, want, turn: record.value()[name].turn }),
    change: (name, rule) => record.change((things, now) => withState(things, name, rule(things[name], now))),
    reset: () => record.change((things) => names.reduce((left, name) => withState(left, name, options.initial[name]), things)),
    subscribe: (listener) =>
      record.subscribe((things, previous, live) => {
        for (const name of names) if (things[name].turn !== previous?.[name].turn) listener(name, things[name], live);
      }),
    dispose: record.dispose,
  };
}
