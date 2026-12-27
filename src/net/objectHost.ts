import { errorCode } from "../sdk/errors.ts";
import { readTagged, senderOf } from "../sdk/oneShots.ts";
import type { Store } from "../sdk/store.ts";
import { TEXT } from "../text.ts";
import { untilInRoom } from "./arrival.ts";
import type { RoomBuilds } from "./builds.ts";
import { CLAIM_MS, HOST_SILENT_MS, type HostedRoom, SILENCE_CHECK_MS, STALLED_MS } from "./room.ts";
import { keepBuilds } from "./roomBuildsUpkeep.ts";

// the app has no event for a change of owner, so each page asks
const OWNER_CHECK_MS = 250;
const ANSWER_WITHIN_MS = 2000;

export interface ObjectHostOptions {
  // the hidden object's network id, the same on every page and used by nothing else in the world
  objectId: string;
  tag?: string;
}

async function hiddenObject(objectId: string): Promise<BS.SyncedObject> {
  const object = new BS.GameObject(objectId);
  await object.SetNetworkId(objectId);
  // only the app and the pages' own asking may move it, never a player who walks past
  return object.AddComponent(
    new BS.SyncedObject({ takeOwnershipOnCollision: false, takeOwnershipOnProximity: false, takeOwnershipOnGrab: false }),
  );
}

// No answer counts as not the owner, so a page the app has lost never runs the room.
async function ownsNow(sync: BS.SyncedObject): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const unanswered = new Promise<boolean>((resolve) => {
    timer = setTimeout(() => resolve(false), ANSWER_WITHIN_MS);
  });
  const owns = await Promise.race([sync.DoIOwn().catch(() => false), unanswered]);
  clearTimeout(timer);
  return owns;
}

// The owner of a hidden synced object runs the room: the app keeps one owner and passes the object on when they leave.
export async function wireObjectHost(
  scene: BS.Scene,
  store: Store,
  game: HostedRoom,
  builds: RoomBuilds,
  { objectId, tag = `${objectId}:host` }: ObjectHostOptions,
): Promise<void> {
  await untilInRoom(scene, store);
  let heardAt = Date.now();
  let checkedAt = Date.now();
  let askedAt = Number.NEGATIVE_INFINITY;
  let toldAt = Number.NEGATIVE_INFINITY;
  let hostsAgainAt = Number.NEGATIVE_INFINITY;
  let checking = false;
  const setHost = (host: string | null): void => {
    if (host === game.host) return;
    const wasHost = game.isHost();
    game.host = host;
    heardAt = Date.now();
    if (host !== null) console.log(TEXT.room.hostRuns(host === game.me() ? TEXT.room.thisPlayer : game.nameOf(host), host));
    if (!wasHost) return;
    // another page may run the game now, so what this one last knew gives way to what the room holds before it hosts again
    hostsAgainAt = Date.now() + CLAIM_MS;
    store.catchUp();
  };
  keepBuilds(game, builds);
  // Play mode alone never names an owner, and a page without shared state runs its own game
  if (!store.shared) {
    const runAlone = (): void => setHost(game.me() ?? null);
    runAlone();
    setInterval(runAlone, SILENCE_CHECK_MS);
    return;
  }
  const sync = await hiddenObject(objectId);
  const hostGone = (): boolean => game.host === null || !game.room().has(game.host);
  // the app says only whether this page owns the object, so the owner tells the others who it is
  const tellRoom = (now: number): void => {
    if (now - toldAt < SILENCE_CHECK_MS) return;
    toldAt = now;
    scene.OneShot({ tag }).catch((error: unknown) => console.warn(TEXT.snapshots.beatMissed(errorCode(error))));
  };
  // a stalled page keeps the object, so the next in line asks for it, each a claim window later in case one stalls too
  const askWhenSilent = (now: number): void => {
    const me = game.me();
    if (!me || game.watchOnly || now - askedAt < HOST_SILENT_MS) return;
    const place = builds
      .hostLine()
      .filter((uid) => uid !== game.host)
      .indexOf(me);
    // a new owner is believed at its first beat after the silence, so nobody asks before that beat is due
    if (place < 0 || now - heardAt < HOST_SILENT_MS + SILENCE_CHECK_MS + place * CLAIM_MS) return;
    console.warn(TEXT.room.objectUnowned(game.host === null ? TEXT.room.noHost : game.nameOf(game.host), HOST_SILENT_MS / 1000));
    askedAt = now;
    void sync.TakeOwnership();
  };
  const check = async (): Promise<void> => {
    if (checking) return;
    checking = true;
    const startedAt = Date.now();
    if (startedAt - checkedAt > STALLED_MS) {
      heardAt = startedAt;
      if (game.isHost()) setHost(null);
    }
    const owns = await ownsNow(sync);
    const now = Date.now();
    checking = false;
    checkedAt = now;
    if (owns && !game.watchOnly) {
      if (now < hostsAgainAt) return;
      setHost(game.me() ?? null);
      if (game.isHost()) tellRoom(now);
      return;
    }
    if (game.isHost() || hostGone()) setHost(null);
    askWhenSilent(now);
  };
  scene.On("one-shot", (event) => {
    const sender = readTagged(event.detail.data, tag) ? senderOf(scene, event.detail.fromId) : undefined;
    if (!sender || game.isHost()) return;
    const now = Date.now();
    // anyone can send on the tag, so another name is believed only once the host is gone or silent
    if (sender.uid !== game.host && !hostGone() && now - heardAt < HOST_SILENT_MS) return;
    heardAt = now;
    setHost(sender.uid);
  });
  await check();
  setInterval(() => void check(), OWNER_CHECK_MS);
}
