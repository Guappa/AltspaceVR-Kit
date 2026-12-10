// the session id the app gives the local player before it has joined the room
const NOT_JOINED_ID = "local";

const joined = (user: BS.UserData | undefined): boolean => Boolean(user?.uid && user.id && user.id !== NOT_JOINED_ID);

// The app's localUser can lack its uid (only an `rsess_` session id) or keep the not-joined id while the room's list holds the player.
export function localPlayer(scene: Pick<BS.Scene, "localUser" | "users">): BS.UserData | undefined {
  const own = scene.localUser;
  if (own && joined(own)) return own;
  const sessionId = own?.id && own.id !== NOT_JOINED_ID ? own.id : undefined;
  const entry = Object.values(scene.users).find(
    (user) => user !== undefined && joined(user) && (user.isLocal || (own?.uid && user.uid === own.uid) || user.id === sessionId),
  );
  return entry ?? (own?.uid ? own : undefined);
}
