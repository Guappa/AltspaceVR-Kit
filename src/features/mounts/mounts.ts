import { guardOwned, type OwnedKey } from "../../net/owned.ts";
import { wireRequests } from "../../net/requests.ts";
import type { HostedRoom } from "../../net/room.ts";
import { readTagged, senderOf } from "../../sdk/oneShots.ts";
import type { Store } from "../../sdk/store.ts";
import { TEXT } from "../../text.ts";
import type { ControlIntents } from "../controls/schemes.ts";
import { homeDue, MOUNT_TIMING, type MountTiming, releaseDue, servedMount } from "./host.ts";
import { type DriveIntent, linkIntents } from "./intentLink.ts";
import { freeMount, type MountRecord, mountAnswered, readMountRecord, readMountRequest } from "./record.ts";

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
  // the rider's move stick, jump and teleport buttons stop doing the app's own work; off where the app can't block them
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

type MountScene = Pick<
  BS.Scene,
  | "On"
  | "Off"
  | "OneShot"
  | "SendToVisualScripting"
  | "SetBlockLeftThumbstick"
  | "SetBlockRightPrimary"
  | "SetBlockRightSecondary"
>;

const FEATURE = "Mount";
const CHECK_MS = 1000;
// a seat's own teleport on sitting lands within this, so only a later one means the rider was moved off
const SIT_SETTLE_MS = 2000;

interface Riding {
  mount: number;
  ride: number;
  since: number;
}

// Mounts one player rides at a time, the lock held through the host; the ride itself is the mount's own graph's.
export async function wireMounts(scene: BS.Scene, store: Store, room: HostedRoom, options: MountOptions): Promise<Mounts> {
  const timing = { ...MOUNT_TIMING, ...options.timing };
  const blocking = options.blockWhileRiding ?? true;
  const app: MountScene = scene;
  const mounts = [...options.graphs.keys()];
  const records: MountRecord[] = mounts.map(() => freeMount());
  const bootedAt = Date.now();
  const heardAt = mounts.map(() => bootedAt);
  const freeSince = mounts.map(() => bootedAt);
  const sentHomeAfter: (number | null)[] = mounts.map(() => null);
  let riding: Riding | null = null;
  let asked: { mount: number; ride: number } | null = null;
  let exitHeld = false;

  const tell = (mount: number, message: MountGraphMessage, value: number): void => {
    void app.SendToVisualScripting(`${options.graphs[mount]}:${message}`, value);
  };
  const link = linkIntents((intent, value) => {
    if (riding) tell(riding.mount, intent, value);
  }, options.sendsPerSecond);
  const block = (blocked: boolean): void => {
    if (!blocking) return;
    void app.SetBlockLeftThumbstick(blocked);
    void app.SetBlockRightPrimary(blocked);
    void app.SetBlockRightSecondary(blocked);
  };

  const keys: OwnedKey[] = mounts.map((mount) => ({
    path: `${options.path}.${mount}`,
    feature: FEATURE,
    current: () => records[mount],
  }));
  const owned = guardOwned(store, room, keys);
  const ridesAnother = (uid: string | undefined, mount: number): boolean =>
    records.some((record, index) => index !== mount && record.rider !== null && record.rider === uid);
  const requests = wireRequests(scene, room, {
    tag: `${options.tag}:ask`,
    read: (message) => readMountRequest(message, mounts.length),
    answered: (request) => mountAnswered(request, records[request.mount]!, room.me(), ridesAnother(room.me(), request.mount)),
  });

  const beat = (): void => {
    if (!riding) return;
    heardAt[riding.mount] = Date.now();
    void app.OneShot({ tag: `${options.tag}:beat`, mount: riding.mount, ride: riding.ride });
  };

  const getOn = (mount: number, ride: number): void => {
    riding = { mount, ride, since: Date.now() };
    asked = null;
    link.reset();
    tell(mount, "ride", 1);
    block(true);
    beat();
  };

  const getOff = (): Riding | null => {
    const was = riding;
    if (!was) return null;
    riding = null;
    link.reset();
    tell(was.mount, "ride", 0);
    block(false);
    return was;
  };

  const leave = (was: Riding | null): void => {
    if (was) requests.send({ mount: was.mount, want: "leave", ride: was.ride });
  };

  const sync = (mount: number, previous: MountRecord): void => {
    const record = records[mount]!;
    const now = Date.now();
    if (record.rider !== previous.rider || record.ride !== previous.ride) {
      heardAt[mount] = now;
      if (record.rider === null) freeSince[mount] = now;
    }
    const me = room.me();
    if (riding?.mount === mount && (record.rider !== me || record.ride !== riding.ride)) getOff();
    if (asked?.mount === mount && (record.ride >= asked.ride || (record.rider !== null && record.rider !== me))) {
      if (record.rider === me && record.ride === asked.ride) getOn(mount, record.ride);
      else asked = null;
    }
    if (record.rider === me && riding?.mount !== mount) {
      console.log(TEXT.mounts.notAsked(mount));
      requests.send({ mount, want: "leave", ride: record.ride });
    }
  };

  const apply = (mount: number, next: MountRecord): void => {
    const previous = records[mount]!;
    records[mount] = next;
    sync(mount, previous);
    void owned.write(keys[mount]!, next);
  };

  for (const mount of mounts) {
    const path = keys[mount]!.path;
    records[mount] = readMountRecord(await store.read(path, FEATURE)) ?? freeMount();
    sync(mount, freeMount());
    store.watch(path, (value) => {
      // the host's own record is the newest; an echo of an older write of its own would only turn it back
      if (room.isHost()) return;
      const previous = records[mount]!;
      records[mount] = readMountRecord(value) ?? freeMount();
      sync(mount, previous);
    });
  }

  requests.serve((request, by) => {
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

  const movedOff = (): void => {
    if (!riding || Date.now() - riding.since < SIT_SETTLE_MS) return;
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
    if (room.isHost()) tend(Date.now());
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
      asked = { mount, ride: record.ride + 1 };
      requests.send({ mount, want: "ride", ride: asked.ride });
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
      clearInterval(checkTimer);
      clearInterval(beatTimer);
      link.dispose();
      app.Off("one-shot", hearBeat);
      app.Off("player-teleported", movedOff);
    },
  };
}
