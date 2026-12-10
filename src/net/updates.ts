import { errorCode } from "../sdk/errors.ts";
import { TEXT } from "../text.ts";
import { type BuildStamp, newerBuild, readBuildBanner, type RoomBuilds } from "./builds.ts";
import type { HostedRoom } from "./room.ts";

// a room learns of an upload by itself this often, even when nobody new joins
export const CHECK_EVERY_SECONDS = 60;

export interface UpdateNotice {
  // the page plays on beside a compatible build until its player rejoins; one that can't share the room's game leaves it watching
  kind: "compatible" | "incompatible";
  // empty when only the stored state's compatibility number says the room has moved on
  buildId: string;
  // the newer build's version for players, empty where it isn't known
  version: string;
}

export interface UpdateWatching {
  // the page's own script as the app loads it, read back with a query that skips any cache
  scriptUrl: string;
  // for the world's own notice: an incompatible build also calls off whatever the old build can't finish
  onUpdate(notice: UpdateNotice): void;
  checkEverySeconds?: number;
}

// two uploads of one commit can share an id, so the whole stamp decides whether the live build is another one
export function updateFor(mine: BuildStamp, live: BuildStamp): UpdateNotice | null {
  if (!newerBuild(live, mine) && !newerBuild(mine, live)) return null;
  const kind = live.compatibility === mine.compatibility ? "compatible" : "incompatible";
  return { kind, buildId: live.id, version: live.version };
}

const uncached = (url: string): string => `${url}${url.includes("?") ? "&" : "?"}build-check=${Date.now()}`;

type LiveBuild = { stamp: BuildStamp | null } | "unstreamed";

async function readLiveBuild(scriptUrl: string): Promise<LiveBuild> {
  const response = await fetch(uncached(scriptUrl), { cache: "no-store" });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  if (!response.body) return "unstreamed";
  const reader = response.body.getReader();
  // the banner is the script's first line, so the first chunk holds it and the rest is never downloaded
  const { value } = await reader.read();
  // the banner is in hand, so a stream that fails to cancel costs nothing
  reader.cancel().catch(() => {});
  return { stamp: value ? readBuildBanner(new TextDecoder().decode(value)) : null };
}

// A page never reloads itself (the app reloads the whole space and leaves the room), so every update is the player's rejoin.
export function watchForUpdates(game: HostedRoom, builds: RoomBuilds, watching: UpdateWatching): void {
  const { mine } = builds;
  let acted: UpdateNotice | null = null;
  const watchOnly = (notice: UpdateNotice, explanation: string): void => {
    acted = notice;
    console.warn(explanation);
    game.watchOnly = true;
    void builds.announceWatchOnly();
    watching.onUpdate(notice);
  };
  const act = (notice: UpdateNotice | null): void => {
    if (notice === null || acted?.kind === "incompatible" || acted?.buildId === notice.buildId) return;
    if (notice.kind === "incompatible") {
      watchOnly(notice, TEXT.updates.incompatible(notice.buildId));
      return;
    }
    acted = notice;
    console.log(TEXT.updates.compatible(notice.buildId));
    watching.onUpdate(notice);
  };
  // stored state a newer build wrote shuts this page out as surely as a newer player in the room
  const followStoredState = (): void => {
    const stored = builds.storedCompatibility();
    if (stored !== null && stored > mine.compatibility && acted?.kind !== "incompatible")
      watchOnly({ kind: "incompatible", buildId: "", version: "" }, TEXT.updates.storedNewer(stored, mine.compatibility));
  };
  let failing = false;
  const check = async (): Promise<void> => {
    try {
      const live = await readLiveBuild(watching.scriptUrl);
      const stamp = live === "unstreamed" ? null : live.stamp;
      if (stamp === null && !failing)
        console.warn(live === "unstreamed" ? TEXT.updates.unstreamed : TEXT.updates.noBanner(watching.scriptUrl));
      failing = stamp === null;
      if (!stamp) return;
      builds.confirmLive(stamp);
      act(updateFor(mine, stamp));
    } catch (error) {
      if (!failing) console.warn(TEXT.updates.checkFailed(watching.scriptUrl, errorCode(error)));
      failing = true;
    }
  };
  // any page can write an announcement, so a newer one only sends this page to the live script, which alone decides
  let promptedBy: string | null = null;
  const followRoom = (): void => {
    followStoredState();
    const newest = builds.newestInRoom();
    if (!newest || !newerBuild(newest, mine) || newest.id === promptedBy) return;
    promptedBy = newest.id;
    void check();
  };
  followRoom();
  builds.onChange(followRoom);
  void check();
  setInterval(
    () => {
      if (acted?.kind !== "incompatible") void check();
    },
    (watching.checkEverySeconds ?? CHECK_EVERY_SECONDS) * 1000,
  );
}
