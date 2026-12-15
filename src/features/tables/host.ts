import type { RoomBuilds } from "../../net/builds.ts";
import { ALIVE_EVERY_SECONDS, STALE_AFTER_SECONDS } from "../../net/alive.ts";
import { type HostedRoom, type RoomHandover, wireRoom } from "../../net/room.ts";
import { type SnapshotLink, wireSnapshots } from "../../net/snapshotLink.ts";
import type { Store } from "../../sdk/store.ts";
import { TEXT } from "../../text.ts";

interface TableHostOptions {
  table: number;
  // the table's own keys sit under it: its host, its alive stamp
  path: string;
  // the table host's beat travels on it
  tag: string;
  // who may host the table, best first; with nobody, the room's own line hosts it
  candidates(): readonly string[];
  resetTable(): Promise<void>;
  aliveEverySeconds?: number;
}

export interface TableHosting {
  room: HostedRoom;
  link: SnapshotLink<never>;
  handover: RoomHandover;
  // the candidates may have changed, so the table elects again if its host is no longer one
  candidatesChanged(): void;
  // when this page last took the table's role, in its own ms
  heldSince(): number;
}

// a table's stamp only tells a player arriving alone whether it was left behind, so it beats far less often than the room's
const TABLE_ALIVE_EVERY_SECONDS = 10;

// Each table runs the room's own election, over its candidates only, so a table's host is one of its players.
export async function hostTable(
  scene: BS.Scene,
  store: Store,
  world: HostedRoom,
  builds: RoomBuilds,
  { table, path, tag, candidates, resetTable, aliveEverySeconds = TABLE_ALIVE_EVERY_SECONDS }: TableHostOptions,
): Promise<TableHosting> {
  let host: string | null = null;
  let heldSince = Number.NEGATIVE_INFINITY;
  const room: HostedRoom = {
    get host() {
      return host;
    },
    set host(next) {
      if (next !== host && next !== null && next === world.me()) heldSince = Date.now();
      host = next;
    },
    get watchOnly() {
      return world.watchOnly;
    },
    me: () => world.me(),
    isHost: () => room.host !== null && room.host === world.me(),
    room: () => world.room(),
    nameOf: (uid) => TEXT.tables.atTable(world.nameOf(uid), table),
  };
  const listeners: (() => void)[] = [];
  let lastLine = "";
  const hostLine = (): string[] => {
    const line = builds.hostLine();
    const preferred = candidates().filter((uid) => line.includes(uid));
    return preferred.length > 0 ? preferred : line;
  };
  // the room's own page announces builds and prunes them; a table only reads the room's line
  const tableBuilds: RoomBuilds = {
    ...builds,
    announce: () => Promise.resolve(),
    announceWatchOnly: () => Promise.resolve(),
    prune: () => Promise.resolve(),
    hostLine,
    onChange(listener) {
      builds.onChange(listener);
      listeners.push(listener);
    },
  };
  const link = wireSnapshots<never>(scene, room, { tag, read: () => null });
  const handover = await wireRoom(scene, store, room, link, {
    hostPath: `${path}.host`,
    alivePath: `${path}.alive`,
    builds: tableBuilds,
    resetGame: resetTable,
    aliveEverySeconds,
    staleAfterSeconds: (aliveEverySeconds * STALE_AFTER_SECONDS) / ALIVE_EVERY_SECONDS,
  });
  return {
    room,
    link,
    handover,
    candidatesChanged() {
      const line = hostLine().join(" ");
      if (line === lastLine) return;
      lastLine = line;
      for (const listener of listeners) listener();
    },
    heldSince: () => heldSince,
  };
}
