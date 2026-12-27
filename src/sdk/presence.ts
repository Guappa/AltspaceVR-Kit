import { TEXT } from "../text.ts";
import { errorCode } from "./errors.ts";

export interface LocalPresence {
  // a zone the player has provably left (another zone far off took them in) drops whatever count it still holds
  forget(): void;
  // reports a player already standing in the zone again
  recheck(): void;
  stop(): void;
}

export interface ContactDetail {
  user?: BS.UserData;
  tag?: string;
}

// the player's hands fire zones too, but reaching into a zone isn't standing in it
const HAND_TAGS = new Set(["BSLocalCharacterLeftHand", "BSLocalCharacterRightHand"]);
// only the local player carries these tags, and the app can send their contact with no user when it can't place the local player
const LOCAL_BODY_TAGS = new Set(["BSLocalCharacter", "BSLocalCharacterHead", "BSLocalCharacterFeet"]);

// A trigger contact from this page's own player's body, head or feet.
export function isLocalContact(detail: ContactDetail): boolean {
  const tag = detail.tag ?? "";
  if (HAND_TAGS.has(tag)) return false;
  return detail.user?.isLocal === true || LOCAL_BODY_TAGS.has(tag);
}

// Body, head and feet each enter and leave a zone, so the local player is inside while any of them is.
export function watchLocalPresence(zone: BS.GameObject, onChange: (inside: boolean) => void): LocalPresence {
  let contacts = 0;
  const track =
    (step: number) =>
    (event: CustomEvent<ContactDetail>): void => {
      if (!isLocalContact(event.detail)) return;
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
  const recheck = (): void => {
    zone.SetActive(false).catch(recheckFailed);
    zone.SetActive(true).catch(recheckFailed);
  };
  recheck();
  return {
    recheck,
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
