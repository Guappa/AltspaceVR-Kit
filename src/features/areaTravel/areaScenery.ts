import { errorCode } from "../../sdk/errors.ts";
import { isUnder } from "../../sdk/objects.ts";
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
  // switches the area's scenery on; resolves once the app has done it, so await it before moving the player there; it stays on until they next change area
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
  const entries = Object.entries<SceneryArea>(areas);
  const roots = entries.flatMap(([, { scenery }]) => (scenery ? [scenery] : []));
  const isSwitched = (object: BS.GameObject): boolean => roots.some((root) => isUnder(scene, object, root));
  return entries.flatMap(([area, { zone, scenery }]) => [
    ...(roots.includes(zone) || isSwitched(zone) ? [TEXT.areaScenery.zoneInside(area)] : []),
    ...(scenery && isSwitched(scenery) ? [TEXT.areaScenery.sceneryInside(area)] : []),
  ]);
}

// Follows the one area this page's player stands in: the zone entered last, as a far-off zone may never report being left.
function watchStanding<Area extends string>(
  areas: Readonly<Record<Area, SceneryArea>>,
  onChange: (standing: Area | null) => void,
): () => void {
  const occupied = new Set<Area>();
  const forgotten = new Set<Area>();
  const zones = new Map<Area, LocalPresence>();
  for (const area of Object.keys(areas) as Area[]) {
    const presence = watchLocalPresence(areas[area].zone, (inside) => {
      occupied.delete(area);
      if (inside) {
        occupied.add(area);
        for (const other of [...occupied]) {
          if (other === area) continue;
          forgotten.add(other);
          zones.get(other)?.forget();
        }
      }
      onChange([...occupied].at(-1) ?? null);
      // zones can overlap, so a player stepping back out of the second may never have left the first
      if (occupied.size > 0) return;
      const doubtful = [...forgotten];
      forgotten.clear();
      for (const other of doubtful) zones.get(other)?.recheck();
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
  const prepared = new Set<Area>();
  let isDisposed = false;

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
    if (lastStood === null || isDisposed) return;
    const wanted = names.filter((area) => area === lastStood || area === respawnArea || prepared.has(area));
    const wantedRoots = new Set(wanted.map((area) => areas[area].scenery));
    for (const area of wanted) turn(area, true);
    for (const area of names) if (!wantedRoots.has(areas[area].scenery)) turn(area, false);
  };

  showAll();
  const stopWatching = watchStanding(areas, (area) => {
    standing = area;
    if (area === null) return;
    if (area !== lastStood) prepared.clear();
    lastStood = area;
    refresh();
  });
  return {
    standing: () => standing,
    async ready(area) {
      prepared.add(area);
      turn(area, true);
      const root = areas[area].scenery;
      if (root) await roots.get(root)?.ready;
    },
    setRespawnArea(area) {
      respawnArea = area;
      refresh();
    },
    dispose() {
      isDisposed = true;
      stopWatching();
      showAll();
    },
  };
}
