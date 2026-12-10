import { TEXT } from "../text.ts";
import { errorCode } from "./errors.ts";

const ASK_AGAIN_MS = 2_000;
const ASKS = 30;

const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

// Whether the local player owns the world: the room's own answer where the app gives one, else the role on its token, which a space still loading refuses, so the page asks again for a minute.
export async function ownsWorld(scene: BS.Scene, wait: (ms: number) => Promise<void> = pause): Promise<boolean> {
  const room = await scene.GetRoomInfo?.();
  // a room info that timed out or failed says nothing about the owner, so the token decides
  if (room?.ok) return room.world?.isOwner === true;
  for (let ask = 1; ; ask++) {
    try {
      return (await scene.GetRoleToken()).role === "owner";
    } catch (error) {
      if (ask >= ASKS) {
        console.log(TEXT.roles.noToken(errorCode(error)));
        return false;
      }
      await wait(ASK_AGAIN_MS);
    }
  }
}
