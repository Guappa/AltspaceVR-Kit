import type { RoomBuilds } from "./builds.ts";
import { type HostedRoom, SILENCE_CHECK_MS } from "./room.ts";

// Pages announce their builds whoever hosts, as tables and update checks read them.
export function keepBuilds(game: HostedRoom, builds: RoomBuilds): void {
  void builds.announce();
  setInterval(() => {
    if (game.isHost()) void builds.prune(Date.now());
  }, SILENCE_CHECK_MS);
}
