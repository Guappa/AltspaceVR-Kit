import type { Vec3 } from "../../math/geometry.ts";
import { toVector3 } from "../../sdk/bsValues.ts";
import { isUnder } from "../../sdk/objects.ts";
import { TEXT } from "../../text.ts";

export type LandingScene = Pick<BS.Scene, "objects" | "Raycast">;

export interface AreaLanding {
  // the area's own solid floor, with a BS Object Id on it and on every object above it
  floor: string;
  // the world points where a player must find it underfoot: the middle of the arrival and its edges
  landing: readonly Vec3[];
}

const PROBE_HEIGHT = 1;
const FLOOR_TOLERANCE = 0.3;
const LEAST_UPRIGHT = 0.7;

// Layers a player stands on and never picks things up from, so neither a body nor a loose prop on the landing hides the floor.
const floorLayers = (): readonly number[] => [
  BS.L.Default,
  BS.L.TransparentFX,
  BS.L.IgnoreRaycast,
  BS.L.Water,
  BS.L.UserLayer1,
  BS.L.UserLayer2,
  BS.L.UserLayer3,
  BS.L.UserLayer4,
  BS.L.UserLayer5,
  BS.L.UserLayer6,
  BS.L.UserLayer7,
];
const floorMask = (): number => floorLayers().reduce((mask, layer) => mask | (1 << layer), 0);

// The one object of this name below `holder`; two of them mean two copies, which prove nothing.
export function onlyObjectBelow(scene: Pick<BS.Scene, "objects">, holder: BS.GameObject, name: string): BS.GameObject | null {
  const found = Object.values(scene.objects ?? {}).filter(
    (object): object is BS.GameObject => object?.name === name && isUnder(scene, object, holder),
  );
  return found.length === 1 ? found[0]! : null;
}

async function standsOn(scene: LandingScene, floor: BS.GameObject, point: Vec3): Promise<boolean> {
  const above = toVector3({ ...point, y: point.y + PROBE_HEIGHT });
  const hit = await scene.Raycast(above, toVector3({ x: 0, y: -1, z: 0 }), PROBE_HEIGHT * 2, floorMask());
  if (!hit) return false;
  const [, id, , height, , , upright] = hit.split("¶");
  return (
    id === String(floor.unityId) && Math.abs(Number(height) - point.y) <= FLOOR_TOLERANCE && Number(upright) >= LEAST_UPRIGHT
  );
}

// null once every landing point has this copy's own floor under it, otherwise what is wrong
export async function landingProblem(scene: LandingScene, area: AreaLanding, holder: BS.GameObject): Promise<string | null> {
  const floor = onlyObjectBelow(scene, holder, area.floor);
  if (!floor) return TEXT.onDemandAreas.missingFloor(area.floor);
  const stands = await Promise.all(area.landing.map((point) => standsOn(scene, floor, point)));
  const missed = stands.filter((stood) => !stood).length;
  return missed === 0 ? null : TEXT.onDemandAreas.noFooting(missed, stands.length);
}
