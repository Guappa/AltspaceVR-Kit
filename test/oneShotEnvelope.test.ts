import assert from "node:assert/strict";
import { it } from "node:test";
import type { HostedRoom } from "../src/net/index.ts";
import { wireRequests } from "../src/net/requests.ts";
import { wireSnapshots } from "../src/net/snapshotLink.ts";

const TAG = "game";

function sceneRecording(): {
  scene: BS.Scene;
  sent: Record<string, unknown>[];
  hear(fromId: string, message: object): void;
} {
  const sent: Record<string, unknown>[] = [];
  const handlers: ((event: { detail: unknown }) => void)[] = [];
  const scene = {
    users: { "session-troll": { uid: "uid-troll", id: "session-troll", name: "Troll" } },
    GetRoomInfo: async () => ({ ok: true, world: { isOwner: false } }),
    On: (_event: string, handler: (event: { detail: unknown }) => void) => handlers.push(handler),
    OneShot: async (message: Record<string, unknown>) => void sent.push(message),
  } as unknown as BS.Scene;
  const hear = (fromId: string, message: object): void => {
    for (const handler of handlers) handler({ detail: { data: JSON.stringify(message), fromId, fromAdmin: false } });
  };
  return { scene, sent, hear };
}

function roomHostedBy(host: string, me: string): HostedRoom {
  return {
    host,
    watchOnly: false,
    me: () => me,
    isHost: () => host === me,
    room: () => new Set([host, me]),
    nameOf: (uid) => uid,
  };
}

it("keeps a request's own tag and press id over fields of the same name in the request", (context) => {
  context.mock.timers.enable({ apis: ["setInterval"] });
  const { scene, sent } = sceneRecording();
  const requests = wireRequests(scene, roomHostedBy("uid-host", "uid-asker"), {
    tag: TAG,
    read: () => null,
    answered: () => false,
  });
  requests.send({ tag: "elsewhere", pressId: "forged", slot: "a1" });
  assert.equal(sent[0]?.tag, TAG);
  assert.notEqual(sent[0]?.pressId, "forged");
  assert.equal(sent[0]?.slot, "a1");
});

it("keeps a snapshot's own tag over a field of the same name in what it packs", () => {
  const { scene, sent } = sceneRecording();
  wireSnapshots(scene, roomHostedBy("uid-host", "uid-host"), { tag: TAG, read: () => null }).send({ tag: "elsewhere", t: 1 });
  assert.equal(sent[0]?.tag, TAG);
});

it("passes on a snapshot whose own field named beat is 1, and still reads the host's beats", () => {
  const { scene, hear } = sceneRecording();
  const link = wireSnapshots(scene, roomHostedBy("uid-troll", "uid-guest"), {
    tag: TAG,
    read: ({ t, beat }) => (typeof t === "number" ? { t, beat } : null),
  });
  const heard: unknown[] = [];
  link.onSnapshot((snapshot) => heard.push(snapshot));
  for (const beat of [0, 1, 2]) hear("session-troll", { tag: TAG, t: beat, beat });
  hear("session-troll", { tag: TAG, beat: 1, phase: "break", elapsed: 3 });
  assert.deepEqual(
    heard,
    [0, 1, 2].map((beat) => ({ t: beat, beat })),
  );
  assert.equal(link.heardPhase()?.id, "break");
});

it("forgets a sender gone quiet, so a flood after a long silence is named again", (context) => {
  context.mock.timers.enable({ apis: ["setInterval", "Date"] });
  const warnings = context.mock.method(console, "warn", () => {});
  const { scene, hear } = sceneRecording();
  const requests = wireRequests(scene, roomHostedBy("uid-host", "uid-host"), {
    tag: TAG,
    read: (message) => (typeof message.slot === "string" ? { slot: message.slot } : null),
    answered: () => false,
  });
  requests.serve(() => {});
  const flood = (): void => {
    for (let press = 0; press < 12; press++) hear("session-troll", { tag: TAG, slot: `slot-${press}` });
  };
  flood();
  assert.equal(warnings.mock.callCount(), 1);
  context.mock.timers.tick(60_000);
  flood();
  assert.equal(warnings.mock.callCount(), 2);
});
