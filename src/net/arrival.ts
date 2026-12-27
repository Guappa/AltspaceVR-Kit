import { inRoom } from "../sdk/localPlayer.ts";
import { roomJoined, type Store } from "../sdk/store.ts";

// A room not joined yet looks empty, and a page believing that would run a second game beside its host's.
export async function untilInRoom(scene: BS.Scene, store: Store): Promise<void> {
  if (store.shared && !inRoom(scene)) await roomJoined(scene);
}
