import { errorCode } from "../sdk/errors.ts";
import { readTagged, senderOf } from "../sdk/oneShots.ts";
import type { Store } from "../sdk/store.ts";
import { TEXT } from "../text.ts";
import { CLAIM_MS, HOST_SILENT_MS, type HostedRoom, SILENCE_CHECK_MS, STALLED_MS } from "./room.ts";

// the app has no event for a change of owner, so each page asks
const OWNER_CHECK_MS = 250;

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

// The owner of a hidden synced object runs the room: the app keeps one owner and passes the object on when they leave.
export async function wireObjectHost(
  scene: BS.Scene,
  store: Store,
  game: HostedRoom,
  { objectId, tag = `${objectId}:host` }: ObjectHostOptions,
): Promise<void> {
  let heardAt = Date.now();
  let checkedAt = Date.now();
  let toldAt = Number.NEGATIVE_INFINITY;
  let checking = false;
  const setHost = (host: string | null): void => {
    if (host === game.host) return;
    const wasHost = game.isHost();
    game.host = host;
    heardAt = Date.now();
    if (host !== null) console.log(TEXT.room.hostRuns(host === game.me() ? TEXT.room.thisPlayer : game.nameOf(host), host));
    // another page runs the game now, so what this one last knew gives way to what the room holds
    if (wasHost) store.catchUp();
  };
  // Play mode alone never names an owner, and a page without shared state runs its own game
  if (!store.shared) {
    const runAlone = (): void => setHost(game.me() ?? null);
    runAlone();
    setInterval(runAlone, SILENCE_CHECK_MS);
    return;
  }
  const sync = await hiddenObject(objectId);
  // the app says only whether this page owns the object, so the owner tells the others who it is
  const tellRoom = (now: number): void => {
    if (now - toldAt < SILENCE_CHECK_MS) return;
    toldAt = now;
    scene.OneShot({ tag }).catch((error: unknown) => console.warn(TEXT.snapshots.beatMissed(errorCode(error))));
  };
  // a page left on the object by a stall keeps owning it, so the next in line asks for it, each a claim window later
  const askWhenSilent = (now: number): void => {
    const me = game.me();
    if (!me || game.watchOnly) return;
    const place = [...game.room()]
      .filter((uid) => uid !== game.host)
      .sort()
      .indexOf(me);
    if (place < 0 || now - heardAt < HOST_SILENT_MS + place * CLAIM_MS) return;
    console.warn(TEXT.room.objectUnowned(game.host === null ? TEXT.room.noHost : game.nameOf(game.host), HOST_SILENT_MS / 1000));
    heardAt = now;
    void sync.TakeOwnership();
  };
  const check = async (): Promise<void> => {
    if (checking) return;
    checking = true;
    const startedAt = Date.now();
    if (startedAt - checkedAt > STALLED_MS) {
      heardAt = startedAt;
      // whoever took over meanwhile is asked about before this page runs anything again
      if (game.isHost()) setHost(null);
    }
    // no answer counts as not the owner, so a page the app has lost never runs the room
    const owns = await sync.DoIOwn().catch(() => false);
    const now = Date.now();
    checking = false;
    checkedAt = now;
    if (owns && !game.watchOnly) {
      setHost(game.me() ?? null);
      if (game.isHost()) tellRoom(now);
      return;
    }
    if (game.isHost() || (game.host !== null && !game.room().has(game.host))) setHost(null);
    askWhenSilent(now);
  };
  scene.On("one-shot", (event) => {
    const sender = readTagged(event.detail.data, tag) ? senderOf(scene, event.detail.fromId) : undefined;
    if (!sender) return;
    if (game.isHost()) {
      void check();
      return;
    }
    heardAt = Date.now();
    setHost(sender.uid);
  });
  await check();
  setInterval(() => void check(), OWNER_CHECK_MS);
}
