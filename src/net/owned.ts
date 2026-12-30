import { readTagged, senderOf } from "../sdk/oneShots.ts";
import { type Store, sameStoredValue } from "../sdk/store.ts";
import { TEXT } from "../text.ts";
import type { HostedRoom } from "./room.ts";

export interface OwnedKey {
  path: string;
  feature: string;
  // the host's own value, which it writes back over anyone else's
  current(): unknown;
  // a stranger's value the host takes on instead of putting its own back, such as the last write of the host before it
  adopts?(value: unknown): boolean;
}

export interface OwnedWrites {
  write(key: OwnedKey, value: unknown): Promise<void>;
  // resolves whether the value reached the room, false for a write the app turned down or a later one replaced
  writeLanded(key: OwnedKey, value: unknown): Promise<boolean>;
  // the store keeps its screens, so a disposed guard stands aside rather than put back a record its feature no longer runs
  dispose(): void;
}

interface OwnWrite {
  value: unknown;
  at: number;
  order: number;
}

// the host's own writes come back within this, any of them possibly behind a newer one it has made since
const ECHO_MS = 3000;

// the outgoing host's last write can land just after the handover, so its successor takes it on for this long
export const PREDECESSOR_WRITE_MS = 3000;

export interface HostTenure {
  // called on every check, so a role taken counts from at most one check late
  mark(): void;
  // whether this page took the host's role recently enough that a predecessor's last write may still land
  justTookOver(): boolean;
}

export function hostTenure(room: Pick<HostedRoom, "isHost">): HostTenure {
  let since: number | null = null;
  const mark = (): void => {
    if (!room.isHost()) since = null;
    else since ??= Date.now();
  };
  return {
    mark,
    justTookOver() {
      mark();
      return since !== null && Date.now() - since <= PREDECESSOR_WRITE_MS;
    },
  };
}

export interface HostWord {
  message: Record<string, unknown>;
  sender: BS.UserData;
}

// anyone may write a record or send on any tag, so the host's word is believed only from the host the room knows
export function fromRoomHost(scene: BS.Scene, room: HostedRoom, detail: BS.OneShotDetail, tag: string): HostWord | null {
  const message = readTagged(detail.data, tag);
  const sender = senderOf(scene, detail.fromId);
  if (!message || !sender || sender.uid !== room.host || room.isHost()) return null;
  return { message, sender };
}

// two pages that both think they host put back each other's writes for as long as the split lasts, so a key is restored at most this often
const RESTORE_EVERY_MS = 1000;

// Space state lets anyone write any key, so the host puts back what it owns; its own writes go through here to be told apart.
export function guardOwned(store: Store, game: HostedRoom, owned: readonly OwnedKey[]): OwnedWrites {
  const written = new Map<string, OwnWrite[]>();
  const reported = new Set<string>();
  const recentWrites = (path: string, now: number): OwnWrite[] =>
    (written.get(path) ?? []).filter((entry) => now - entry.at < ECHO_MS);
  const leftToHost = new Set<string>();
  const restoredAt = new Map<string, number>();
  // keys a stranger's value still stands under, and those with a restore waiting for their pace
  const standing = new Set<string>();
  const waiting = new Set<string>();
  // an echo can arrive after a stranger's later write, so only a write issued since the last one seen answers it
  const conflictSeenAfter = new Map<string, number>();
  let issued = 0;
  let disposed = false;
  const mayWrite = (): boolean => !disposed && game.isHost() && !game.watchOnly;
  const writeLanded = (key: OwnedKey, value: unknown): Promise<boolean> => {
    // a page that can't follow the room's build never writes state newer code reads
    if (game.watchOnly) {
      if (!leftToHost.has(key.path)) console.warn(TEXT.owned.watchOnly(key.feature, key.path));
      leftToHost.add(key.path);
      return Promise.resolve(false);
    }
    if (!mayWrite()) return Promise.resolve(false);
    const now = Date.now();
    issued += 1;
    const entry = { value, at: now, order: issued };
    written.set(key.path, [...recentWrites(key.path, now), entry]);
    return store.share(key.path, value, key.feature, mayWrite).then((shared) => {
      if (!shared)
        written.set(
          key.path,
          (written.get(key.path) ?? []).filter((pending) => pending !== entry),
        );
      return shared;
    });
  };
  const write = async (key: OwnedKey, value: unknown): Promise<void> => {
    await writeLanded(key, value);
  };
  const restore = (key: OwnedKey): void => {
    standing.delete(key.path);
    restoredAt.set(key.path, Date.now());
    void write(key, key.current());
  };
  // every stranger's write is put back, the last one too, however fast they come
  const restoreInTurn = (key: OwnedKey): void => {
    const since = Date.now() - (restoredAt.get(key.path) ?? Number.NEGATIVE_INFINITY);
    if (since >= RESTORE_EVERY_MS) {
      restore(key);
      return;
    }
    if (waiting.has(key.path)) return;
    waiting.add(key.path);
    setTimeout(() => {
      waiting.delete(key.path);
      if (mayWrite() && standing.has(key.path)) restore(key);
    }, RESTORE_EVERY_MS - since);
  };
  // the host's game never acts on a stranger's value, which would undo what it runs before the restore came back
  for (const key of owned) {
    store.screen(key.path, (value, live) => {
      if (!live || !mayWrite()) return true;
      const pending = recentWrites(key.path, Date.now());
      let echoed = pending.length - 1;
      while (echoed >= 0 && !sameStoredValue(pending[echoed]!.value, value)) echoed -= 1;
      written.set(key.path, echoed < 0 ? pending : pending.slice(echoed + 1));
      if (echoed >= 0) {
        if (pending[echoed]!.order > (conflictSeenAfter.get(key.path) ?? 0)) standing.delete(key.path);
        return true;
      }
      if (sameStoredValue(value, key.current()) || key.adopts?.(value)) {
        standing.delete(key.path);
        return true;
      }
      conflictSeenAfter.set(key.path, issued);
      standing.add(key.path);
      if (!reported.has(key.path)) {
        reported.add(key.path);
        console.warn(TEXT.owned.restored(key.feature, key.path));
      }
      restoreInTurn(key);
      return false;
    });
  }
  const restateAll = (): void => {
    if (!mayWrite()) return;
    for (const key of owned) {
      standing.add(key.path);
      restoreInTurn(key);
    }
  };
  game.restateOwned ??= new Set();
  game.restateOwned.add(restateAll);
  return {
    write,
    writeLanded,
    dispose() {
      disposed = true;
      game.restateOwned?.delete(restateAll);
    },
  };
}
