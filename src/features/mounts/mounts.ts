import { guardOwned, hostTenure, type OwnedKey } from "../../net/owned.ts";
import { wireRequests } from "../../net/requests.ts";
import { CLAIM_MS, type HostedRoom, ROOM_SETTLE_MS } from "../../net/room.ts";
import { readTagged, senderOf } from "../../sdk/oneShots.ts";
import type { Store } from "../../sdk/store.ts";
import { TEXT } from "../../text.ts";
import { watchControls } from "../controls/controls.ts";
import { withWheel } from "../controls/wheel.ts";
import {
  type AppControl,
  type ControlIntents,
  type ControlScheme,
  type ControlSchemeName,
  DEFAULT_CONTROL_SCHEME,
  NEUTRAL_INTENTS,
  resolveScheme,
  takenControls,
} from "../controls/schemes.ts";
import { homeDue, MOUNT_TIMING, type MountTiming, releaseDue, servedMount } from "./host.ts";
import { DRIVE_INTENTS, type DriveIntent, INTENT_SENDS_PER_SECOND, linkIntents } from "./intentLink.ts";
import { freeMount, type MountRecord, type MountRequest, mountAnswered, readMountRecord, readMountRequest } from "./record.ts";

// the messages a mount's drive graph listens for, each as the Return ID `${graph}:${message}`
export type MountGraphMessage = "ride" | "home" | "claim" | DriveIntent;

// the text `${graph}:left` a drive graph sends the page with Send Page Message when its seat stands the rider on its own
const RIDER_LEFT = "left";

export interface MountOptions {
  // the space-state key under which the host keeps one rider lock per mount
  path: string;
  // the one-shot tag; requests travel as `${tag}:ask` and the rider's beat as `${tag}:beat`
  tag: string;
  // each mount's graph name, the start of every Return ID its drive graph listens for
  graphs: readonly string[];
  // each mount's body, the object its drive graph is on, in the order of `graphs`; the page hears the rider leave from it, so left out it hears none
  bodies?: readonly (BS.GameObject | null)[];
  timing?: Partial<MountTiming>;
  sendsPerSecond?: number;
  // the one scheme every mount of this wiring is steered with: the page reads its desktop keys, the drive graph its VR controls
  scheme?: ControlSchemeName | ControlScheme;
  // while riding, the app's own use of the scheme's sticks, stick clicks, A and B is blocked; off leaves both at work
  blockWhileRiding?: boolean;
  // who may ride each mount (its spawner, say), as every page and the host judge it; anyone when left out
  mayRide?: (mount: number, uid: string) => boolean;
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
  // intents from the world's own controls in place of the keys'; the ridden mount's graph takes them beside its own controller read
  steer(intents: ControlIntents): void;
  // a held wheel's turn, which replaces the keys' turn in every send until it is null again
  holdTurn(turn: number | null): void;
  view(mount: number): MountView;
  // the mount this page's player rides, if any
  riding(): number | null;
  // hears this page's player get on (the mount) and off (null), however it happened; returns the unsubscribe
  onRidingChange(listener: (mount: number | null) => void): () => void;
  // for the world's resetGame to await: mounts go home and the host frees their records; false when a record failed to land
  newVisit(): Promise<boolean>;
  dispose(): void;
}

type MountScene = Pick<BS.Scene, "On" | "Off" | "OneShot" | "SendToVisualScripting"> &
  Partial<Pick<BS.Scene, `SetBlock${AppControl}`>>;

// where a record a page acts on came from: its own load, the host (this page, or its predecessor), or the room's space state
type RecordSource = "boot" | "host" | "room";

const FEATURE = "Mount";
const CHECK_MS = 1000;
// the rider's graph takes the body's ownership again this often, as a claim made while the seat settles can be lost
const CLAIM_EVERY_MS = 1000;
// a seat's own teleport on sitting lands within this; another teleport in it moves the rider off only if it lands away from the seat
const SIT_SETTLE_MS = 2000;
// a teleport landing within this of where the seat put the rider is the seat's own settling, not a move off it
const SEAT_REACH_METRES = 1.5;
// any player can write space state and the host puts its own record back within this, so a rider gets off only once it stays
const RESTORE_WAIT_MS = 2000;
// a page joining an abandoned room reads the last host from the key and claims the role only once the room settles
const HOST_SETTLE_MS = ROOM_SETTLE_MS + 2 * CLAIM_MS;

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
  if (Array.isArray(options.scheme)) throw new Error(TEXT.mounts.oneScheme(options.scheme.length));
  const bodies = options.bodies ?? options.graphs.map(() => null);
  if (bodies.length !== options.graphs.length) throw new Error(TEXT.mounts.bodiesPerGraph(bodies.length, options.graphs.length));
  const scheme = options.scheme ?? DEFAULT_CONTROL_SCHEME;
  const blocking = options.blockWhileRiding ?? true;
  // a trigger the scheme reads stays free: blocked, it stopped reaching the ride in the app
  const blockers = takenControls(resolveScheme(scheme))
    .filter((control) => !control.endsWith("Trigger"))
    .map((control) => `SetBlock${control}` as const);
  const app: MountScene = scene;
  const mounts = [...options.graphs.keys()];
  const records: MountRecord[] = mounts.map(() => freeMount());
  const bootedAt = Date.now();
  const heardAt = mounts.map(() => bootedAt);
  const freeSince = mounts.map(() => bootedAt);
  const sentHomeAfter: (number | null)[] = mounts.map(() => null);
  let riding: Riding | null = null;
  // the graph's seat empties only once its ride:0 lands, which anything relying on a free seat awaits
  let unseated: Promise<void> = Promise.resolve();
  const ridingListeners = new Set<(mount: number | null) => void>();
  let asked: MountRequest | null = null;
  // asks a reset or a click on another mount cancelled, by mount, each kept until its grant is let go or a later ride passes it
  const cancelledAsks = new Map<number, number>();
  let exitHeld = false;
  let controls: ControlIntents = NEUTRAL_INTENTS;
  let heldTurn: number | null = null;
  // when the room's record stopped showing this page's ride, before the host had a chance to put it back
  let doubtedAt: number | null = null;
  // the ride this page got off once the room's record moved on, which the host putting it back gets the rider on again
  let dropped: { mount: number; ride: number } | null = null;
  const tenure = hostTenure(room);
  let blockWarned = false;
  let hostlessWarned = false;
  let disposed = false;
  const send = (): void => {
    if (riding) link.set(withWheel(controls, heldTurn));
  };
  const steer = (intents: ControlIntents): void => {
    const exitPressed = intents.exit && !exitHeld;
    exitHeld = intents.exit;
    controls = intents;
    if (exitPressed && riding) {
      leave(getOff());
      return;
    }
    send();
  };
  // watched before anything else is installed, as a scheme on the app's own keys throws here and must leave nothing running
  const leftStickBlocked = blocking && blockers.includes("SetBlockLeftThumbstick");
  const keyboard = watchControls(scene, { scheme, devices: "keyboard", onChange: steer, leftStickBlocked });

  const tell = (mount: number, message: MountGraphMessage, value: number): Promise<void> =>
    app.SendToVisualScripting(`${options.graphs[mount]}:${message}`, value);
  // an intent left over from the last ride would drive the mount the moment it is ridden again
  const zeroIntents = (mount: number): void => {
    for (const intent of DRIVE_INTENTS) void tell(mount, intent, 0);
  };
  const mayRide = (mount: number, uid: string | undefined): boolean =>
    uid !== undefined && (options.mayRide?.(mount, uid) ?? true);
  const link = linkIntents((intent, value) => {
    if (riding) void tell(riding.mount, intent, value);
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
    const own = records[mount]!;
    // a free record ends its own ride as well as any older one, so it is taken whatever ride this host saw last
    return record !== null && (record.ride > own.ride || (record.rider === null && record.ride === own.ride));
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
      // the room's record still seats a rider who has just got off, so this page's own ride decides
      ridesAnother: riding !== null && riding.mount !== mount,
      riderPresent: rider !== null && room.room().has(rider),
    };
  };
  const endAsk = (request: MountRequest): void => {
    if (request !== asked) return;
    asked = null;
    console.log(TEXT.mounts.neverLetOn(request.mount));
  };
  const requests = wireRequests(scene, room, {
    tag: `${options.tag}:ask`,
    read: (message) => readMountRequest(message, mounts.length),
    // a ride asked for again replaces the earlier press, which then needs sending no more
    answered: (request) =>
      (request.want === "ride" && request !== asked) ||
      mountAnswered(request, records[request.mount]!, askerFacts(request.mount)),
    // a ride the host turned down changes no record, so the ask ends when its press leaves the queue unanswered; the host's own ends as it serves it
    dropped: (request) => {
      if (!room.isHost()) endAsk(request);
    },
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
    zeroIntents(mount);
    void tell(mount, "ride", 1);
    block(true);
    beat();
    for (const listener of ridingListeners) listener(mount);
  };

  const getOff = (): Riding | null => {
    const was = riding;
    if (!was) return null;
    riding = null;
    doubtedAt = null;
    link.reset();
    unseated = tell(was.mount, "ride", 0);
    zeroIntents(was.mount);
    block(false);
    for (const listener of ridingListeners) listener(null);
    return was;
  };

  const leave = (was: Riding | null): void => {
    if (was) requests.send({ mount: was.mount, want: "leave", ride: was.ride });
  };

  // a page loaded mid-ride finds the seat taken and the graph's inputs where the last page left them
  const letGoFromBefore = (mount: number, ride: number): void => {
    console.log(TEXT.mounts.notAsked(mount));
    unseated = tell(mount, "ride", 0);
    zeroIntents(mount);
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
    if (cancelledAsks.get(mount) === ride) {
      cancelledAsks.delete(mount);
      requests.send({ mount, want: "leave", ride });
    } else if (dropped?.mount === mount && dropped.ride === ride) getOn(mount, ride);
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
    if (record.ride > (cancelledAsks.get(mount) ?? Number.POSITIVE_INFINITY)) cancelledAsks.delete(mount);
    if (riding?.mount === mount) followOwnRide(record, riding, source, now);
    if (asked?.mount === mount) followAsk(mount, record, previous, asked);
    if (record.rider === room.me() && riding?.mount !== mount) followUnasked(mount, record.ride, source);
  };

  const settleDoubt = (now: number): void => {
    if (!riding || doubtedAt === null || now - doubtedAt < RESTORE_WAIT_MS) return;
    dropped = { mount: riding.mount, ride: riding.ride };
    getOff();
  };

  const apply = (mount: number, next: MountRecord): Promise<boolean> => {
    const previous = records[mount]!;
    records[mount] = next;
    sync(mount, previous, "host");
    return owned.writeLanded(keys[mount]!, next);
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
    // a ride granted while a reset settles would seat a player on a mount the reset reports free
    if (resetting && request.want === "ride") {
      console.log(TEXT.mounts.resetting(request.mount));
      if (by === room.me()) endAsk(request);
      return;
    }
    if (request.want === "ride" && !mayRide(request.mount, by)) {
      console.log(TEXT.mounts.notTheirs(request.mount, room.nameOf(by)));
      if (by === room.me()) endAsk(request);
      return;
    }
    const next = servedMount(records[request.mount]!, request, by, ridesAnother(by, request.mount));
    if (next === null) {
      console.log(TEXT.mounts.turnedDown(request.want, request.mount, room.nameOf(by)));
      return;
    }
    void apply(request.mount, next);
  });

  const hearBeat = (event: CustomEvent<BS.OneShotDetail>): void => {
    const message = readTagged(event.detail.data, `${options.tag}:beat`);
    const sender = senderOf(scene, event.detail.fromId);
    if (!message || !sender) return;
    const record = records[message.mount as number];
    if (record && record.rider === sender.uid && record.ride === message.ride) heardAt[message.mount as number] = Date.now();
  };
  app.On("one-shot", hearBeat);

  const leftSeat = bodies.map((body, mount) => {
    const heard = (event: CustomEvent<string>): void => {
      if (event.detail !== `${options.graphs[mount]}:${RIDER_LEFT}` || riding?.mount !== mount) return;
      console.log(TEXT.mounts.leftSeat(mount));
      leave(getOff());
    };
    body?.On("browser-message", heard);
    return { body, heard };
  });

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
        void apply(mount, freeMount(record.ride));
        continue;
      }
      if (!homeDue(record, { freeForMs: now - freeSince[mount]!, sentHomeAfter: sentHomeAfter[mount]! }, timing)) continue;
      sentHomeAfter[mount] = record.ride;
      console.log(TEXT.mounts.sentHome(mount, timing.homeAfterSeconds));
      void tell(mount, "home", 1);
    }
  };

  // a write the app gave up on leaves the room on an older record, so the host sends its own again on this beat
  let resentAt = bootedAt;
  // one reset at a time: a second one's writes would replace the first's, and a resend queued over a reset's release would settle the reset before its write lands
  let resetting: Promise<boolean> | null = null;
  const resend = (now: number): void => {
    // a new host's records may still lag its predecessor's last write, which is yet to land and be adopted
    if (resetting || tenure.justTookOver() || now - resentAt < timing.resendSeconds * 1000) return;
    resentAt = now;
    for (const mount of mounts) void owned.write(keys[mount]!, records[mount]);
  };

  const checkTimer = setInterval(() => {
    const now = Date.now();
    tenure.mark();
    settleDoubt(now);
    if (!room.isHost()) return;
    tend(now);
    resend(now);
  }, CHECK_MS);
  const beatTimer = setInterval(beat, timing.beatSeconds * 1000);
  const claimTimer = setInterval(() => {
    if (riding) void tell(riding.mount, "claim", 1);
  }, CLAIM_EVERY_MS);

  // a free record the app turned down or a later write replaced is written once more before the reset gives up on it
  const freed = async (mount: number): Promise<boolean> =>
    (await apply(mount, freeMount(records[mount]!.ride))) || owned.writeLanded(keys[mount]!, records[mount]);

  const hostSettles = async (): Promise<boolean> => {
    const until = Date.now() + HOST_SETTLE_MS;
    while (room.host === null || !room.room().has(room.host)) {
      if (Date.now() >= until) return false;
      await new Promise((resolve) => setTimeout(resolve, CHECK_MS));
    }
    return true;
  };
  // only the host writes a free record, so a reset waits for one in the room and leaves the releases to it when it is another page
  const release = async (): Promise<boolean[] | null> => {
    if (!(await hostSettles())) return null;
    if (!room.isHost()) return mounts.map(() => true);
    return Promise.all(mounts.map(freed));
  };

  const resetVisit = async (): Promise<boolean> => {
    console.log(TEXT.mounts.newVisit(mounts.length));
    leave(getOff());
    if (asked) cancelledAsks.set(asked.mount, asked.ride);
    asked = null;
    dropped = null;
    // the graph may act on this home before its seat lets go and ignore it, so the host's idle home stays due as a retry
    const sentHome = mounts.map((mount) => unseated.then(() => tell(mount, "home", 1)));
    // every mount's free record is written and awaited, so a release still on its way lands before the page may close
    const [landed] = await Promise.all([release(), Promise.all(sentHome)]);
    if (landed === null) {
      if (!hostlessWarned) console.warn(TEXT.mounts.resetHostless(HOST_SETTLE_MS / 1000));
      hostlessWarned = true;
      return false;
    }
    const unwritten = mounts.filter((mount) => landed[mount] === false);
    if (unwritten.length === 0) return true;
    console.warn(TEXT.mounts.resetUnwritten(unwritten));
    return false;
  };

  return {
    ride(mount) {
      if (resetting) {
        console.log(TEXT.mounts.resetting(mount));
        return;
      }
      const record = records[mount]!;
      if (riding) {
        console.log(TEXT.mounts.ridesAnother(mount, riding.mount));
        return;
      }
      if (record.rider !== null && room.room().has(record.rider)) {
        console.log(TEXT.mounts.taken(mount, room.nameOf(record.rider)));
        return;
      }
      if (!mayRide(mount, room.me())) {
        console.log(TEXT.mounts.notYours(mount));
        return;
      }
      if (asked && asked.mount !== mount) cancelledAsks.set(asked.mount, asked.ride);
      cancelledAsks.delete(mount);
      ask(mount, record.ride + 1);
    },
    dismount() {
      leave(getOff());
    },
    steer,
    holdTurn(turn) {
      if (turn === heldTurn) return;
      heldTurn = turn;
      send();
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
    onRidingChange(listener) {
      ridingListeners.add(listener);
      return () => ridingListeners.delete(listener);
    },
    newVisit() {
      if (disposed) return Promise.resolve(true);
      resetting ??= resetVisit().finally(() => {
        resetting = null;
      });
      return resetting;
    },
    dispose() {
      leave(getOff());
      asked = null;
      disposed = true;
      clearInterval(checkTimer);
      clearInterval(beatTimer);
      clearInterval(claimTimer);
      link.dispose();
      keyboard.dispose();
      owned.dispose();
      for (const { body, heard } of leftSeat) body?.Off("browser-message", heard);
      app.Off("one-shot", hearBeat);
      app.Off("player-teleported", movedOff);
    },
  };
}
