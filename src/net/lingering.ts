import type { HostedRoom } from "./room.ts";

// a page that hasn't looked for this long (another hosted, or it was frozen) no longer knows since when anyone is gone
const FORGETS_MS = 5000;

// Which of these players still count as here: those in the room, and those gone from it for less than the time given.
export function lingering(
  room: Pick<HostedRoom, "room">,
  absentSeconds: number,
): (uids: readonly string[], now: number) => Set<string> {
  const missingSince = new Map<string, number>();
  let lookedAt = 0;
  return (uids, now) => {
    if (now - lookedAt > FORGETS_MS) missingSince.clear();
    lookedAt = now;
    const present = room.room();
    return new Set(
      uids.filter((uid) => {
        if (present.has(uid)) missingSince.delete(uid);
        else if (!missingSince.has(uid)) missingSince.set(uid, now);
        return present.has(uid) || now - missingSince.get(uid)! < absentSeconds * 1000;
      }),
    );
  };
}
