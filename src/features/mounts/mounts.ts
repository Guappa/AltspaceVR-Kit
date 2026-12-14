import { guardOwned, hostTenure, type OwnedKey } from "../../net/owned.ts";
import { wireRequests } from "../../net/requests.ts";
import type { HostedRoom } from "../../net/room.ts";
import { readTagged, senderOf } from "../../sdk/oneShots.ts";
import type { Store } from "../../sdk/store.ts";
import { TEXT } from "../../text.ts";
import {
  type AppControl,
  type ControlIntents,
  type ControlScheme,
  type ControlSchemeName,
  DEFAULT_CONTROL_SCHEME,
  resolveScheme,
  takenControls,
} from "../controls/schemes.ts";
import { homeDue, MOUNT_TIMING, type MountTiming, releaseDue, servedMount } from "./host.ts";
import { DRIVE_INTENTS, type DriveIntent, INTENT_SENDS_PER_SECOND, linkIntents } from "./intentLink.ts";
import { freeMount, type MountRecord, type MountRequest, mountAnswered, readMountRecord, readMountRequest } from "./record.ts";

// the messages a mount's drive graph listens for, each as the Return ID `${graph}:${message}`
export type MountGraphMessage = "ride" | "home" | DriveIntent;

export interface MountOptions {
  // the space-state key under which the host keeps one rider lock per mount
  path: string;
  // the one-shot tag; requests travel as `${tag}:ask` and the rider's beat as `${tag}:beat`
  tag: string;
  // each mount's graph name, the start of every Return ID its drive graph listens for
  graphs: readonly string[];
  timing?: Partial<MountTiming>;
  sendsPerSecond?: number;
  // the scheme the rider steers with (watchControls' own), so the app stops using the controls it takes over
  scheme?: ControlSchemeName | ControlScheme;
  // while riding, the app's own use of the scheme's sticks, A, B and throttle trigger is blocked; off leaves both at work
  blockWhileRiding?: boolean;
}

export interface MountView {
  mount: number;
  ride: number;
  rider: string | null;
  riderName: string | null;
  // this page's player rides it
  mine: boolean;
  // this page asked to ride it and the host hasn't answered yet
  asking: boolean;
}

export interface Mounts {
  ride(mount: number): void;
  dismount(): void;
  // the player's intents, from watchControls or the world's own buttons; only the ridden mount's graph hears them
  steer(intents: ControlIntents): void;
  view(mount: number): MountView;
  // the mount this page's player rides, if any
  riding(): number | null;
  dispose(): void;
}

type MountScene = Pick<BS.Scene, "On" | "Off" | "OneShot" | "SendToVisualScripting"> &
  Partial<Pick<BS.Scene, `SetBlock${AppControl}`>>;

// where a record a page acts on came from: its own load, the host (this page, or its predecessor), or the room's space state
type RecordSource = "boot" | "host" | "room";

const FEATURE = "Mount";
const CHECK_MS = 1000;
// a seat's own teleport on sitting lands within this; another teleport in it moves the rider off only if it lands away from the seat
const SIT_SETTLE_MS = 2000;
// a teleport landing within this of where the seat put the rider is the seat's own settling, not a move off it
const SEAT_REACH_METRES = 1.5;
// any player can write space state and the host puts its own record back within this, so a rider gets off only once it stays
const RESTORE_WAIT_MS = 2000;

interface Riding {
  mount: number;
  ride: number;
  since: number;
  // where the seat's own teleport put the rider, once it has
  seatedAt: BS.VectorValue | null;
}

const distance = (from: BS.VectorValue, to: BS.VectorValue): number => Math.hypot(from.x - to.x, from.y - to.y, from.z - to.z);

// Mounts one player rides at a time, the lock held through the host; the ride itself is the mount's own graph's.
export async function wireMounts(scene: BS.Scene, store: Store, room: HostedRoom, options: MountOptions): Promise<Mounts> {
  const timing = { ...MOUNT_TIMING, ...options.timing };
  const sendsPerSecond = options.sendsPerSecond ?? INTENT_SENDS_PER_SECOND;
  if (!(Number.isFinite(sendsPerSecond) && sendsPerSecond > 0)) throw new Error(TEXT.mounts.badSendsPerSecond(sendsPerSecond));
  const blocking = options.blockWhileRiding ?? true;
  const blockers = takenControls(resolveScheme(options.scheme ?? DEFAULT_CONTROL_SCHEME)).map(
    (control) => `SetBlock${control}` as const,
  );
  const app: MountScene = scene;
  const mounts = [...options.graphs.keys()];
  const records: MountRecord[] = mounts.map(() => freeMount());
  const bootedAt = Date.now();
  const heardAt = mounts.map(() => bootedAt);
  const freeSince = mounts.map(() => bootedAt);
  const sentHomeAfter: (number | null)[] = mounts.map(() => null);
  let riding: Riding | null = null;
  let asked: MountRequest | null = null;
  let exitHeld = false;
  // when the room's record stopped showing this page's ride, before the host had a chance to put it back
  let doubtedAt: number | null = null;
  // the ride this page got off once the room's record moved on, which the host putting it back gets the rider on again
  let dropped: { mount: number; ride: number } | null = null;
  const tenure = hostTenure(room);
  let blockWarned = false;
  let disposed = false;

  const tell = (mount: number, message: MountGraphMessage, value: number): void => {
    void app.SendToVisualScripting(`${options.graphs[mount]}:${message}`, value);
  };
  const link = linkIntents((intent, value) => {
    if (riding) tell(riding.mount, intent, value);
  }, sendsPerSecond);
  const block = (blocked: boolean): void => {
    if (!blocking) return;
    const missing = blockers.filter((setter) => typeof app[setter] !== "function");
    if (missing.length > 0 && !blockWarned) {
      blockWarned = true;
      const members = missing.map((setter) => `Scene#${setter}`);
      console.warn(TEXT.capabilities.missing("inputBlocking", members, TEXT.capabilities.without.inputBlocking));
    }
    for (const setter of blockers) void app[setter]?.(blocked);
  };

  // the outgoing host's grant can land after the handover, and putting the older record back would throw its rider off
  const fromPredecessor = (mount: number, value: unknown): boolean => {
    if (!tenure.justTookOver()) return false;
    const record = readMountRecord(value);
    return record !== null && record.ride > records[mount]!.ride;
  };

  const keys: OwnedKey[] = mounts.map((mount) => ({
    path: `${options.path}.${mount}`,
    feature: FEATURE,
    current: () => records[mount],
    adopts: (value) => fromPredecessor(mount, value),
  }));
  const owned = guardOwned(store, room, keys);
  const ridesAnother = (uid: string | undefined, mount: number): boolean =>
    records.some((record, index) => index !== mount && record.rider !== null && record.rider === uid);
  const askerFacts = (mount: number) => {
    const { rider } = records[mount]!;
    return {
      me: room.me(),
      ridesAnother: ridesAnother(room.me(), mount),
      riderPresent: rider !== null && room.room().has(rider),
    };
  };
  const requests = wireRequests(scene, room, {
    tag: `${options.tag}:ask`,
    read: (message) => readMountRequest(message, mounts.length),
    // a ride asked for again replaces the earlier press, which then needs sending no more
    answered: (request) =>
      (request.want === "ride" && request !== asked) ||
      mountAnswered(request, records[request.mount]!, askerFacts(request.mount)),
  });

  const beat = (): void => {
    if (!riding) return;
    heardAt[riding.mount] = Date.now();
    void app.OneShot({ tag: `${options.tag}:beat`, mount: riding.mount, ride: riding.ride });
  };

  const ask = (mount: number, ride: number): void => {
    asked = { mount, want: "ride", ride };
    requests.send(asked);
  };

  const getOn = (mount: number, ride: number): void => {
    riding = { mount, ride, since: Date.now(), seatedAt: null };
    asked = null;
    doubtedAt = null;
    dropped = null;
    link.reset();
    tell(mount, "ride", 1);
    block(true);
    beat();
  };

  const getOff = (): Riding | null => {
    const was = riding;
    if (!was) return null;
    riding = null;
    doubtedAt = null;
    link.reset();
    tell(was.mount, "ride", 0);
    block(false);
    return was;
  };

  const leave = (was: Riding | null): void => {
    if (was) requests.send({ mount: was.mount, want: "leave", ride: was.ride });
  };

  // a page loaded mid-ride finds the seat taken and the graph's inputs where the last page left them
  const letGoFromBefore = (mount: number, ride: number): void => {
    console.log(TEXT.mounts.notAsked(mount));
    tell(mount, "ride", 0);
    for (const intent of DRIVE_INTENTS) tell(mount, intent, 0);
    requests.send({ mount, want: "leave", ride });
  };

  const followOwnRide = (record: MountRecord, ride: Riding, source: RecordSource, now: number): void => {
    if (record.rider === room.me() && record.ride === ride.ride) doubtedAt = null;
    else if (source === "room") doubtedAt ??= now;
    else getOff();
  };

  const followAsk = (mount: number, record: MountRecord, previous: MountRecord, request: MountRequest): void => {
    const me = room.me();
    if (record.rider === me && record.ride === request.ride) getOn(mount, record.ride);
    else if (record.ride >= request.ride || (record.rider !== null && record.rider !== me && room.room().has(record.rider)))
      asked = null;
    // the host turned the ask down while the leaver still held the mount, so it goes again now it is free
    else if (record.rider === null && previous.rider !== null) ask(mount, request.ride);
  };

  const followUnasked = (mount: number, ride: number, source: RecordSource): void => {
    if (dropped?.mount === mount && dropped.ride === ride) getOn(mount, ride);
    else if (source === "boot") letGoFromBefore(mount, ride);
  };

  const sync = (mount: number, previous: MountRecord, source: RecordSource): void => {
    if (disposed) return;
    const record = records[mount]!;
    const now = Date.now();
    if (record.rider !== previous.rider || record.ride !== previous.ride) {
      heardAt[mount] = now;
      if (record.rider === null) freeSince[mount] = now;
    }
    if (dropped?.mount === mount && record.ride !== dropped.ride) dropped = null;
    if (riding?.mount === mount) followOwnRide(record, riding, source, now);
    if (asked?.mount === mount) followAsk(mount, record, previous, asked);
    if (record.rider === room.me() && riding?.mount !== mount) followUnasked(mount, record.ride, source);
  };

  const settleDoubt = (now: number): void => {
    if (!riding || doubtedAt === null || now - doubtedAt < RESTORE_WAIT_MS) return;
    dropped = { mount: riding.mount, ride: riding.ride };
    getOff();
  };

  const apply = (mount: number, next: MountRecord): void => {
    const previous = records[mount]!;
    records[mount] = next;
    sync(mount, previous, "host");
    void owned.write(keys[mount]!, next);
  };

  block(false);
  for (const mount of mounts) {
    const path = keys[mount]!.path;
    records[mount] = readMountRecord(await store.read(path, FEATURE)) ?? freeMount();
    sync(mount, freeMount(), "boot");
    store.watch(path, (value) => {
      if (disposed) return;
      const adopted = room.isHost() && fromPredecessor(mount, value);
      // the host's own record is the newest; an echo of an older write of its own would only turn it back
      if (room.isHost() && !adopted) return;
      const previous = records[mount]!;
      records[mount] = readMountRecord(value) ?? freeMount();
      sync(mount, previous, adopted ? "host" : "room");
    });
  }

  requests.serve((request, by) => {
    if (disposed) return;
    const next = servedMount(records[request.mount]!, request, by, ridesAnother(by, request.mount));
    if (next === null) {
      console.log(TEXT.mounts.turnedDown(request.want, request.mount, room.nameOf(by)));
      return;
    }
    apply(request.mount, next);
  });

  const hearBeat = (event: CustomEvent<BS.OneShotDetail>): void => {
    const message = readTagged(event.detail.data, `${options.tag}:beat`);
    const sender = senderOf(scene, event.detail.fromId);
    if (!message || !sender) return;
    const record = records[message.mount as number];
    if (record && record.rider === sender.uid && record.ride === message.ride) heardAt[message.mount as number] = Date.now();
  };
  app.On("one-shot", hearBeat);

  // the first teleport while settling is the seat's own; one landing away from it, or any after settling, moves the rider off
  const movedOff = (event: CustomEvent<BS.TeleportDetail>): void => {
    if (!riding) return;
    const landed = event.detail.position;
    if (Date.now() - riding.since < SIT_SETTLE_MS) {
      if (riding.seatedAt === null) {
        riding.seatedAt = landed;
        return;
      }
      if (distance(landed, riding.seatedAt) <= SEAT_REACH_METRES) return;
    }
    console.log(TEXT.mounts.movedOff(riding.mount));
    leave(getOff());
  };
  app.On("player-teleported", movedOff);

  const tend = (now: number): void => {
    for (const mount of mounts) {
      const record = records[mount]!;
      const facts = { present: record.rider !== null && room.room().has(record.rider), silentMs: now - heardAt[mount]! };
      if (releaseDue(record, facts, timing)) {
        console.log(TEXT.mounts.released(mount, room.nameOf(record.rider!)));
        apply(mount, freeMount(record.ride));
        continue;
      }
      if (!homeDue(record, { freeForMs: now - freeSince[mount]!, sentHomeAfter: sentHomeAfter[mount]! }, timing)) continue;
      sentHomeAfter[mount] = record.ride;
      console.log(TEXT.mounts.sentHome(mount, timing.homeAfterSeconds));
      tell(mount, "home", 1);
    }
  };

  const checkTimer = setInterval(() => {
    const now = Date.now();
    tenure.mark();
    settleDoubt(now);
    if (room.isHost()) tend(now);
  }, CHECK_MS);
  const beatTimer = setInterval(beat, timing.beatSeconds * 1000);

  return {
    ride(mount) {
      const record = records[mount]!;
      if (riding) {
        console.log(TEXT.mounts.ridesAnother(mount, riding.mount));
        return;
      }
      if (record.rider !== null && room.room().has(record.rider)) {
        console.log(TEXT.mounts.taken(mount, room.nameOf(record.rider)));
        return;
      }
      ask(mount, record.ride + 1);
    },
    dismount() {
      leave(getOff());
    },
    steer(intents) {
      const exitPressed = intents.exit && !exitHeld;
      exitHeld = intents.exit;
      if (exitPressed && riding) {
        leave(getOff());
        return;
      }
      if (riding) link.set(intents);
    },
    view(mount) {
      const record = records[mount]!;
      return {
        mount,
        ride: record.ride,
        rider: record.rider,
        riderName: record.rider === null ? null : room.nameOf(record.rider),
        mine: riding?.mount === mount,
        asking: asked?.mount === mount,
      };
    },
    riding: () => riding?.mount ?? null,
    dispose() {
      leave(getOff());
      asked = null;
      disposed = true;
      clearInterval(checkTimer);
      clearInterval(beatTimer);
      link.dispose();
      owned.dispose();
      app.Off("one-shot", hearBeat);
      app.Off("player-teleported", movedOff);
    },
  };
}
