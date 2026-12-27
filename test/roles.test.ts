import assert from "node:assert/strict";
import { it } from "node:test";
import { ownsWorld } from "../src/sdk/roles.ts";

function sceneAnswering(answers: Array<"owner" | "visitor" | Error>): { scene: BS.Scene; asked: () => number } {
  let asked = 0;
  const scene = {
    async GetRoleToken() {
      const answer = answers[Math.min(asked, answers.length - 1)];
      asked++;
      if (answer instanceof Error) throw answer;
      return { role: answer };
    },
  } as unknown as BS.Scene;
  return { scene, asked: () => asked };
}

const noWait = async (): Promise<void> => {};
const loading = new Error("the space is loading; ask again once it has loaded");

it("asks again while the space is still loading, then takes the owner's role", async () => {
  const { scene, asked } = sceneAnswering([loading, loading, "owner"]);
  assert.equal(await ownsWorld(scene, noWait), true);
  assert.equal(asked(), 3);
});

it("takes a visitor's role at the first answer", async () => {
  const { scene, asked } = sceneAnswering(["visitor"]);
  assert.equal(await ownsWorld(scene, noWait), false);
  assert.equal(asked(), 1);
});

it("stops asking after a minute of refusals and counts the player as not the owner", async () => {
  const { scene, asked } = sceneAnswering([new Error("guests can't get one")]);
  const waited: number[] = [];
  assert.equal(await ownsWorld(scene, async (ms) => void waited.push(ms)), false);
  assert.equal(asked(), 30);
  assert.equal(
    waited.reduce((sum, ms) => sum + ms, 0),
    58_000,
  );
});

it("takes the room's own answer at once where the app gives one, without asking for a token", async () => {
  const { scene, asked } = sceneAnswering([loading]);
  const owner = Object.assign(Object.create(scene), { GetRoomInfo: async () => ({ ok: true, world: { isOwner: true } }) });
  const outside = Object.assign(Object.create(scene), { GetRoomInfo: async () => ({ ok: true, world: null }) });
  assert.equal(await ownsWorld(owner, noWait), true);
  assert.equal(await ownsWorld(outside, noWait), false);
  assert.equal(asked(), 0);
});

it("asks for the role token when the room's own answer failed", async () => {
  const { scene, asked } = sceneAnswering(["owner"]);
  const timedOut = Object.assign(Object.create(scene), { GetRoomInfo: async () => ({ ok: false, error: "timeout" }) });
  assert.equal(await ownsWorld(timedOut, noWait), true);
  assert.equal(asked(), 1);
});

it("waits for the room to be joined before it takes the room's answer, though the token stays refused", async () => {
  for (const isOwner of [true, false]) {
    const { scene } = sceneAnswering([loading]);
    let waited = 0;
    const joining = Object.assign(Object.create(scene), {
      GetRoomInfo: async () =>
        waited < 3 ? { ok: true, roomKind: "", world: null } : { ok: true, roomKind: "public", world: { isOwner } },
    });
    assert.equal(await ownsWorld(joining, async () => void waited++), isOwner);
    assert.equal(waited, 3);
  }
});

it("takes the world owner picked for local multiplayer in SDK Play mode, and nowhere else", async () => {
  const inPlayMode = new Error("role tokens are not available in this build");
  for (const [refusal, owns] of [
    [inPlayMode, true],
    [loading, false],
  ] as const) {
    const { scene } = sceneAnswering([refusal]);
    const marked = Object.assign(Object.create(scene), { localUser: { isSpaceAdmin: true } });
    assert.equal(await ownsWorld(marked, noWait), owns);
  }
});
