import { inRoom } from "../sdk/localPlayer.ts";
import type { Store } from "../sdk/store.ts";
import { TEXT } from "../text.ts";
import { untilInRoom } from "./arrival.ts";
import type { RoomBuilds } from "./builds.ts";
import { CLAIM_MS, type HostedRoom, ROOM_SETTLE_MS } from "./room.ts";
import { keepBuilds } from "./roomBuildsUpkeep.ts";

// The app's own match names who runs the room; outside a match nobody does.
export async function wireMatchHost(scene: BS.Scene, store: Store, game: HostedRoom, builds: RoomBuilds): Promise<void> {
  // a page already in the room names its host before this returns, for a world that reads it on the next line
  if (!inRoom(scene)) await untilInRoom(scene, store);
  const loadedAt = Date.now();
  let rejoining: ReturnType<typeof setTimeout> | undefined;
  const mayHost = (uid: string): boolean => (uid === game.me() ? !game.watchOnly : builds.buildOf(uid)?.watchOnly !== true);
  // every page reads the same seats from the server, so they all name the same stand-in while the match's host can't run it
  const chosen = (): string | null => {
    const able = (scene.match?.seats ?? []).filter((seat) => seat.isPresent && mayHost(seat.uid));
    const host = able.find((seat) => seat.isHost);
    return host?.uid ?? able.map((seat) => seat.uid).sort()[0] ?? null;
  };
  const follow = (): void => {
    const host = rejoining ? null : chosen();
    if (host === game.host) return;
    const wasHost = game.isHost();
    game.host = host;
    if (host !== null) console.log(TEXT.room.hostRuns(host === game.me() ? TEXT.room.thisPlayer : game.nameOf(host), host));
    // another page runs the game now, so what this one last knew gives way to what the room holds
    if (wasHost) store.catchUp();
  };
  scene.On("match-changed", follow);
  builds.onChange(follow);
  scene.On("host-ext", (event) => {
    const { command, evt } = event.detail;
    // the app raises it on arriving too, when there is nothing to take over
    if (command !== "instances" || evt !== "room" || Date.now() - loadedAt < ROOM_SETTLE_MS) return;
    // a host back from a lost connection takes on what the stand-in shared before it runs the game again
    clearTimeout(rejoining);
    rejoining = setTimeout(() => {
      rejoining = undefined;
      follow();
    }, CLAIM_MS);
    follow();
  });
  keepBuilds(game, builds);
  follow();
}
