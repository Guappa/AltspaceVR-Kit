import type { Vec3 } from "../math/geometry.ts";
import { TEXT } from "../text.ts";
import { CAPABILITIES } from "./capabilities.ts";

export interface SpawnPoint {
  set(point: Vec3, yaw: number): Promise<void>;
}

// World settings live on altvr.app, where injected code can't reach them; the spawn point is the one the page still moves.
export function spawnPoint(scene: BS.Scene): SpawnPoint {
  return {
    async set(point, yaw) {
      if (typeof scene.SetSpawnPoint !== "function")
        throw new Error(TEXT.capabilities.missing("spawnPoint", CAPABILITIES.spawnPoint, TEXT.capabilities.without.spawnPoint));
      await scene.SetSpawnPoint(point.x, point.y, point.z, yaw);
    },
  };
}
