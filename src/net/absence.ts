// the others are back in the room moments before the state that a reconnect brings
const RECENTLY_MS = 10_000;

export interface Absence {
  notice(): void;
  // whether this page lost the room and is only now back in it
  justBack(): boolean;
}

// A page that lost its connection sees everyone else leave at once and hears no answer from the room while they are gone.
export function watchAbsence(room: () => ReadonlySet<string>, reachedRoomAt: () => number): Absence {
  let hadCompany = false;
  let leftAloneAt: number | null = null;
  let lastAloneAt = Number.NEGATIVE_INFINITY;
  return {
    notice() {
      const now = Date.now();
      if (room().size > 1) {
        hadCompany = true;
        leftAloneAt = null;
        return;
      }
      if (hadCompany) leftAloneAt = now;
      hadCompany = false;
      if (leftAloneAt === null) return;
      // an answer from the room means the others really left
      if (reachedRoomAt() > leftAloneAt) {
        leftAloneAt = null;
        lastAloneAt = Number.NEGATIVE_INFINITY;
      } else lastAloneAt = now;
    },
    justBack: () => Date.now() - lastAloneAt < RECENTLY_MS,
  };
}
