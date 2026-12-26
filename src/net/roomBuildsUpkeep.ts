import type { RoomBuilds } from "./builds.ts";
import { type HostedRoom, SILENCE_CHECK_MS } from "./room.ts";

// a page cut off for a while sees everyone else leave, so a player's build goes only once they have been gone this long
const GONE_FOR_MS = 60_000;

// Pages announce their builds whoever hosts, as tables and update checks read them.
export function keepBuilds(game: HostedRoom, builds: RoomBuilds): void {
  void builds.announce();
  setInterval(() => {
    if (game.isHost()) void builds.prune(Date.now() - GONE_FOR_MS);
  }, SILENCE_CHECK_MS);
}
