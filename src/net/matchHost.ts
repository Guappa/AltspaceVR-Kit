import type { Store } from "../sdk/store.ts";
import { TEXT } from "../text.ts";
import { CLAIM_MS, type HostedRoom } from "./room.ts";

// Every page reads the same seats from the server, so they all name the same stand-in while the match's host is away.
function hostOfMatch(match: BS.Match | null | undefined): string | null {
  const present = (match?.seats ?? []).filter((seat) => seat.isPresent);
  const host = present.find((seat) => seat.isHost);
  return host?.uid ?? present.map((seat) => seat.uid).sort()[0] ?? null;
}

// The app's own match names who runs the room; outside a match nobody does.
export function wireMatchHost(scene: BS.Scene, store: Store, game: HostedRoom): void {
  let rejoining = false;
  const follow = (): void => {
    const host = rejoining ? null : hostOfMatch(scene.match);
    if (host === game.host) return;
    game.host = host;
    if (host !== null) console.log(TEXT.room.hostRuns(host === game.me() ? TEXT.room.thisPlayer : game.nameOf(host), host));
  };
  scene.On("match-changed", follow);
  scene.On("space-state", (event) => {
    if (!event.detail.full || !game.isHost()) return;
    // a host back from a lost connection takes on what the stand-in shared before it runs the game again
    rejoining = true;
    follow();
    store.catchUp();
    setTimeout(() => {
      rejoining = false;
      follow();
    }, CLAIM_MS);
  });
  follow();
}
