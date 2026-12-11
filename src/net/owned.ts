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
  // the store keeps its screens, so a disposed guard stands aside rather than put back a record its feature no longer runs
  dispose(): void;
}

// the host's own writes come back within this, any of them possibly behind a newer one it has made since
const ECHO_MS = 3000;

// the outgoing host's last write can land just after the handover, so its successor takes it on for this long
export const PREDECESSOR_WRITE_MS = 3000;

// in a host dispute two pages that both run the game put back each other's writes, so each restores a key at most this often then
const DISPUTED_RESTORE_MS = 1000;

// Space state lets anyone write any key, so the host puts back what it owns; its own writes go through here to be told apart.
export function guardOwned(store: Store, game: HostedRoom, owned: readonly OwnedKey[]): OwnedWrites {
  const written = new Map<string, { value: unknown; at: number }[]>();
  const reported = new Set<string>();
  const recentWrites = (path: string, now: number): { value: unknown; at: number }[] =>
    (written.get(path) ?? []).filter((entry) => now - entry.at < ECHO_MS);
  const leftToHost = new Set<string>();
  const restoredAt = new Map<string, number>();
  // keys a stranger's value still stands under, and those with a restore waiting for the dispute's pace
  const standing = new Set<string>();
  const waiting = new Set<string>();
  let disposed = false;
  const mayWrite = (): boolean => !disposed && game.isHost() && !game.watchOnly;
  const write = (key: OwnedKey, value: unknown): Promise<void> => {
    // a page that can't follow the room's build never writes state newer code reads
    if (game.watchOnly) {
      if (!leftToHost.has(key.path)) console.warn(TEXT.owned.watchOnly(key.feature, key.path));
      leftToHost.add(key.path);
      return Promise.resolve();
    }
    if (!mayWrite()) return Promise.resolve();
    const now = Date.now();
    const entry = { value, at: now };
    written.set(key.path, [...recentWrites(key.path, now), entry]);
    return store.share(key.path, value, key.feature, mayWrite).then((shared) => {
      if (!shared)
        written.set(
          key.path,
          (written.get(key.path) ?? []).filter((pending) => pending !== entry),
        );
    });
  };
  const restore = (key: OwnedKey): void => {
    standing.delete(key.path);
    restoredAt.set(key.path, Date.now());
    void write(key, key.current());
  };
  // every stranger's write is put back, the last one too, however fast they come
  const restoreInTurn = (key: OwnedKey): void => {
    const since = Date.now() - (restoredAt.get(key.path) ?? Number.NEGATIVE_INFINITY);
    if (!game.claimEpisode || since >= DISPUTED_RESTORE_MS) {
      restore(key);
      return;
    }
    if (waiting.has(key.path)) return;
    waiting.add(key.path);
    setTimeout(() => {
      waiting.delete(key.path);
      if (mayWrite() && standing.has(key.path)) restore(key);
    }, DISPUTED_RESTORE_MS - since);
  };
  // the host's game never acts on a stranger's value, which would undo what it runs before the restore came back
  for (const key of owned) {
    store.screen(key.path, (value, live) => {
      if (!live || !mayWrite()) return true;
      const pending = recentWrites(key.path, Date.now());
      let echoed = pending.length - 1;
      while (echoed >= 0 && !sameStoredValue(pending[echoed]!.value, value)) echoed -= 1;
      written.set(key.path, echoed < 0 ? pending : pending.slice(echoed + 1));
      if (echoed >= 0 || sameStoredValue(value, key.current()) || key.adopts?.(value)) {
        standing.delete(key.path);
        return true;
      }
      standing.add(key.path);
      if (!reported.has(key.path)) {
        reported.add(key.path);
        console.warn(TEXT.owned.restored(key.feature, key.path));
      }
      restoreInTurn(key);
      return false;
    });
  }
  return {
    write,
    dispose() {
      disposed = true;
    },
  };
}
