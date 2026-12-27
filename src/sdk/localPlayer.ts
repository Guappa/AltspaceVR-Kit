import { TEXT } from "../text.ts";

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

export const inRoom = (scene: Pick<BS.Scene, "localUser" | "users">): boolean => joined(localPlayer(scene));

export interface SessionRecord {
  uid: string;
  session: string;
}

export function sessionPresent(scene: Pick<BS.Scene, "users">, record: SessionRecord): boolean {
  return Object.values(scene.users).some((user) => joined(user) && user?.uid === record.uid && user.id === record.session);
}

export interface SessionWait {
  purpose: string;
  signal?: AbortSignal;
  timeoutMs?: number;
  recheckMs?: number;
}

export function waitForLocalSession(
  scene: Pick<BS.Scene, "localUser" | "users" | "On" | "Off">,
  { purpose, signal, timeoutMs = 30_000, recheckMs = 500 }: SessionWait,
): Promise<BS.UserData> {
  return new Promise((resolve, reject) => {
    let finished = false;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    let recheck: ReturnType<typeof setInterval> | undefined;
    const cleanup = (): void => {
      finished = true;
      clearTimeout(timeout);
      clearInterval(recheck);
      scene.Off("user-joined", check);
      scene.Off("user-leaving", cancelled);
      signal?.removeEventListener("abort", cancelled);
    };
    const cancelled = (): void => {
      if (finished) return;
      cleanup();
      reject(new Error(TEXT.localSession.cancelled(purpose)));
    };
    const check = (): void => {
      if (finished) return;
      const user = localPlayer(scene);
      if (!joined(user)) return;
      cleanup();
      resolve(user!);
    };
    if (signal?.aborted) return cancelled();
    scene.On("user-joined", check);
    scene.On("user-leaving", cancelled);
    signal?.addEventListener("abort", cancelled, { once: true });
    timeout = setTimeout(() => {
      cleanup();
      reject(new Error(TEXT.localSession.timeout(purpose)));
    }, timeoutMs);
    recheck = setInterval(check, recheckMs);
    check();
  });
}
