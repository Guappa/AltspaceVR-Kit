// the app reports everyone already in the room as joining when the page loads, all within this long
const SETTLED_AFTER_MS = 10_000;
// a player whose connection drops and comes straight back raises one notice, not one a reconnect
const REJOIN_QUIET_MS = 30_000;
// a toast is one short line, whatever name a player chose
const LONGEST_NOTICE = 48;

export interface JoinNotices {
  scene: Pick<BS.Scene, "On" | "SendToVisualScripting">;
  // the scene graph's Return ID that shows the toast (an On JS Return Value feeding Add Toast Message)
  message: string;
  words: (name: string) => string;
  chime?: BS.AudioSource | null;
  clock?: () => number;
}

// A native toast and a chime on every page when another player arrives, so nobody misses a friend walking in.
export function watchJoins({ scene, message, words, chime, clock = Date.now }: JoinNotices): void {
  const startedAt = clock();
  const lastNotice = new Map<string, number>();
  scene.On("user-joined", (event) => {
    const user = event.detail;
    const now = clock();
    if (user.isLocal || now - startedAt < SETTLED_AFTER_MS) return;
    const last = lastNotice.get(user.uid);
    lastNotice.set(user.uid, now);
    if (last !== undefined && now - last < REJOIN_QUIET_MS) return;
    const letters = Array.from(words(user.name));
    const shown = letters.length > LONGEST_NOTICE ? [...letters.slice(0, LONGEST_NOTICE - 1), "…"] : letters;
    void scene.SendToVisualScripting(message, shown.join(""));
    chime?.PlayOneShot(0);
  });
}
