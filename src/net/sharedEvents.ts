import type { SharedEventRecord } from "../math/sharedEvents.ts";
import type { HostedRoom } from "./room.ts";

// Who times a shared event: the page that timed it while it is here, so a newcomer never re-times one under way; else the host.
export function timesSharedEvent(
  game: Pick<HostedRoom, "host" | "me" | "room" | "watchOnly">,
  record: Pick<SharedEventRecord, "decidedBy"> | null,
): boolean {
  const me = game.me();
  if (!me || game.watchOnly) return false;
  const decider = record !== null && game.room().has(record.decidedBy) ? record.decidedBy : game.host;
  return decider === me;
}
