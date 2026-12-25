// a claim is withdrawn or handed back within moments, so a second host still heard this long after is there to stay
const SPLIT_SETTLE_MS = 6000;
// long enough for the host that was cut off to give way first, or both would hand the game to each other
const HAND_BACK_MS = 12_000;
// hosts beat about once a second, so one unheard this long has stopped running the game
const RIVAL_QUIET_MS = 3000;
// the app answers a write well within a second, so a stamp unanswered this long never left this page or its echo is held up
const CUT_OFF_MS = 3000;
// the messages a hung connection held back arrive together once it clears, so another host is first heard right after
const CUT_OFF_RECENT_MS = 10_000;

export interface HostSplit {
  stampSent(): void;
  stampAnswered(): void;
  check(): void;
  heard(uid: string): void;
  // the host this page leaves the game to, given the one it took the game from when that one went silent
  giveWayTo(replaced: string | null): string | null;
}

// a page judges by its own unanswered writes, never by what another page says, so no page can talk a healthy host out of the game
export function watchHostSplit(isHost: () => boolean): HostSplit {
  const rivals = new Map<string, { since: number; heardAt: number }>();
  let unansweredSince: number | null = null;
  let cutOffAt = Number.NEGATIVE_INFINITY;
  const check = (): void => {
    if (!isHost()) {
      rivals.clear();
      unansweredSince = null;
      cutOffAt = Number.NEGATIVE_INFINITY;
    } else if (unansweredSince !== null && Date.now() - unansweredSince >= CUT_OFF_MS) cutOffAt = Date.now();
  };
  return {
    check,
    stampSent() {
      unansweredSince ??= Date.now();
    },
    stampAnswered() {
      check();
      unansweredSince = null;
    },
    heard(uid) {
      check();
      if (!isHost()) return;
      const now = Date.now();
      for (const [rival, { heardAt }] of rivals) if (now - heardAt >= RIVAL_QUIET_MS) rivals.delete(rival);
      rivals.set(uid, { since: rivals.get(uid)?.since ?? now, heardAt: now });
    },
    giveWayTo(replaced) {
      const now = Date.now();
      const heardFor = (uid: string): number => now - (rivals.get(uid)?.since ?? now);
      const successors = [...rivals.keys()].filter((uid) => uid !== replaced);
      const [successor] = successors;
      // of several, the one cut off in its turn gives way first, and following it would lose the game again
      if (
        successor !== undefined &&
        successors.length === 1 &&
        heardFor(successor) >= SPLIT_SETTLE_MS &&
        cutOffAt >= rivals.get(successor)!.since - CUT_OFF_RECENT_MS
      )
        return successor;
      return replaced !== null && heardFor(replaced) >= HAND_BACK_MS ? replaced : null;
    },
  };
}
