import { errorCode } from "../sdk/errors.ts";
import { readTagged, senderOf } from "../sdk/oneShots.ts";
import type { Store } from "../sdk/store.ts";
import { TEXT } from "../text.ts";
import { watchAbsence } from "./absence.ts";
import { roomWasEmpty, wireAliveStamp } from "./alive.ts";
import { untilInRoom } from "./arrival.ts";
import { newerBuild, type RoomBuilds, sameBuild } from "./builds.ts";
import { watchHostSplit } from "./hostSplit.ts";

// everyone plays together; `host` is the one client that runs the game and serves everyone's requests
export interface HostedRoom {
  host: string | null;
  claimEpisode?: { startedAt: number; activityAt: number };
  // what the host's guards do once a second host has stopped, as its writes may stand where this page never heard them
  restateOwned?: Set<() => void>;
  // a page left on a build that can't share the room's game presses nothing; the world's views read it too
  watchOnly: boolean;
  me(): string | undefined;
  isHost(): boolean;
  room(): Set<string>;
  nameOf(uid: string): string;
}

export interface HostHeartbeat {
  onHeartbeat(handler: (uid: string) => void): void;
  // when the host was last heard from, in this page's ms; the host's snapshots are its heartbeat
  heardAt(): number;
  // whether this page has heard the current host's game (a snapshot, or a beat between rounds), so it could carry it on
  caughtUp(): boolean;
}

export interface RoomWiring {
  hostPath: string;
  handoverTag?: string;
  // the host's stamp of who it is and when, so a player arriving alone can tell a game left behind from a reconnect
  alivePath: string;
  builds: RoomBuilds;
  // a crash skips the last player's reset on leaving, so the world's fresh game also runs for a joiner of an empty room
  resetGame(): Promise<void>;
  aliveEverySeconds?: number;
  staleAfterSeconds?: number;
  resumeWithinSeconds?: number;
}

export interface RoomHandover {
  // passes the game to the next in line before this page stops running it, as a leaving host does
  handOver(): Promise<void>;
  // applying a map change can delay messages even when this page's timers keep running
  deferSilence(): void;
}

// The host stays host while they're here and may host; otherwise every client names the same player, first in line.
function chooseHost(current: string | null, room: ReadonlySet<string>, line: readonly string[]): string | null {
  if (current !== null && room.has(current) && line.includes(current)) return current;
  return line.find((uid) => room.has(uid)) ?? null;
}

function hostMissing(current: string | null, room: ReadonlySet<string>): boolean {
  return current === null || !room.has(current);
}

const readHost = (value: unknown): string | null => (typeof value === "string" ? value : null);
// the room's player list fills in over the first moments after loading, so a recorded host isn't replaced until then
export const ROOM_SETTLE_MS = 5000;
// a chosen player whose page never takes the role (an older copy of the world, a stalled page) is passed over after this
export const CLAIM_MS = 3000;
// two pages that see the room differently would claim against each other at network speed, so each lost claim waits longer
const LONGEST_CLAIM_BACKOFF_MS = 60_000;
// a stalled page or a headset taken off keeps its player in the room while their game stops, so a silent host is taken over from
export const HOST_SILENT_MS = 5000;
// anyone can keep a dispute going by writing the host key, so one ends this long after it began and a new one starts over
const LONGEST_DISPUTE_MS = 30_000;
export const SILENCE_CHECK_MS = 1000;
// checks this far apart mean this page was the one stalled, not the host
export const STALLED_MS = 3 * SILENCE_CHECK_MS;
// the app may announce a leave before the world's own list of players drops them; past this, silence takes over
export const LEAVE_SETTLE_MS = 2000;
const LEAVE_POLL_MS = 100;
// everyone but the chosen player claims this much later, as two claims that land together elect nobody
const CHOSEN_FIRST_MS = 500;

// Runs `then` once the leaver is out of the room as the world sees it, so an election never counts them as present.
export function waitUntilGone(leaver: string | null, room: () => Set<string>, then: () => void, waited = 0): void {
  if (leaver === null || !room().has(leaver) || waited >= LEAVE_SETTLE_MS) {
    then();
    return;
  }
  setTimeout(() => waitUntilGone(leaver, room, then, waited + LEAVE_POLL_MS), LEAVE_POLL_MS);
}

// Silence allowed before this player claims the host role: next in line first, each a claim window later in case one stalls
function claimAfter(host: string | null, me: string | undefined, line: readonly string[]): number | null {
  if (host === null || !me || me === host) return null;
  const place = line.filter((uid) => uid !== host).indexOf(me);
  return place < 0 ? null : HOST_SILENT_MS + place * CLAIM_MS;
}

function noteDispute(game: HostedRoom): void {
  game.claimEpisode ??= { startedAt: Date.now(), activityAt: Date.now() };
  game.claimEpisode.activityAt = Date.now();
}

// Writes this page's claims on the host key, at most one a claim window, and longer apart after each one overwritten.
function claimsOn(
  store: Store,
  game: HostedRoom,
  hostPath: string,
): {
  // the ms until this page may claim; 0 when the claim went out, Infinity while it may not host
  claim(): number;
  follow(host: string | null): void;
  abandon(): void;
  pending(): boolean;
  challenged(): string | null;
  replaced(): string | null;
} {
  let claimedAt = Number.NEGATIVE_INFINITY;
  let waitFrom = Number.NEGATIVE_INFINITY;
  let pending = false;
  let lostClaims = 0;
  let backOffUntil = 0;
  let challenged: string | null = null;
  let wonAt = Number.NEGATIVE_INFINITY;
  let revision = 0;
  return {
    claim() {
      const me = game.me();
      const now = Date.now();
      if (!me || game.watchOnly) return Number.POSITIVE_INFINITY;
      const wait = Math.max(backOffUntil, waitFrom + CLAIM_MS) - now;
      if (wait > 0) return wait;
      claimedAt = now;
      waitFrom = now;
      pending = true;
      if (game.host !== me) challenged = game.host !== null && game.room().has(game.host) ? game.host : null;
      if (challenged) noteDispute(game);
      const attempt = ++revision;
      void store.write(hostPath, me, "Host", () => revision === attempt && !game.watchOnly);
      return 0;
    },
    abandon() {
      pending = false;
      challenged = null;
      revision += 1;
      waitFrom = Date.now();
      // a claim given up was not overwritten, so what follows it makes no later claim wait longer
      claimedAt = Number.NEGATIVE_INFINITY;
    },
    pending: () => pending,
    // a challenged host that answers no sooner than a silence after the claim landed was silent indeed
    challenged: () => (pending || Date.now() - wonAt < HOST_SILENT_MS ? challenged : null),
    // the silent host this page claimed from, for as long as the page keeps the role
    replaced: () => challenged,
    follow(host) {
      if (pending && host === game.me()) wonAt = Date.now();
      pending = false;
      if (host !== game.me()) {
        challenged = null;
        revision += 1;
      }
      if (host === null || host === game.me()) return;
      const now = Date.now();
      // losing a role held past a claim window is a handover, not a claim overwritten
      if (now - claimedAt >= CLAIM_MS) {
        lostClaims = 0;
        return;
      }
      lostClaims += 1;
      backOffUntil = now + Math.min(LONGEST_CLAIM_BACKOFF_MS, CLAIM_MS * 2 ** (lostClaims - 1));
    },
  };
}

// how long the host has been silent while this page was running to hear it; a page that was itself stalled counts from waking
function silenceOf(heardAt: number, awakeSince: number, now: number): number {
  return now - Math.max(heardAt, awakeSince);
}

export async function wireRoom(
  scene: BS.Scene,
  store: Store,
  game: HostedRoom,
  link: HostHeartbeat,
  {
    hostPath,
    handoverTag = `${hostPath}:handover`,
    alivePath,
    builds,
    resetGame,
    aliveEverySeconds,
    staleAfterSeconds,
    resumeWithinSeconds,
  }: RoomWiring,
): Promise<RoomHandover> {
  await untilInRoom(scene, store);
  const loadedAt = Date.now();
  const settled = (): boolean => Date.now() - loadedAt >= ROOM_SETTLE_MS;
  const { claim, follow, abandon, pending, challenged, replaced } = claimsOn(store, game, hostPath);
  const split = watchHostSplit({
    isHost: () => game.isHost(),
    room: () => game.room(),
    me: () => game.me(),
    sharesMyBuild(uid) {
      const theirs = builds.buildOf(uid);
      return theirs !== undefined && sameBuild(theirs, builds.mine);
    },
  });
  const absence = watchAbsence(() => game.room(), split.reachedRoomAt);
  let awakeSince = loadedAt;
  let checkedAt = loadedAt;
  let resumingUntil = 0;
  const deferSilence = (): void => {
    awakeSince = Date.now();
  };
  const observePause = (now: number): void => {
    if (now - checkedAt > STALLED_MS || store.writing()) awakeSince = now;
  };
  // a page that has run the game and lost it follows whoever holds it, like any returning host, so it can't flap
  let hostedHere = false;
  // only code that may host writes a fresh game, so a page that can't follow the room's build never resets newer state
  const resetIfFollowing = (): Promise<void> => {
    const me = game.me();
    if (!game.watchOnly && me && builds.hostLine().includes(me)) return resetGame();
    console.log(TEXT.room.resetLeftToNewer);
    return Promise.resolve();
  };
  let claiming = false;
  const claimIfStillMissing = (after: number): void => {
    if (claiming) return;
    claiming = true;
    setTimeout(() => {
      claiming = false;
      const me = game.me();
      if (me && hostMissing(game.host, game.room()) && builds.hostLine().includes(me)) claim();
    }, after);
  };
  let handingOver = false;
  // whom the game goes to while the message saying so is on its way; undefined once this page has followed or got the game back
  let handingTo: string | null | undefined;
  const passHost = async (host: string | null): Promise<void> => {
    if (!game.isHost() || handingOver) return;
    handingOver = true;
    handingTo = host;
    try {
      await scene.OneShot({ tag: handoverTag, host });
      if (handingTo !== undefined) takeHost(host, true);
      await store.write(hostPath, host, "Host", () => game.host === host);
    } catch (error) {
      handingTo = undefined;
      console.warn(TEXT.room.handoverMissed(errorCode(error)));
    } finally {
      handingOver = false;
    }
  };
  const handOver = (): Promise<void> => {
    const me = game.me();
    const others = new Set([...game.room()].filter((uid) => uid !== me));
    return passHost(chooseHost(null, others, builds.hostLine()));
  };
  // only the chosen player writes, so the clients that agree on who it is don't all write at once
  let waiting = false;
  const elect = (): void => {
    const settling = ROOM_SETTLE_MS - (Date.now() - loadedAt);
    if (game.host !== null && settling > 0) {
      if (!waiting) {
        waiting = true;
        setTimeout(() => {
          waiting = false;
          elect();
        }, settling);
      }
      return;
    }
    // a host left only watching must not write what newer code reads, so it passes the game on at once
    if (game.isHost() && game.watchOnly) {
      void handOver();
      return;
    }
    const chosen = chooseHost(game.host, game.room(), builds.hostLine());
    if (chosen === game.host) return;
    // a room left with only pages that can't follow its build has nobody to run the game
    if (chosen === null) {
      if (game.isHost()) void passHost(null);
      return;
    }
    const me = game.me();
    if (chosen === me) {
      const wait = claim();
      if (wait > 0 && wait <= CLAIM_MS) claimIfStillMissing(wait);
    }
    // a host on a build the room can't follow passes the game on at once, as it must not write what newer code reads
    else if (game.isHost() && me && !builds.hostLine().includes(me)) void handOver();
    else if (!game.isHost()) claimIfStillMissing(CLAIM_MS + CHOSEN_FIRST_MS);
  };
  // a newer build takes the role from an older one it can follow, once it has heard the game it would carry on
  let handoverAskedAt = Number.NEGATIVE_INFINITY;
  const takeOverForNewerBuild = (): void => {
    const me = game.me();
    const host = game.host;
    if (!me || hostedHere || !settled() || host === null || host === me) return;
    const line = builds.hostLine();
    if (line[0] !== me || !line.includes(host) || !link.caughtUp()) return;
    const mine = builds.buildOf(me);
    const theirs = builds.buildOf(host);
    if (!mine || !theirs || !newerBuild(mine, theirs) || Date.now() - handoverAskedAt < CLAIM_MS) return;
    handoverAskedAt = Date.now();
    void scene
      .OneShot({ tag: handoverTag, request: true, host })
      .catch((error: unknown) => console.warn(TEXT.room.handoverMissed(errorCode(error))));
  };
  const lostRole = (host: string, handedOver: boolean): void => {
    const hostBuild = builds.buildOf(host);
    const newer = hostBuild !== undefined && newerBuild(hostBuild, builds.mine);
    if (newer) console.log(TEXT.room.newerBuildHosts(game.nameOf(host), host));
    else if (!handedOver) console.warn(TEXT.room.claimLost(game.nameOf(host), host));
  };
  const refused = new Set<string | null>();
  const nextInLine = (): string | null =>
    chooseHost(null, new Set([...game.room()].filter((uid) => uid !== game.host)), builds.hostLine());
  // the app can name this page's player only after the page has read who hosts
  let namedBeforeKnown = false;
  const noticeReturn = (): void => {
    if (!namedBeforeKnown || !game.me()) return;
    namedBeforeKnown = false;
    if (game.isHost()) split.cameBack();
  };
  const takeHost = (host: string | null, handedOver = false, resuming = false): void => {
    if (handedOver) {
      abandon();
      delete game.claimEpisode;
      handingTo = undefined;
    }
    if (host === game.host) return;
    const me = game.me();
    const namedOnArrival = game.host === null && host !== null && !handedOver && !pending();
    if (host === me && game.host !== null && !handedOver && !pending()) return;
    const now = Date.now();
    observePause(now);
    const silent = silenceOf(link.heardAt(), awakeSince, now) >= HOST_SILENT_MS;
    const woke = now < resumingUntil || now - checkedAt > HOST_SILENT_MS;
    // a host hears no echoes of its own one-shots, so its silence needs a resync or a measured page stall
    const missing = hostMissing(game.host, game.room());
    // with the host gone or silent every honest page expects the same successor, so a console claim can't jump the line
    const expected = host === null || host === nextInLine() || !settled();
    const refusedClaim = host !== null && host === challenged() && game.room().has(host);
    const mayFollow =
      handedOver || refusedClaim || (game.isHost() ? missing || woke || (resuming && silent) : (missing || silent) && expected);
    if (!mayFollow) {
      if (game.isHost() && me) {
        if (!refused.has(host)) console.warn(TEXT.room.claimRefused(host === null ? TEXT.room.noHost : game.nameOf(host), host));
        refused.add(host);
        noteDispute(game);
        void store.write(hostPath, me, "Host", () => game.isHost() && !game.watchOnly);
      }
      return;
    }
    follow(host);
    if (host !== me) delete game.claimEpisode;
    if (host === me && me) hostedHere = true;
    if (namedOnArrival && host === me) split.cameBack();
    namedBeforeKnown = namedOnArrival && !me;
    const wasHost = game.isHost();
    if (wasHost && host !== null) lostRole(host, handedOver);
    if (host !== null) console.log(TEXT.room.hostRuns(host === me ? TEXT.room.thisPlayer : game.nameOf(host), host));
    if (host === me && game.host !== null && !handedOver) split.tookOver(game.host);
    game.host = host;
    // a host skips what the room tells it, even the state it is handed on returning, so on losing the role it hears all of it
    if (wasHost) store.catchUp();
    if (refusedClaim) awakeSince = now;
    resumingUntil = 0;
  };
  // only the live script vouches for a build, so the game goes only to a page announcing that one
  const mayPassTo = (uid: string): boolean => {
    const candidate = builds.buildOf(uid);
    const live = builds.liveBuild();
    if (!candidate || !live || builds.hostLine()[0] !== uid) return false;
    return sameBuild(candidate, live) && newerBuild(candidate, builds.mine);
  };
  // two hosts that refused each other both act at the next beat, and the one on the older build passes the game on then
  const mayPassToMe = (uid: string | null): boolean => {
    const theirs = uid === null ? undefined : builds.buildOf(uid);
    const live = builds.liveBuild();
    if (live && !sameBuild(builds.mine, live)) return false;
    return !!theirs && refused.has(uid) && builds.hostLine()[0] === game.me() && newerBuild(builds.mine, theirs);
  };
  const gaveWay = (rival: string): boolean => {
    noticeReturn();
    split.heard(rival);
    const next = nextInLine();
    const successor = game.isHost() ? split.giveWayTo(replaced(), mayPassToMe(next) ? null : next) : null;
    if (successor === null || !game.room().has(successor) || !builds.hostLine().includes(successor)) return false;
    if (handingOver) return true;
    console.warn(TEXT.room.splitEnded(game.nameOf(successor), successor));
    const onlyCameBack = split.returningTo(successor);
    void passHost(successor).then(() => {
      // a page that only came back to its old name never carried the game on, so its newer build may still take the role
      if (onlyCameBack && !game.isHost()) hostedHere = false;
    });
    return true;
  };
  link.onHeartbeat((uid) => {
    // a refused page still running the game would run it beside this one for good, so the better build ends the split
    if (game.isHost() && refused.has(uid) && game.room().has(uid) && mayPassTo(uid)) {
      void passHost(uid);
      return;
    }
    if (gaveWay(uid)) return;
    if (game.claimEpisode && refused.has(uid)) noteDispute(game);
    if (uid !== challenged() || !game.room().has(uid)) return;
    const restoring = game.isHost() || pending();
    if (game.host === uid) {
      follow(uid);
      delete game.claimEpisode;
      deferSilence();
    } else takeHost(uid);
    if (!restoring) return;
    void store.write(hostPath, uid, "Host", () => game.host === uid);
    // that host may have given way to this page's claim meanwhile, and the key alone never makes a page host again
    void scene
      .OneShot({ tag: handoverTag, host: uid })
      .catch((error: unknown) => console.warn(TEXT.room.handoverMissed(errorCode(error))));
  });
  // kit-feature-exception: the host handover sits under wireRequests, which needs a host to send to
  scene.On("one-shot", (event) => {
    const message = readTagged(event.detail.data, handoverTag);
    const sender = senderOf(scene, event.detail.fromId);
    if (!message || !sender) return;
    if (message.request === true) {
      if (game.isHost() && message.host === game.host && mayPassTo(sender.uid)) void passHost(sender.uid);
      return;
    }
    // a second host gives way to this one, which ran the game all along
    if (game.isHost() && message.host === game.me()) for (const restate of game.restateOwned ?? []) restate();
    // a host this page replaced confirms that by handing over to it, and may name nobody else
    const confirms = sender.uid === replaced() && message.host === game.me();
    if (sender.uid !== game.host && sender.uid !== challenged() && !confirms) return;
    if (message.host !== null && typeof message.host !== "string") return;
    takeHost(message.host, true);
    // a leaving host's page can close before its own write goes out, and it would then come back to its own name
    if (!game.isHost() || message.host === null) return;
    void store.write(hostPath, message.host, "Host", () => game.isHost());
    split.handedOver(sender.uid, sender.uid < message.host);
  });
  takeHost(readHost(await store.read(hostPath, "Host")));
  scene.On("space-state", (event) => {
    if (!event.detail.full || game.host === null) return;
    // a reconnect flushes old claims after the room may already have elected someone else
    abandon();
    const now = Date.now();
    // a page that lost the room sees everyone leave, while a short hiccup is no reason to give the game away
    if (game.isHost() && absence.justBack()) split.cameBack();
    if (game.isHost() && silenceOf(link.heardAt(), awakeSince, now) >= HOST_SILENT_MS) resumingUntil = now + CLAIM_MS;
  });
  store.watch(hostPath, (value, live) => {
    const host = readHost(value);
    // a host in the room answers every claim at once, so a fresh copy of the room naming another was made while this page was away
    if (!live && game.isHost() && host !== null && host !== game.me()) split.cameBack();
    // the successor can write its own name before this page's handover message counts as sent
    takeHost(host, handingTo !== undefined && host === handingTo, !live);
    elect();
  });
  scene.On("user-joined", () => {
    absence.notice();
    elect();
  });
  const afterLeaving = (): void => {
    absence.notice();
    if (challenged() !== null && !game.room().has(challenged()!)) abandon();
    for (const host of refused) if (host === null || !game.room().has(host)) refused.delete(host);
    if (refused.size === 0) delete game.claimEpisode;
    elect();
  };
  scene.On("user-left", (event) => {
    const leaver = (event.detail as { uid?: unknown } | undefined)?.uid;
    waitUntilGone(typeof leaver === "string" ? leaver : null, () => game.room(), afterLeaving);
  });
  scene.On("user-leaving", (event) => {
    const { isLastUser, waitUntil } = event.detail;
    if (isLastUser) {
      waitUntil(resetIfFollowing());
      return;
    }
    if (game.isHost()) waitUntil(handOver());
  });
  builds.onChange(elect);
  const foundAlive = await wireAliveStamp(store, game, alivePath, aliveEverySeconds, split);
  // a host that wakes from a stall long enough to be taken over from looks up who runs the game before running it again
  let silenceClaimedAt = 0;
  setInterval(() => {
    const now = Date.now();
    observePause(now);
    absence.notice();
    noticeReturn();
    split.check();
    if (now - checkedAt > STALLED_MS) {
      if (game.isHost() && now - checkedAt > HOST_SILENT_MS) {
        resumingUntil = now + CLAIM_MS;
        void store.read(hostPath, "Host").then((value) => takeHost(readHost(value), false, true));
      }
      awakeSince = now;
    }
    checkedAt = now;
    const episode = game.claimEpisode;
    const quiet = episode && challenged() === null && now - episode.activityAt >= CLAIM_MS;
    if (episode && (quiet || now - episode.startedAt >= LONGEST_DISPUTE_MS)) delete game.claimEpisode;
    // a player who left takes their announced build with them, so the entries never outgrow the room
    if (game.isHost() && settled()) void builds.prune(split.reachedRoomAt());
    takeOverForNewerBuild();
    const me = game.me();
    const wait = claimAfter(game.host, me, builds.hostLine());
    const silent = silenceOf(link.heardAt(), awakeSince, now);
    if (!me || wait === null || silent < wait || now - silenceClaimedAt < CLAIM_MS) return;
    silenceClaimedAt = now;
    const silentHost = game.host;
    void store.read(hostPath, "Host").then((value) => {
      observePause(Date.now());
      if (game.host !== silentHost || silenceOf(link.heardAt(), awakeSince, Date.now()) < wait) return;
      // a missed handover one-shot leaves the new host's key waiting for the old host's silence
      takeHost(readHost(value));
      if (game.host !== silentHost) return;
      if (claim() === 0) console.warn(TEXT.room.hostSilent(game.nameOf(silentHost!), Math.round(silent / 1000)));
    });
  }, SILENCE_CHECK_MS);
  void builds.announce();
  elect();
  setTimeout(() => {
    const me = game.me();
    const othersPresent = [...game.room()].some((uid) => uid !== me);
    const found = foundAlive();
    if (!roomWasEmpty(found, me, othersPresent, Date.now(), staleAfterSeconds, resumeWithinSeconds)) return;
    console.log(found ? TEXT.room.leftBehind(game.nameOf(found.uid), found.uid) : TEXT.room.neverRun);
    void resetIfFollowing();
  }, ROOM_SETTLE_MS);
  return { handOver, deferSilence };
}
