import { inRoom } from "../sdk/localPlayer.ts";
import { placeInRoom, roomJoined, type Store } from "../sdk/store.ts";

const arrivals = new WeakMap<Store, Promise<unknown>>();

// the room's values can come long before the player, and a host chosen in between knows nobody
const arrival = async (scene: BS.Scene): Promise<boolean> => (await roomJoined(scene)) && placeInRoom(scene);

// A room not joined yet looks empty, and a page believing that would run a second game beside its host's.
export async function untilInRoom(scene: BS.Scene, store: Store): Promise<void> {
  if (!store.shared || inRoom(scene)) return;
  // one wait for every feature, so a room that can't be joined holds up the page once
  const waiting = arrivals.get(store) ?? arrival(scene);
  arrivals.set(store, waiting);
  await waiting;
}
