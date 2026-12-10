import assert from "node:assert/strict";
import { it } from "node:test";
import { localPlayer } from "../src/sdk/index.ts";

type Room = Pick<BS.Scene, "localUser" | "users">;

const user = (fields: Partial<BS.UserData>): BS.UserData => ({ uid: "", id: "", name: "", isLocal: false, ...fields });
const room = (own: BS.UserData | undefined, ...users: BS.UserData[]): Room => ({
  localUser: own,
  users: Object.fromEntries(users.map((entry, index) => [entry.uid || `entry-${index}`, entry])),
});

const SESSION = "rsess_0d5e2c1a-7f3b-4c8e-9a61-2b4d6e8f0a13";

it("takes the app's local user as it is once it carries a uid and a session", () => {
  const own = user({ uid: "player-a", id: "session-a", isLocal: true });
  assert.equal(localPlayer(room(own, own, user({ uid: "player-b", id: "session-b" }))), own);
});

it("finds a local user that carries only its session id in the room under that id", () => {
  const entry = user({ uid: "4f1d2b7c9e0a35d86b4c1f2e7a903d5b", id: SESSION });
  const found = localPlayer(room(user({ id: SESSION }), user({ uid: "player-b", id: "session-b" }), entry));
  assert.equal(found?.uid, "4f1d2b7c9e0a35d86b4c1f2e7a903d5b");
});

it("finds the room's entry while the local user keeps the not-joined id", () => {
  const entry = user({ uid: "player-a", id: "session-a", isLocal: true });
  assert.equal(
    localPlayer(room(user({ uid: "player-a", id: "local", isLocal: true }), user({ uid: "player-b", id: "b" }), entry)),
    entry,
  );
});

it("keeps a local user's uid before the room lists it, and has nobody before the app names the player", () => {
  const waiting = user({ uid: "player-a", id: "local", isLocal: true });
  assert.equal(localPlayer(room(waiting)), waiting);
  assert.equal(localPlayer(room(user({ id: SESSION }), user({ uid: "player-b", id: "session-b" }))), undefined);
  assert.equal(localPlayer(room(undefined)), undefined);
});
