import { errorCode } from "../../sdk/errors.ts";
import { objectPath } from "../../sdk/objects.ts";
import { type LocalPresence, watchLocalPresence } from "../../sdk/presence.ts";
import { TEXT } from "../../text.ts";

export interface SceneryArea {
  // the trigger zone covering the area, where this page's player counts as standing in it
  zone: BS.GameObject;
  // the object holding all that may be switched off while this page's player is elsewhere; the zone and the arrival's floor stay outside it
  scenery?: BS.GameObject;
}

export interface AreaScenery<Area extends string> {
  // where this page's own player stands, null between areas
  standing(): Area | null;
  // switches the area's scenery on; resolves once the app has done it, so await it before moving the player there
  ready(area: Area): Promise<void>;
  // the one area kept on wherever the player stands, as a respawn lands there without warning
  setRespawnArea(area: Area): void;
  // leaves all scenery on
  dispose(): void;
}

type SceneryScene = Pick<BS.Scene, "objects">;

interface SceneryRoot {
  isOn: boolean;
  ready: Promise<void>;
}

function sceneryProblems<Area extends string>(scene: SceneryScene, areas: Readonly<Record<Area, SceneryArea>>): string[] {
  const roots = Object.values<SceneryArea>(areas).flatMap(({ scenery }) =>
    scenery ? [objectPath(scene as BS.Scene, scenery)] : [],
  );
  return Object.entries<SceneryArea>(areas)
    .filter(([, { zone }]) => {
      const path = objectPath(scene as BS.Scene, zone);
      return roots.some((root) => path === root || path.startsWith(`${root}/`));
    })
    .map(([area]) => TEXT.areaScenery.zoneInside(area));
}

// Follows the one area this page's player stands in: the zone entered last, as a far-off zone may never report being left.
function watchStanding<Area extends string>(
  areas: Readonly<Record<Area, SceneryArea>>,
  onChange: (standing: Area | null) => void,
): () => void {
  const occupied = new Set<Area>();
  const zones = new Map<Area, LocalPresence>();
  for (const area of Object.keys(areas) as Area[]) {
    const presence = watchLocalPresence(areas[area].zone, (inside) => {
      occupied.delete(area);
      if (inside) {
        occupied.add(area);
        for (const [other, presence] of zones) if (other !== area) presence.forget();
      }
      onChange([...occupied].at(-1) ?? null);
    });
    zones.set(area, presence);
  }
  return () => {
    for (const presence of zones.values()) presence.stop();
  };
}

// Switches each area's scenery on this page alone: on where its player stands or would respawn, off once they are known to be elsewhere.
export function wireAreaScenery<Area extends string>(
  scene: SceneryScene,
  areas: Readonly<Record<Area, SceneryArea>>,
): AreaScenery<Area> {
  const problems = sceneryProblems(scene, areas);
  if (problems.length > 0) throw new Error(TEXT.areaScenery.badAreas(problems));
  const names = Object.keys(areas) as Area[];
  const roots = new Map<BS.GameObject, SceneryRoot>();
  let standing: Area | null = null;
  let lastStood: Area | null = null;
  let respawnArea: Area | null = null;

  const turn = (area: Area, on: boolean): void => {
    const root = areas[area].scenery;
    if (!root || roots.get(root)?.isOn === on) return;
    const state: SceneryRoot = { isOn: on, ready: root.SetActive(on) };
    roots.set(root, state);
    state.ready.catch((error: unknown) => {
      // forgotten, so the next change tries again
      if (roots.get(root) === state) roots.delete(root);
      console.warn(TEXT.areaScenery.switchFailed(area, on, errorCode(error)));
    });
  };
  const showAll = (): void => {
    for (const area of names) turn(area, true);
  };
  const refresh = (): void => {
    // until a zone reports the player, any area could be the one underfoot
    if (lastStood === null) return;
    const wanted = names.filter((area) => area === lastStood || area === respawnArea);
    const wantedRoots = new Set(wanted.map((area) => areas[area].scenery));
    for (const area of wanted) turn(area, true);
    for (const area of names) if (!wantedRoots.has(areas[area].scenery)) turn(area, false);
  };

  showAll();
  const stopWatching = watchStanding(areas, (area) => {
    standing = area;
    // a jump reports leaving before arriving, and the far area made ready for it must stay on in between
    if (area === null) return;
    lastStood = area;
    refresh();
  });
  return {
    standing: () => standing,
    async ready(area) {
      turn(area, true);
      const root = areas[area].scenery;
      if (root) await roots.get(root)?.ready;
    },
    setRespawnArea(area) {
      respawnArea = area;
      refresh();
    },
    dispose() {
      stopWatching();
      showAll();
    },
  };
}
