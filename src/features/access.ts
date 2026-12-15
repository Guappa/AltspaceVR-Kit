import type { ScoreServer } from "./scoreServer.ts";
import type { Visibility } from "./visibility.ts";

// a lapsed membership or one just bought shows within this long without the player rejoining
export const ACCESS_CHECK_MS = 5 * 60_000;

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
  const refresh = async (): Promise<void> => {
    const ask = ++asked;
    const answer = await server.accessLists();
    // an older ask that lands after a newer one says less about the player than the newer one
    if (disposed || ask !== asked || !answer.ok) return;
    visibility.setAccess(Object.keys(answer.value));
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
      scene.Off("user-joined", joined);
    },
  };
}
