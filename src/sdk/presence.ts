import { TEXT } from "../text.ts";
import { errorCode } from "./errors.ts";

export interface LocalPresence {
  // a zone the player has provably left (another zone far off took them in) drops whatever count it still holds
  forget(): void;
  stop(): void;
}

// the player's hands fire zones too, but reaching into a zone isn't standing in it
const HAND_TAGS = new Set(["BSLocalCharacterLeftHand", "BSLocalCharacterRightHand"]);

// Body, head and feet each enter and leave a zone, so the local player is inside while any of them is.
export function watchLocalPresence(zone: BS.GameObject, onChange: (inside: boolean) => void): LocalPresence {
  let contacts = 0;
  const track =
    (step: number) =>
    (event: CustomEvent<{ user?: BS.UserData; tag?: string }>): void => {
      if (!event.detail.user?.isLocal || HAND_TAGS.has(event.detail.tag ?? "")) return;
      const wasInside = contacts > 0;
      contacts = Math.max(0, contacts + step);
      if (contacts > 0 !== wasInside) onChange(contacts > 0);
    };
  const entered = track(1);
  const exited = track(-1);
  zone.On("trigger-enter", entered);
  zone.On("trigger-exit", exited);
  // a player already standing in the zone entered before anyone listened; switching it back on reports them again
  const recheckFailed = (error: unknown): void => console.warn(TEXT.presence.recheckFailed(zone.name ?? "", errorCode(error)));
  zone.SetActive(false).catch(recheckFailed);
  zone.SetActive(true).catch(recheckFailed);
  return {
    forget(): void {
      if (contacts === 0) return;
      contacts = 0;
      onChange(false);
    },
    stop(): void {
      zone.Off("trigger-enter", entered);
      zone.Off("trigger-exit", exited);
    },
  };
}
