import type { AccessGrant, ScoreServer } from "./scoreServer.ts";
import type { Visibility } from "./visibility.ts";

// a lapsed membership or one just bought shows within this long without the player rejoining
export const ACCESS_CHECK_MS = 5 * 60_000;
// setTimeout fires at once for a longer delay, so a far-off until is timed in steps of this
const LONGEST_TIMER_MS = 2 ** 31 - 1;

export interface AccessOptions {
  everyMs?: number;
}

export interface AccessWiring {
  // asks the server again now, such as after the player has joined a membership
  refresh(): Promise<void>;
  dispose(): void;
}

// Passes the lists the world's server holds the local player on to setAccess now, on the local player's join and every few minutes.
export function wireAccess(
  scene: Pick<BS.Scene, "On" | "Off">,
  server: Pick<ScoreServer, "accessLists">,
  visibility: Pick<Visibility, "setAccess">,
  { everyMs = ACCESS_CHECK_MS }: AccessOptions = {},
): AccessWiring {
  let disposed = false;
  let asked = 0;
  let applied = 0;
  let held: Readonly<Record<string, AccessGrant>> = {};
  let serverAtAnswer = 0;
  let answeredAt = 0;
  let lapse: ReturnType<typeof setTimeout> | undefined;
  // the device's wall clock can be set back, so the server's time is carried forward on the monotonic clock
  const serverNow = (): number => serverAtAnswer + performance.now() - answeredAt;
  // a timed place closes at its until by the server's clock, so one the server can't renew while unreachable still lapses
  const showHeld = (): void => {
    clearTimeout(lapse);
    const now = serverNow();
    const open = Object.entries(held).filter(([, { until }]) => until === null || until > now);
    visibility.setAccess(open.map(([name]) => name));
    const untils = open.flatMap(([, { until }]) => (until === null ? [] : [until]));
    if (untils.length > 0) lapse = setTimeout(showHeld, Math.min(Math.min(...untils) - now, LONGEST_TIMER_MS));
  };
  const refresh = async (): Promise<void> => {
    const ask = ++asked;
    // the server's time is at least as late as the moment the ask went out, so a slow answer never lengthens a grant
    const askedAt = performance.now();
    const answer = await server.accessLists();
    // an older ask that lands after a newer one's answer says less about the player than that one
    if (disposed || ask < applied || !answer.ok) return;
    applied = ask;
    held = answer.value.lists;
    serverAtAnswer = answer.value.now;
    answeredAt = askedAt;
    showHeld();
  };
  const joined = (event: CustomEvent<BS.UserData>): void => {
    if (event.detail.isLocal) void refresh();
  };
  scene.On("user-joined", joined);
  const timer = setInterval(() => void refresh(), everyMs);
  void refresh();
  return {
    refresh,
    dispose() {
      disposed = true;
      clearInterval(timer);
      clearTimeout(lapse);
      scene.Off("user-joined", joined);
    },
  };
}
