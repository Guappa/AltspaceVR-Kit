import assert from "node:assert/strict";
import { it } from "node:test";
import { sessionPresent, waitForLocalSession } from "../src/sdk/localPlayer.ts";

function sessionScene(): { scene: BS.Scene; events: EventTarget } {
  const events = new EventTarget();
  const scene = {
    users: {},
    localUser: { uid: "visitor", id: "local", isLocal: true },
    On: events.addEventListener.bind(events),
    Off: events.removeEventListener.bind(events),
  } as unknown as BS.Scene;
  return { scene, events };
}

it("waits through the placeholder and recognizes a real session after a missed join event", async () => {
  const { scene } = sessionScene();
  const waiting = waitForLocalSession(scene, { purpose: "Controls", recheckMs: 1 });
  scene.users.visitor = { uid: "visitor", id: "visit-two", name: "Visitor", isLocal: true };
  assert.equal((await waiting).id, "visit-two");
  assert.equal(sessionPresent(scene, { uid: "visitor", session: "visit-one" }), false);
  assert.equal(sessionPresent(scene, { uid: "visitor", session: "visit-two" }), true);
  assert.equal(sessionPresent(scene, { uid: "visitor", session: "local" }), false);
});

it("cancels before or during a wait, and times out with a useful message", async () => {
  const { scene, events } = sessionScene();
  const controller = new AbortController();
  const waiting = waitForLocalSession(scene, { purpose: "Controls", signal: controller.signal });
  controller.abort();
  await assert.rejects(waiting, /Rejoin/);
  await assert.rejects(waitForLocalSession(scene, { purpose: "Controls", signal: controller.signal }), /stopped/);
  await assert.rejects(waitForLocalSession(scene, { purpose: "Controls", timeoutMs: 1 }), /connection/);
  const leaving = waitForLocalSession(scene, { purpose: "Controls" });
  events.dispatchEvent(new Event("user-leaving"));
  await assert.rejects(leaving, /stopped/);
});
