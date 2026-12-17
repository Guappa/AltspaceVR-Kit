import { guardOwned, hostTenure } from "../../net/owned.ts";
import { wireRequests } from "../../net/requests.ts";
import type { HostedRoom } from "../../net/room.ts";
import { ownsWorld } from "../../sdk/roles.ts";
import type { Store } from "../../sdk/store.ts";
import { TEXT } from "../../text.ts";
import { type SoundGroupRecord, readSoundGroupRecord, readSoundGroupRequest, switchSoundGroup } from "./record.ts";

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
  const notify = (): void => options.changed?.([...record.muted]);
  const read = (value: unknown): SoundGroupRecord | null => readSoundGroupRecord(value, groups);
  store.watch(options.path, (value) => {
    if (disposed || room.isHost()) return;
    const next = read(value);
    if (!next || next.serial < record.serial) return;
    heard = true;
    record = next;
    notify();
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
  });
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
      if (!mayAsk() || !groups.includes(group) || record.muted.includes(group) === muted) return false;
      requests.send({ serial: record.serial, group, muted });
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
