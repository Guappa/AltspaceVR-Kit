import { isCount, isNumber } from "../math/readers.ts";
import { ownsWorld } from "../sdk/roles.ts";
import { type Store, sameStoredValue } from "../sdk/store.ts";
import { TEXT } from "../text.ts";
import { fromRoomHost, guardOwned, hostTenure, type OwnedKey } from "./owned.ts";
import { type Requests, wireRequests } from "./requests.ts";
import type { HostedRoom } from "./room.ts";

export interface Asker {
  uid: string;
  // the app's word that the world's owner asked
  owner: boolean;
}

export interface HostedRecordOptions<Value extends object, Request extends object> {
  // the space-state key of the record
  path: string;
  // the one-shot tag players' requests travel under
  tag: string;
  feature: string;
  // what the room holds before anyone changes it, the same on every page
  initial: Value;
  // checks what another page wrote; null when it can't be used
  read(stored: unknown): Value | null;
  // the form the room stores and `read` takes back, for a value with a shorter one; left out, the value as it is
  pack?(value: Value): unknown;
  readRequest(message: Record<string, unknown>): Request | null;
  // whether the value already shows what the request asks for, so it needs sending no more
  answered(request: Request, value: Value): boolean;
  // a request that is sent no more, answered or not
  dropped?(request: Request): void;
  // the value the request leads to; the same value turns it down
  serve(value: Value, request: Request, asker: Asker, now: number): Value;
  // the host's own step, twice a second; the same value changes nothing
  step?(value: Value, now: number): Value;
}

export type RecordListener<Value> = (value: Value, previous: Value | null, live: boolean) => void;

export interface HostedRecord<Value extends object, Request extends object> {
  value(): Value;
  // milliseconds on the room's one clock, the host's as this page last heard it, which every time in the value is on
  now(): number;
  ask(request: Request): void;
  // whether the app says this page's player owns the world, null until it has
  ownsHere(): boolean | null;
  // the host's own change; false on any other page, or when the rule returns the same value
  change(rule: (value: Value, now: number) => Value): boolean;
  // tells the listener the value at once, then every change
  subscribe(listener: RecordListener<Value>): () => void;
  dispose(): void;
}

interface Envelope {
  serial: number;
  value: unknown;
}

export const HOST_STEP_MS = 500;
// how often the host says its clock, so a player who has just joined counts right within this
const CLOCK_EVERY_MS = 3000;
// the least of the last few is the one the network held up least
const CLOCK_SAMPLES = 5;

function readEnvelope(text: unknown): Envelope | null {
  if (typeof text !== "string") return null;
  try {
    const { serial, value } = JSON.parse(text) as Record<string, unknown>;
    return isCount(serial) ? { serial, value } : null;
  } catch {
    return null;
  }
}

// One value the host keeps for the room: players ask for changes, the host decides, and a new host carries it on.
export async function wireHostedRecord<Value extends object, Request extends object>(
  scene: BS.Scene,
  store: Store,
  room: HostedRoom,
  options: HostedRecordOptions<Value, Request>,
): Promise<HostedRecord<Value, Request>> {
  let value = options.initial;
  let serial = 0;
  // how far this page's clock is ahead of the room's; clocks count as equal until the host is heard live
  let aheadMs = 0;
  // one text rather than an object, which would reach the other pages a leaf at a time and lose its nulls
  const packed = (next: Value): string => JSON.stringify({ serial, value: options.pack ? options.pack(next) : next });
  let stored = packed(value);
  let ownsHere: boolean | null = null;
  let disposed = false;
  const tenure = hostTenure(room);
  const listeners = new Map<object, RecordListener<Value>>();
  const now = (): number => Date.now() - aheadMs;
  const decides = (): boolean => !disposed && room.isHost() && !room.watchOnly;

  const show = (next: Value, live: boolean): void => {
    const previous = value;
    value = next;
    for (const listener of [...listeners.values()]) listener(next, previous, live);
  };
  const follow = (text: unknown, live: boolean): boolean => {
    const envelope = readEnvelope(text);
    const next = envelope && options.read(envelope.value);
    if (!envelope || !next) return false;
    stored = text as string;
    serial = envelope.serial;
    show(next, live);
    return true;
  };

  const key: OwnedKey = {
    path: options.path,
    feature: options.feature,
    current: () => stored,
    // the outgoing host's last change can land just after the handover
    adopts: (text) => tenure.justTookOver() && (readEnvelope(text)?.serial ?? 0) > serial && follow(text, true),
  };
  const owned = guardOwned(store, room, [key]);
  const change = (rule: (value: Value, now: number) => Value): boolean => {
    if (!decides()) return false;
    const next = rule(value, now());
    if (next === value) return false;
    serial += 1;
    stored = packed(next);
    void owned.write(key, stored);
    show(next, true);
    return true;
  };

  const ownership = ownsWorld(scene);
  void ownership.then((owns) => {
    ownsHere = owns;
  });
  const requests: Requests<Request> = wireRequests(scene, room, {
    tag: options.tag,
    read: options.readRequest,
    answered: (request) => options.answered(request, value),
    dropped: (request) => options.dropped?.(request),
    needsAdmin: true,
    ownership,
  });
  requests.serve((request, by, fromAdmin) => {
    const asker = { uid: by, owner: fromAdmin === true };
    if (!change((current, at) => options.serve(current, request, asker, at)))
      console.log(TEXT.hostedRecords.turnedDown(options.feature, room.nameOf(by), JSON.stringify(request)));
  });

  follow(await store.read(options.path, options.feature), false);
  store.watch(options.path, (text, live) => {
    if (!disposed && !room.isHost() && !sameStoredValue(text, stored)) follow(text, live);
  });
  const clockTag = `${options.tag}:clock`;
  let clockSamples: number[] = [];
  let clockSaidAt = 0;
  const hearClock = ({ detail }: CustomEvent<BS.OneShotDetail>): void => {
    const at = fromRoomHost(scene, room, detail, clockTag)?.message.at;
    if (room.isHost() || !isNumber(at)) return;
    clockSamples = [...clockSamples, Date.now() - at].slice(-CLOCK_SAMPLES);
    aheadMs = Math.min(...clockSamples);
  };
  scene.On("one-shot", hearClock);
  const sayClock = (): void => {
    if (!decides() || Date.now() - clockSaidAt < CLOCK_EVERY_MS) return;
    clockSaidAt = Date.now();
    // one that is lost is made up for by the next
    void scene.OneShot({ tag: clockTag, at: now() }).catch(() => undefined);
  };
  const stepTimer = setInterval(() => {
    tenure.mark();
    sayClock();
    if (options.step) change(options.step);
  }, HOST_STEP_MS);

  return {
    value: () => value,
    now,
    ask: (request) => requests.send(request),
    ownsHere: () => ownsHere,
    change,
    subscribe(listener) {
      const subscription = {};
      listeners.set(subscription, listener);
      listener(value, null, false);
      return () => {
        listeners.delete(subscription);
      };
    },
    dispose() {
      disposed = true;
      listeners.clear();
      clearInterval(stepTimer);
      scene.Off("one-shot", hearClock);
      requests.dispose();
      owned.dispose();
    },
  };
}
