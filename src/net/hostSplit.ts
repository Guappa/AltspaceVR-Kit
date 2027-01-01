// a claim is withdrawn or handed back within moments, so a second host still heard this long after is there to stay
const SPLIT_SETTLE_MS = 6000;
// long enough for the host that was cut off to give way first, or both would hand the game to each other
const HAND_BACK_MS = 12_000;
// when two late handovers cross or two pages take over from the same host, the one with the lower player id waits this long
const CROSSED_HAND_BACK_MS = 18_000;
// hosts beat about once a second, so one unheard this long has stopped running the game
const RIVAL_QUIET_MS = 3000;
// the app answers a write well within a second, so a stamp unanswered this long never left this page or its echo is held up
const CUT_OFF_MS = 3000;
// the messages a hung connection held back arrive together once it clears, so another host is first heard right after
const CUT_OFF_RECENT_MS = 10_000;
// a host that took over while a page was away is heard within a few beats, counted from when the connection is known to work
const RETURN_SETTLE_MS = 10_000;

export interface HostSplit {
  // the page loaded or reconnected and found itself named as host, which may be left over from before it went away
  cameBack(): void;
  // whether giving way to this host comes from having come back
  returningTo(uid: string): boolean;
  // this page got the game by a handover that may have arrived late; it gives the game back to this giver if that one still hosts
  handedOver(giver: string, giverHasLowerId: boolean): void;
  // this page took the game from a host the room had lost or stopped hearing; it settles with that one or another taker still hosting
  tookOver(from: string): void;
  stampSent(): void;
  stampAnswered(): void;
  // when this host sent the latest stamp the room is known to have answered
  reachedRoomAt(): number;
  check(): void;
  heard(uid: string): void;
  // the host this page leaves the game to, given the one it took the game from when that one went silent and the next in line
  giveWayTo(replaced: string | null, nextInLine: string | null): string | null;
}

export interface SplitRoom {
  isHost(): boolean;
  room(): ReadonlySet<string>;
  me(): string | undefined;
  // hosts on different builds wait for the live script to say which one goes on
  sharesMyBuild(uid: string): boolean;
}

// a page judges by its own unanswered writes or return, never by another's word, so no page can talk a host that stayed out of it
export function watchHostSplit({ isHost, room, me, sharesMyBuild }: SplitRoom): HostSplit {
  const rivals = new Map<string, { since: number; heardAt: number }>();
  let unansweredSince: number | null = null;
  let cutOffAt = Number.NEGATIVE_INFINITY;
  let reachedRoomAt = Number.NEGATIVE_INFINITY;
  let returningUntil = Number.NEGATIVE_INFINITY;
  let givenBy: string | null = null;
  let handedOverAt = Number.NEGATIVE_INFINITY;
  let giveBackAfter = HAND_BACK_MS;
  let tookOverFrom: string | null = null;
  let tookOverAt = Number.NEGATIVE_INFINITY;
  let backInRoomAt: number | null = null;
  // a host back in the room that stays quiet has stopped, so if it hosts again later it did not get the game by being missed
  const forgetStoppedHost = (now: number): void => {
    if (tookOverFrom === null) return;
    if (!room().has(tookOverFrom)) backInRoomAt = null;
    else backInRoomAt ??= now;
    if (backInRoomAt !== null && now - backInRoomAt >= RETURN_SETTLE_MS && !rivals.has(tookOverFrom)) tookOverFrom = null;
  };
  // two pages that took the game from the same host each stayed in the room, so neither has other grounds to give way
  const otherTaker = (formers: readonly (string | null)[], heardFor: (uid: string) => number): string | null => {
    const mine = me();
    const [first] = [...rivals]
      .filter(([uid, { since }]) => !formers.includes(uid) && sharesMyBuild(uid) && since < tookOverAt + RETURN_SETTLE_MS)
      .map(([uid]) => uid)
      .sort();
    if (first === undefined || mine === undefined) return null;
    return heardFor(first) >= (first < mine ? HAND_BACK_MS : CROSSED_HAND_BACK_MS) ? first : null;
  };
  const check = (): void => {
    if (!isHost()) {
      rivals.clear();
      unansweredSince = null;
      cutOffAt = Number.NEGATIVE_INFINITY;
      returningUntil = Number.NEGATIVE_INFINITY;
      givenBy = null;
      tookOverFrom = null;
      tookOverAt = Number.NEGATIVE_INFINITY;
      return;
    }
    const now = Date.now();
    if (unansweredSince !== null && now - unansweredSince >= CUT_OFF_MS) cutOffAt = now;
    forgetStoppedHost(now);
  };
  return {
    check,
    cameBack() {
      returningUntil = Number.POSITIVE_INFINITY;
    },
    returningTo: (uid) => (rivals.get(uid)?.since ?? Number.POSITIVE_INFINITY) < returningUntil,
    handedOver(giver, giverHasLowerId) {
      givenBy = giver;
      giveBackAfter = giverHasLowerId ? HAND_BACK_MS : CROSSED_HAND_BACK_MS;
      handedOverAt = Date.now();
      // how long another host was heard before this page passed the game on says nothing about hosting it now
      rivals.clear();
    },
    tookOver(from) {
      tookOverFrom = from;
      tookOverAt = Date.now();
      backInRoomAt = null;
    },
    stampSent() {
      unansweredSince ??= Date.now();
    },
    stampAnswered() {
      check();
      reachedRoomAt = unansweredSince ?? reachedRoomAt;
      unansweredSince = null;
      if (returningUntil === Number.POSITIVE_INFINITY) returningUntil = Date.now() + RETURN_SETTLE_MS;
    },
    reachedRoomAt: () => reachedRoomAt,
    heard(uid) {
      check();
      if (!isHost()) return;
      const now = Date.now();
      for (const [rival, { heardAt }] of rivals) if (now - heardAt >= RIVAL_QUIET_MS) rivals.delete(rival);
      rivals.set(uid, { since: rivals.get(uid)?.since ?? now, heardAt: now });
    },
    giveWayTo(replaced, nextInLine) {
      const now = Date.now();
      const heardFor = (uid: string): number => now - (rivals.get(uid)?.since ?? now);
      const successors = [...rivals.keys()].filter((uid) => uid !== replaced);
      const [successor] = successors;
      // of several, the one cut off in its turn gives way first, and following it would lose the game again
      if (successor !== undefined && successors.length === 1) {
        const { since } = rivals.get(successor)!;
        const settled = heardFor(successor) >= SPLIT_SETTLE_MS;
        // the room gave the game to the next in line, so a beat from anyone else has to last before it counts
        if (since < returningUntil && (successor === nextInLine || settled)) return successor;
        if (settled && cutOffAt >= since - CUT_OFF_RECENT_MS) return successor;
      }
      const formers = [replaced, tookOverFrom];
      for (const former of formers) if (former !== null && heardFor(former) >= HAND_BACK_MS) return former;
      // a giver that never stopped hosting is heard at once; one that starts later has no claim to the game
      const stillHosts = givenBy !== null && (rivals.get(givenBy)?.since ?? now) < handedOverAt + RETURN_SETTLE_MS;
      if (stillHosts && heardFor(givenBy!) >= giveBackAfter) return givenBy;
      return otherTaker(formers, heardFor);
    },
  };
}
