import { inRoom } from "../sdk/localPlayer.ts";
import { placeInRoom, roomJoined, type Store } from "../sdk/store.ts";

// A room not joined yet looks empty, and a page believing that would run a second game beside its host's.
export async function untilInRoom(scene: BS.Scene, store: Store): Promise<void> {
  if (!store.shared || inRoom(scene)) return;
  // the room's values can come long before the player, and a host elected in between knows nobody
  const joined = (await roomJoined(scene)) && (await placeInRoom(scene));
  // a page that gave up shares nothing, or its game would reach a room it joins later
  if (!joined) store.shared = false;
}
