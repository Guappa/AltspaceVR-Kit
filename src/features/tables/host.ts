import type { RoomBuilds } from "../../net/builds.ts";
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
}

// Each table runs the room's own election, over its candidates only, so a table's host is one of its players.
export async function hostTable(
  scene: BS.Scene,
  store: Store,
  world: HostedRoom,
  builds: RoomBuilds,
  { table, path, tag, candidates, resetTable, aliveEverySeconds }: TableHostOptions,
): Promise<TableHosting> {
  const room: HostedRoom = {
    host: null,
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
  };
}
