import type { Store } from "../sdk/store.ts";
import type { HostedRoom } from "./room.ts";

// the host writes who it is and when on this beat
export const ALIVE_EVERY_SECONDS = 2;
// a solo player's own dropped connection resumes their game; a return after this is a new visit, which starts fresh
export const RESUME_WITHIN_SECONDS = 120;
// a host reloading for a new version is silent longer than a few beats, so a stamp is left behind only past the resume window
const MISSED_BEATS = 2.5;
export function staleAfterSeconds(aliveEverySeconds: number): number {
  return Math.max(RESUME_WITHIN_SECONDS, aliveEverySeconds * MISSED_BEATS);
}
export const STALE_AFTER_SECONDS = staleAfterSeconds(ALIVE_EVERY_SECONDS);

export interface AliveStamp {
  uid: string;
  at: number;
}

export function readAliveStamp(value: unknown): AliveStamp | null {
  if (value === null || typeof value !== "object") return null;
  const { uid, at } = value as Record<string, unknown>;
  if (typeof uid !== "string" || typeof at !== "number" || !Number.isFinite(at)) return null;
  return { uid, at };
}

// Only an arrival alone resets a left-behind game: with anyone present, a quiet host hands over by silence instead.
export function roomWasEmpty(
  stamp: AliveStamp | null,
  me: string | undefined,
  othersPresent: boolean,
  now: number,
  staleAfterSeconds: number = STALE_AFTER_SECONDS,
  resumeWithinSeconds: number = RESUME_WITHIN_SECONDS,
): boolean {
  if (othersPresent) return false;
  if (stamp === null) return true;
  // the player's own stamp was written on this same device clock, so its age needs no allowance for skew
  const after = stamp.uid === me ? resumeWithinSeconds : staleAfterSeconds;
  return now - stamp.at > after * 1000;
}

const FEATURE = "Alive stamp";

export interface StampAnswers {
  stampSent(): void;
  // anything arriving at the stamp's path counts, as only a connection that works brings it
  stampAnswered(): void;
}

// The host stamps the room; the stamp as this page found it stays current with others' writes, never with its own.
export async function wireAliveStamp(
  store: Store,
  game: HostedRoom,
  alivePath: string,
  aliveEverySeconds: number = ALIVE_EVERY_SECONDS,
  answers?: StampAnswers,
): Promise<() => AliveStamp | null> {
  let found = readAliveStamp(await store.read(alivePath, FEATURE));
  store.watch(alivePath, (value, live) => {
    const stamp = readAliveStamp(value);
    if (live) answers?.stampAnswered();
    if (live && stamp?.uid === game.me()) return;
    // a stamp that arrives live was written just now, whatever the writer's clock says
    found = stamp && live ? { uid: stamp.uid, at: Date.now() } : stamp;
  });
  setInterval(() => {
    const me = game.me();
    if (me && game.isHost()) {
      answers?.stampSent();
      void store.write(
        alivePath,
        { uid: me, at: Date.now() } satisfies AliveStamp,
        FEATURE,
        () => game.isHost() && !game.watchOnly,
      );
    }
  }, aliveEverySeconds * 1000);
  return () => found;
}
