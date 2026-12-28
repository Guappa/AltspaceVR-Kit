import { wireObjectHost } from "../../src/net/index.ts";
import { asScene, type FakePage, type Network, pageRunning } from "./fakeRoom.ts";

const PASSED_ON_AFTER_MS = 1000;

// the owner's behaviour as two players saw it in the SDK's local multiplayer
export interface ObjectOwner {
  // the page the app never answers when it asks whether it owns the object
  unanswered: FakePage | null;
  // what the app tells a page still loading, which no document says
  ownsWhileLoading: boolean;
}

export function hostByObject(network: Network): ObjectOwner {
  const control: ObjectOwner = { unanswered: null, ownsWhileLoading: false };
  let owner: FakePage | null = null;
  let goneSince: number | null = null;
  const inRoom = (page: FakePage | null): boolean => page !== null && !page.dead && page.group === "main";
  const passOn = (): void => {
    if (inRoom(owner)) {
      goneSince = null;
      return;
    }
    goneSince ??= Date.now();
    if (Date.now() - goneSince >= PASSED_ON_AFTER_MS) owner = network.livePages().find(inRoom) ?? null;
  };
  class SyncedObject {
    private readonly page = pageRunning();
    DoIOwn(): Promise<boolean> {
      passOn();
      if (control.unanswered === this.page) return new Promise(() => {});
      if (this.page.loading) return Promise.resolve(control.ownsWhileLoading);
      return Promise.resolve(owner === this.page && inRoom(this.page));
    }
    TakeOwnership(): Promise<void> {
      if (inRoom(this.page)) owner = this.page;
      return Promise.resolve();
    }
  }
  class GameObject {
    SetNetworkId(): Promise<void> {
      return Promise.resolve();
    }
    AddComponent(component: SyncedObject): Promise<SyncedObject> {
      owner ??= pageRunning();
      return Promise.resolve(component);
    }
  }
  Object.assign(globalThis, { BS: { GameObject, SyncedObject } });
  network.wireHost = (page) => wireObjectHost(asScene(page.scene), page.store, page.game, page.builds, { objectId: "room-host" });
  return control;
}
