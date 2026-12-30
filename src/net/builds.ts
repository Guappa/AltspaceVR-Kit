import kitPackage from "../../package.json" with { type: "json" };
import { stateWriteProblem } from "../sdk/stateKeys.ts";
import { type Store, sameStoredValue } from "../sdk/store.ts";
import { TEXT } from "../text.ts";
import type { HostedRoom } from "./room.ts";

export interface BuildStamp {
  id: string;
  builtAt: number;
  // a world bumps it whenever shared state, one-shot formats or rules change in a way older code can't follow
  compatibility: number;
  // the version players read, which never decides anything; empty from a build that carries none
  version: string;
}

// the first line of a world's bundle, which its build script writes and every page reads back from the live script
export const BUILD_BANNER = "// build ";

const TEXT_LENGTH_LIMIT = 64;

export interface BannerOptions {
  credit?: boolean;
}

// a legal comment, which minifiers keep
export function kitCredit(): string {
  const link = kitPackage.repository.url.replace(/^git\+https?:\/\//, "").replace(/\.git$/, "");
  return TEXT.updates.kitCredit(kitPackage.version, link);
}

// one fixed property order, so a stamp written anywhere reads back as the same text
export function stampText({ id, builtAt, compatibility, version }: BuildStamp): string {
  return JSON.stringify({ id, builtAt, compatibility, version });
}

export function buildBanner(stamp: BuildStamp, { credit = true }: BannerOptions = {}): string {
  const stampLine = `${BUILD_BANNER}${stampText(stamp)}`;
  return credit ? `${stampLine}\n${kitCredit()}` : stampLine;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

const shortText = (value: unknown): string => (typeof value === "string" && value.length <= TEXT_LENGTH_LIMIT ? value : "");

export function readBuildStamp(value: unknown): BuildStamp | null {
  if (!isRecord(value)) return null;
  const { id, builtAt, compatibility, version } = value;
  if (typeof id !== "string" || id.length === 0 || id.length > TEXT_LENGTH_LIMIT) return null;
  if (typeof builtAt !== "number" || !Number.isFinite(builtAt)) return null;
  if (typeof compatibility !== "number" || !Number.isInteger(compatibility) || compatibility < 0) return null;
  // a page built before stamps carried a version still takes part in the room, its version unknown
  return { id, builtAt, compatibility, version: shortText(version) };
}

export function readBuildBanner(text: string): BuildStamp | null {
  const firstLine = text.split("\n", 1)[0] ?? "";
  if (!firstLine.startsWith(BUILD_BANNER)) return null;
  try {
    return readBuildStamp(JSON.parse(firstLine.slice(BUILD_BANNER.length)));
  } catch {
    return null;
  }
}

// a higher compatibility always wins, so a page never hands the game to code that can't read what the room holds
export function newerBuild(stamp: BuildStamp, than: BuildStamp): boolean {
  if (stamp.compatibility !== than.compatibility) return stamp.compatibility > than.compatibility;
  if (stamp.builtAt !== than.builtAt) return stamp.builtAt > than.builtAt;
  return stamp.id > than.id;
}

export const sameBuild = (left: BuildStamp, right: BuildStamp): boolean => !newerBuild(left, right) && !newerBuild(right, left);

export interface AnnouncedBuild extends BuildStamp {
  // a page that can't follow the room's build announces it, so it never enters the line of hosts
  watchOnly: boolean;
}

function readAnnouncement(value: unknown): AnnouncedBuild | null {
  const stamp = readBuildStamp(value);
  return stamp && isRecord(value) ? { ...stamp, watchOnly: value.watchOnly === true } : null;
}

// every player's announced build, by uid, from the value under the world's builds path
export function roomBuilds(value: unknown): Map<string, AnnouncedBuild> {
  const builds = new Map<string, AnnouncedBuild>();
  if (!isRecord(value)) return builds;
  for (const [uid, entry] of Object.entries(value)) {
    const announced = readAnnouncement(entry);
    if (announced) builds.set(uid, announced);
  }
  return builds;
}

function newestOf(builds: ReadonlyMap<string, BuildStamp>, room: ReadonlySet<string>): BuildStamp | null {
  let newest: BuildStamp | null = null;
  for (const [uid, stamp] of builds) if (room.has(uid) && (newest === null || newerBuild(stamp, newest))) newest = stamp;
  return newest;
}

// Who may host, best first: the room's or stored state's highest compatibility only, never a watcher, newest build first.
export function hostLine(
  builds: ReadonlyMap<string, AnnouncedBuild>,
  room: ReadonlySet<string>,
  storedCompatibility: number | null = null,
  // any page can write an announcement, so one past the build this page can vouch for elects nobody ahead of a vouched one
  vouched: BuildStamp | null = null,
): string[] {
  const sorted = [...room].sort();
  const ceiling = Math.max(vouched?.compatibility ?? Number.POSITIVE_INFINITY, storedCompatibility ?? 0);
  const present = sorted.flatMap((uid) => {
    const announced = builds.get(uid);
    return announced && announced.compatibility <= ceiling ? [{ uid, announced }] : [];
  });
  // a room of pages built before builds were announced still elects someone
  if (present.length === 0 && storedCompatibility === null) return sorted;
  const highest = Math.max(storedCompatibility ?? 0, ...present.map(({ announced }) => announced.compatibility));
  const unvouched = (stamp: BuildStamp): number => Number(vouched !== null && newerBuild(stamp, vouched));
  const order = (left: BuildStamp, right: BuildStamp): number => {
    if (unvouched(left) || unvouched(right)) return unvouched(left) - unvouched(right);
    return newerBuild(left, right) ? -1 : newerBuild(right, left) ? 1 : 0;
  };
  return present
    .filter(({ announced }) => announced.compatibility === highest && !announced.watchOnly)
    .sort((left, right) => order(left.announced, right.announced))
    .map(({ uid }) => uid);
}

export interface BuildAnnouncing {
  // each player's build sits under it at the player's uid
  buildsPath: string;
  build: BuildStamp;
  // the compatibility number the world's stored state was written by, so an older page never hosts over it
  storedCompatibility?: () => number | null;
}

export interface RoomBuilds {
  mine: BuildStamp;
  announce(): Promise<void>;
  announceWatchOnly(): Promise<void>;
  hostLine(): string[];
  // the live script's build, read back from the server, which vouches for a build as no announcement can
  confirmLive(stamp: BuildStamp): void;
  // the live script's build as last read back; null before the first read
  liveBuild(): BuildStamp | null;
  storedCompatibility(): number | null;
  buildOf(uid: string): AnnouncedBuild | undefined;
  newestInRoom(): BuildStamp | null;
  // drops the entries of players gone for a minute, and since before `reachedRoomAt`, when this page last knew its writes reached the room
  prune(reachedRoomAt: number): Promise<void>;
  onChange(listener: () => void): void;
}

const FEATURE = "Builds";
// an announcement that never reached space state leaves this page out of everyone else's line, so it goes again
const ANNOUNCE_RETRY_MS = 5000;
// a page the room lost for a moment may never hear that its entry went, and without one it can't host again
const GONE_FOR_MS = 60_000;

export async function wireBuilds(
  store: Store,
  game: HostedRoom,
  { buildsPath, build, storedCompatibility = () => null }: BuildAnnouncing,
): Promise<RoomBuilds> {
  let entries: Record<string, unknown> = {};
  let builds = new Map<string, AnnouncedBuild>();
  let live: BuildStamp | null = null;
  let mine: AnnouncedBuild | null = null;
  const listeners: (() => void)[] = [];
  const goneSince = new Map<string, number>();
  const take = (value: unknown): void => {
    entries = isRecord(value) ? { ...value } : {};
    builds = roomBuilds(entries);
  };
  let retrying = false;
  const announceAs = async (entry: AnnouncedBuild): Promise<void> => {
    mine = entry;
    const me = game.me();
    const path = me ? `${buildsPath}.${me}` : null;
    // a page that doesn't know its player yet announces once it does
    if ((path && (await store.share(path, entry, FEATURE))) || retrying || !store.shared) return;
    // the store refuses a key past the app's limits on every try, so only a write that could still land goes again
    if (path && stateWriteProblem(path, entry)) return;
    retrying = true;
    setTimeout(() => {
      retrying = false;
      if (mine) void announceAs(mine);
    }, ANNOUNCE_RETRY_MS);
  };
  take(await store.read(buildsPath, FEATURE));
  store.watch(buildsPath, (value) => {
    take(value);
    const me = game.me();
    // a prune rewrites every entry at once and a failed write never lands, so a page missing from the room says so again
    if (mine && me && !sameStoredValue(entries[me], mine)) void announceAs(mine);
    for (const listener of listeners) listener();
  });
  return {
    mine: build,
    announce: () => announceAs({ ...build, watchOnly: mine?.watchOnly ?? false }),
    announceWatchOnly() {
      const announced = announceAs({ ...build, watchOnly: true });
      // this page leaves the line of hosts at once, not when its announcement comes back
      for (const listener of listeners) listener();
      return announced;
    },
    hostLine: () => hostLine(builds, game.room(), storedCompatibility(), live ?? build),
    confirmLive(stamp) {
      live = stamp;
    },
    liveBuild: () => live,
    storedCompatibility,
    buildOf: (uid) => builds.get(uid),
    newestInRoom: () => newestOf(builds, game.room()),
    async prune(reachedRoomAt) {
      const room = game.room();
      const gone = Object.keys(entries).filter((uid) => !room.has(uid));
      for (const uid of goneSince.keys()) if (!gone.includes(uid)) goneSince.delete(uid);
      for (const uid of gone) if (!goneSince.has(uid)) goneSince.set(uid, Date.now());
      // a page cut off sees everyone else leave, and its write would drop the room's host once the connection is back
      const goneBy = Math.min(reachedRoomAt, Date.now() - GONE_FOR_MS);
      const left = new Set(gone.filter((uid) => goneSince.get(uid)! <= goneBy));
      if (left.size === 0) return;
      await store.write(buildsPath, Object.fromEntries(Object.entries(entries).filter(([uid]) => !left.has(uid))), FEATURE);
    },
    onChange(listener) {
      listeners.push(listener);
    },
  };
}
