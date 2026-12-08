import assert from "node:assert/strict";
import { it } from "node:test";
import { spawnPoint } from "../src/sdk/spawnPoint.ts";
import { vec } from "../src/math/geometry.ts";

it("moves the spawn with a position's three numbers and a turn, as the SDK documents", async () => {
  const sent: number[][] = [];
  const scene = {
    SetSpawnPoint: async (east: number, up: number, north: number, yaw: number) => void sent.push([east, up, north, yaw]),
  } as unknown as BS.Scene;
  await spawnPoint(scene).set(vec(4, 5, 6), 180);
  assert.deepEqual(sent, [[4, 5, 6, 180]]);
});

it("fails clearly without the capability", async () => {
  await assert.rejects(spawnPoint({} as BS.Scene).set(vec(0, 0, 0), 0), /Scene#SetSpawnPoint/);
});
