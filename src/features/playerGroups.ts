import type { Vec3 } from "../math/geometry.ts";
import { toVector3 } from "../sdk/bsValues.ts";
import { errorCode } from "../sdk/errors.ts";
import { spawnPoint } from "../sdk/spawnPoint.ts";
import { TEXT } from "../text.ts";
import type { TravelVeil, VeilLook } from "./travelVeil.ts";

export interface GroupSpot {
  point: Vec3;
  yaw: number;
}

export interface PlayerGroup {
  // one for each player the room holds, or fewer where every put() names a spot of its own
  spots: readonly GroupSpot[];
  // the app's scene settings while in this group; name the same ones in every group, as one left out keeps its last value
  settings?: Readonly<Record<string, number | boolean>>;
  // the veil's colours on the way in; the move plays behind `veil` only when both are given
  veil?: VeilLook;
}

export interface PlayerGroupOptions<Group extends string> {
  groups: Readonly<Record<Group, PlayerGroup>>;
  // the group whose place the world's own spawn is in, so a player who has just arrived there isn't moved again
  arrivesIn?: NoInfer<Group>;
  veil?: TravelVeil;
  // the farthest a voice carries in this world plus how far players walk from their spots; groups closer than this are named
  earshotMetres?: number;
}

export interface PlayerGroups<Group extends string> {
  // the last call wins; a small group's players pass a `spot` each, as it is otherwise their place among everyone in the room
  put(group: Group, spot?: number): Promise<void>;
  current(): Group | null;
}

type GroupScene = Pick<BS.Scene, "users" | "localUser" | "TeleportTo" | "SetSomeSettings" | "SetSpawnPoint">;

const metresBetween = (first: Vec3, second: Vec3): number =>
  Math.hypot(first.x - second.x, first.y - second.y, first.z - second.z);

// The groups whose nearest spots are closer than `metres`, so their players could hear each other.
export function groupsInEarshot(groups: Readonly<Record<string, PlayerGroup>>, metres: number): [string, string, number][] {
  const names = Object.keys(groups);
  return names
    .flatMap((first, index) => names.slice(index + 1).map((second) => [first, second] as const))
    .map(([first, second]): [string, string, number] => {
      const gaps = groups[first]!.spots.flatMap(({ point }) =>
        groups[second]!.spots.map((spot) => metresBetween(point, spot.point)),
      );
      return [first, second, Math.min(...gaps)];
    })
    .filter(([, , gap]) => gap < metres);
}

const turnOf = ({ users, localUser }: Pick<GroupScene, "users" | "localUser">): number => {
  const everyone = Object.values(users).flatMap((user) => (user ? [user.uid] : []));
  return Math.max(0, everyone.sort().indexOf(localUser?.uid ?? ""));
};

// Keeps this page's player where their group belongs: their place, their respawn point and the settings that hold there.
export function wirePlayerGroups<Group extends string>(
  scene: GroupScene,
  { groups, arrivesIn, veil, earshotMetres }: PlayerGroupOptions<Group>,
): PlayerGroups<Group> {
  const empty = Object.keys(groups).filter((name) => groups[name as Group].spots.length === 0);
  if (empty.length > 0) throw new Error(TEXT.playerGroups.noSpots(empty));
  if (earshotMetres !== undefined)
    for (const [first, second, gap] of groupsInEarshot(groups, earshotMetres))
      console.warn(TEXT.playerGroups.inEarshot(first, second, gap, earshotMetres));
  let current: Group | null = null;
  let puts = 0;
  let work = Promise.resolve();

  const step = async (name: Group, what: string, run: () => Promise<void>): Promise<void> => {
    try {
      await run();
    } catch (error) {
      console.warn(TEXT.playerGroups.stepFailed(name, what, errorCode(error)));
    }
  };
  return {
    put(name, spot = turnOf(scene)) {
      if (name === current) return work;
      const isAlreadyThere = current === null && name === arrivesIn;
      current = name;
      puts += 1;
      const mine = puts;
      const { spots, settings, veil: look } = groups[name];
      const { point, yaw } = spots[spot % spots.length]!;
      let hasMoved = false;
      const move = async (): Promise<void> => {
        if (mine !== puts || hasMoved) return;
        hasMoved = true;
        await Promise.all([
          settings ? step(name, TEXT.playerGroups.settings, () => scene.SetSomeSettings(settings)) : undefined,
          step(name, TEXT.playerGroups.respawn, () => spawnPoint(scene as BS.Scene).set(point, yaw)),
        ]);
        if (!isAlreadyThere) await step(name, TEXT.playerGroups.place, () => scene.TeleportTo(toVector3(point), yaw, true));
      };
      work = work.then(async () => {
        if (mine !== puts) return;
        if (veil && look && !isAlreadyThere) await step(name, TEXT.playerGroups.veil, () => veil.carry(look, move));
        // a veil that failed before the jump still leaves the player to move
        await move();
      });
      return work;
    },
    current: () => current,
  };
}
