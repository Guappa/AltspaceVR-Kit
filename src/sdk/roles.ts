import { TEXT } from "../text.ts";
import { errorCode } from "./errors.ts";

const ASK_AGAIN_MS = 2_000;
const ASKS = 30;
// SDK Play mode never gives a token, and local multiplayer takes a moment to say who its owner is
const PLAY_MODE_ASKS = 3;

const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

// Whether the local player owns the world: the room's own answer where the app gives one, else the role on its token. A space still loading gives neither, so the page asks again for a minute.
export async function ownsWorld(scene: BS.Scene, wait: (ms: number) => Promise<void> = pause): Promise<boolean> {
  let room = await scene.GetRoomInfo?.();
  for (let ask = 1; ; ask++) {
    // a room not joined yet names no kind and no world, and one that timed out or failed says nothing, so the token decides
    if (room?.ok && room.roomKind !== "") return room.world?.isOwner === true;
    try {
      return (await scene.GetRoleToken()).role === "owner";
    } catch (error) {
      const isPlayMode = errorCode(error).includes(TEXT.roles.appPlayModeWords);
      // in the app this mark covers staff too and can be faked, so it counts only in Play mode
      if (isPlayMode && scene.localUser?.isSpaceAdmin === true) return true;
      if (ask >= (isPlayMode ? PLAY_MODE_ASKS : ASKS)) {
        console.log(TEXT.roles.noToken(errorCode(error)));
        return false;
      }
      await wait(ASK_AGAIN_MS);
      if (room?.ok) room = await scene.GetRoomInfo?.();
    }
  }
}
