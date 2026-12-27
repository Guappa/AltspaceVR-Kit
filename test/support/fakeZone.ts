type ZoneHandler = (event: { detail: { user: BS.UserData } }) => void;
const LOCAL: BS.UserData = { uid: "local", id: "local", name: "Local", isLocal: true };

// a trigger zone as the app runs one: switching it back on reports a player already inside
export function fakeZone(name: string) {
  const handlers: Record<string, ZoneHandler[]> = {};
  let inside = false;
  const fire = (event: string): void => {
    for (const handler of handlers[event] ?? []) handler({ detail: { user: LOCAL } });
  };
  const zone = {
    name,
    On(event: string, handler: ZoneHandler): void {
      handlers[event] = [...(handlers[event] ?? []), handler];
    },
    Off(event: string, handler: ZoneHandler): void {
      handlers[event] = (handlers[event] ?? []).filter((kept) => kept !== handler);
    },
    SetActive(on: boolean): Promise<void> {
      if (on && inside) fire("trigger-enter");
      return Promise.resolve();
    },
  };
  return {
    zone: zone as unknown as BS.GameObject,
    get inside(): boolean {
      return inside;
    },
    enter(): void {
      inside = true;
      fire("trigger-enter");
    },
    leave(): void {
      inside = false;
      fire("trigger-exit");
    },
  };
}
