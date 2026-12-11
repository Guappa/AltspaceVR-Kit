import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isLocalContact, watchLocalPresence } from "../src/sdk/index.ts";

type Part = "body" | "head" | "leftFoot" | "rightFoot";

// a trigger zone as the app runs one: each part enters and leaves on its own, and switching it on reports the parts inside
function fakeZone() {
  const handlers: Record<string, ((event: CustomEvent<{ user?: BS.UserData }>) => void)[]> = {};
  const inside = new Map<Part, BS.UserData>();
  let active = true;
  const fire = (event: string, user: BS.UserData): void => {
    for (const handler of handlers[event] ?? []) handler({ detail: { user } } as CustomEvent<{ user?: BS.UserData }>);
  };
  const zone = {
    On(event: string, handler: (event: CustomEvent<{ user?: BS.UserData }>) => void): void {
      handlers[event] = [...(handlers[event] ?? []), handler];
    },
    SetActive(on: boolean): Promise<void> {
      if (on && !active) for (const user of inside.values()) fire("trigger-enter", user);
      active = on;
      return Promise.resolve();
    },
  };
  return {
    zone: zone as unknown as BS.GameObject,
    enter(part: Part, user: BS.UserData): void {
      inside.set(part, user);
      if (active) fire("trigger-enter", user);
    },
    leave(part: Part): void {
      const user = inside.get(part);
      inside.delete(part);
      if (user && active) fire("trigger-exit", user);
    },
  };
}

const LOCAL: BS.UserData = { uid: "uid-me", id: "session-me", name: "Me", isLocal: true };
const REMOTE: BS.UserData = { uid: "uid-you", id: "session-you", name: "You", isLocal: false };

function watched() {
  const zone = fakeZone();
  const changes: boolean[] = [];
  return { ...zone, changes, watch: () => watchLocalPresence(zone.zone, (inside) => changes.push(inside)) };
}

describe("zone contact counting", () => {
  it("counts the local player inside while any part of them is, and out once the last part leaves", () => {
    const zone = watched();
    zone.watch();
    zone.enter("leftFoot", LOCAL);
    zone.enter("body", LOCAL);
    zone.enter("head", LOCAL);
    zone.leave("leftFoot");
    zone.leave("body");
    assert.deepEqual(zone.changes, [true]);
    zone.leave("head");
    assert.deepEqual(zone.changes, [true, false]);
  });

  it("reports a player already standing in the zone when it starts watching", () => {
    const zone = watched();
    zone.enter("body", LOCAL);
    zone.enter("rightFoot", LOCAL);
    zone.watch();
    assert.deepEqual(zone.changes, [true]);
  });

  it("pays no heed to anyone but the local player", () => {
    const zone = watched();
    zone.watch();
    zone.enter("body", REMOTE);
    zone.leave("body");
    assert.deepEqual(zone.changes, []);
  });

  it("never counts below nothing, so a leave it never saw enter can't hide the next entry", () => {
    const zone = watched();
    zone.enter("body", LOCAL);
    zone.leave("body");
    zone.watch();
    zone.enter("head", LOCAL);
    assert.deepEqual(zone.changes, [true]);
  });
});

describe("forgetting a zone's count", () => {
  it("drops contacts whose leaves never came, reports the player out, and counts the next entry afresh", () => {
    const zone = watched();
    const presence = zone.watch();
    zone.enter("body", LOCAL);
    zone.enter("body", LOCAL);
    presence.forget();
    assert.deepEqual(zone.changes, [true, false]);
    presence.forget();
    assert.deepEqual(zone.changes, [true, false]);
    zone.enter("head", LOCAL);
    zone.leave("head");
    assert.deepEqual(zone.changes, [true, false, true, false]);
  });
});

describe("a zone the app won't switch", () => {
  it("warns instead of leaving the refusal unhandled", async (context) => {
    const warnings = context.mock.method(console, "warn", () => {});
    const unhandled: unknown[] = [];
    const note = (reason: unknown): void => void unhandled.push(reason);
    process.on("unhandledRejection", note);
    context.after(() => process.off("unhandledRejection", note));
    const zone = {
      name: "Pool",
      On() {},
      SetActive: () => Promise.reject({ code: "not_found" }),
    } as unknown as BS.GameObject;
    watchLocalPresence(zone, () => {});
    await new Promise((resolve) => setImmediate(resolve));
    assert.deepEqual(unhandled, []);
    assert.equal(warnings.mock.callCount(), 2);
    assert.match(String(warnings.mock.calls[0]?.arguments[0]), /Zone Pool: .*\(not_found\)/);
  });
});

describe("isLocalContact", () => {
  it("counts the local body by its tag when the app sends no user", () => {
    assert.equal(isLocalContact({ tag: "BSLocalCharacter" }), true);
    assert.equal(isLocalContact({ tag: "BSLocalCharacterHead" }), true);
    assert.equal(isLocalContact({ tag: "BSLocalCharacterFeet" }), true);
  });

  it("leaves out the hands, even with the local user", () => {
    assert.equal(isLocalContact({ tag: "BSLocalCharacterLeftHand" }), false);
    assert.equal(isLocalContact({ user: LOCAL, tag: "BSLocalCharacterRightHand" }), false);
  });

  it("leaves out another player's untagged contact", () => {
    assert.equal(isLocalContact({ user: REMOTE }), false);
    assert.equal(isLocalContact({ user: REMOTE, tag: "Untagged" }), false);
  });

  it("counts the local user without a tag", () => {
    assert.equal(isLocalContact({ user: LOCAL }), true);
  });
});

it("sees the local player enter when the app sends the body's tag with no user", () => {
  const handlers: Record<string, ((event: CustomEvent<{ tag?: string }>) => void)[]> = {};
  const zone = {
    On(event: string, handler: (event: CustomEvent<{ tag?: string }>) => void): void {
      handlers[event] = [...(handlers[event] ?? []), handler];
    },
    SetActive(): Promise<void> {
      return Promise.resolve();
    },
  } as unknown as BS.GameObject;
  const seen: boolean[] = [];
  watchLocalPresence(zone, (inside) => seen.push(inside));
  const fire = (event: string, tag: string): void => {
    for (const handler of handlers[event] ?? []) handler({ detail: { tag } } as CustomEvent<{ tag?: string }>);
  };
  fire("trigger-enter", "BSLocalCharacter");
  fire("trigger-enter", "BSLocalCharacterLeftHand");
  fire("trigger-exit", "BSLocalCharacter");
  assert.deepEqual(seen, [true, false]);
});
