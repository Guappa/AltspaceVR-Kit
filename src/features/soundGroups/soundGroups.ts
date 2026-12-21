import { guardOwned, hostTenure } from "../../net/owned.ts";
import { wireRequests } from "../../net/requests.ts";
import type { HostedRoom } from "../../net/room.ts";
import { ownsWorld } from "../../sdk/roles.ts";
import type { Store } from "../../sdk/store.ts";
import { TEXT } from "../../text.ts";
import {
  type SoundGroupRecord,
  type SoundGroupRequest,
  readSoundGroupRecord,
  readSoundGroupRequest,
  switchSoundGroup,
} from "./record.ts";

export interface SoundGroupsOptions {
  path: string;
  tag: string;
  groups: readonly string[];
  mayChange(uid: string, owner: boolean): boolean;
  ownership?: Promise<boolean>;
  changed?(muted: readonly string[]): void;
  resendMs?: number;
}

export interface SoundGroups {
  muted(group: string): boolean;
  setMuted(group: string, muted: boolean): boolean;
  view(): { record: SoundGroupRecord; mayAsk: boolean };
  dispose(): void;
}

export async function wireSoundGroups(
  scene: BS.Scene,
  store: Store,
  room: HostedRoom,
  options: SoundGroupsOptions,
): Promise<SoundGroups> {
  if (!options.groups.length || new Set(options.groups).size !== options.groups.length || options.groups.some((group) => !group))
    throw new Error(TEXT.soundGroups.badGroups);
  const groups = [...options.groups].sort();
  let record: SoundGroupRecord = { serial: 0, muted: [] };
  let disposed = false;
  let ownsHere = false;
  let heard = false;
  // each change names the serial it follows, so one goes at a time and the last wish for every other group waits here
  let asked: SoundGroupRequest | null = null;
  const waiting = new Map<string, boolean>();
  const notify = (): void => options.changed?.([...record.muted]);
  const read = (value: unknown): SoundGroupRecord | null => readSoundGroupRecord(value, groups);
  store.watch(options.path, (value) => {
    if (disposed || room.isHost()) return;
    const next = read(value);
    if (!next) return;
    heard = true;
    record = next;
    notify();
    askNext();
  });
  const opening = read(await store.read(options.path, TEXT.soundGroups.feature));
  if (!heard && opening) record = opening;
  const tenure = hostTenure(room);
  const key = {
    path: options.path,
    feature: TEXT.soundGroups.feature,
    current: () => record,
    adopts(value: unknown) {
      const next = read(value);
      if (!tenure.justTookOver() || !next || next.serial <= record.serial) return false;
      record = next;
      notify();
      return true;
    },
  };
  const owned = guardOwned(store, room, [key]);
  const ownership = options.ownership ?? ownsWorld(scene);
  void ownership.then((owner) => {
    if (!disposed) ownsHere = owner;
  });
  const requests = wireRequests(scene, room, {
    tag: options.tag,
    read: (value) => readSoundGroupRequest(value, groups),
    answered: (request) => disposed || record.serial > request.serial,
    needsAdmin: true,
    ownership,
    dropped: (request) => {
      if (request !== asked) return;
      asked = null;
      askNext();
    },
  });
  function askNext(): void {
    if (asked && record.serial > asked.serial) asked = null;
    while (!asked && !disposed && waiting.size) {
      const [group, muted] = waiting.entries().next().value!;
      waiting.delete(group);
      if (record.muted.includes(group) === muted) continue;
      asked = { serial: record.serial, group, muted };
      requests.send(asked);
      // the host serves its own press as it sends it
      if (asked && record.serial > asked.serial) asked = null;
    }
  }
  requests.serve((request, by, fromAdmin) => {
    if (disposed || room.watchOnly || !options.mayChange(by, fromAdmin === true)) return;
    const next = switchSoundGroup(record, request);
    if (!next) return;
    record = next;
    notify();
    void owned.write(key, record);
  });
  const publish = (): void => {
    tenure.mark();
    if (room.isHost() && !room.watchOnly) void owned.write(key, record);
  };
  const timer = setInterval(publish, options.resendMs ?? 10_000);
  const mayAsk = (): boolean =>
    !disposed && !room.watchOnly && Boolean(room.host) && options.mayChange(room.me() ?? "", ownsHere);
  publish();
  notify();
  return {
    muted: (group) => record.muted.includes(group),
    setMuted(group, muted) {
      if (!mayAsk() || !groups.includes(group)) return false;
      const wished = waiting.get(group) ?? (asked?.group === group ? asked.muted : record.muted.includes(group));
      if (wished === muted) return false;
      waiting.set(group, muted);
      askNext();
      return true;
    },
    view: () => ({ record: { serial: record.serial, muted: [...record.muted] }, mayAsk: mayAsk() }),
    dispose() {
      disposed = true;
      clearInterval(timer);
      requests.dispose();
      owned.dispose();
    },
  };
}
