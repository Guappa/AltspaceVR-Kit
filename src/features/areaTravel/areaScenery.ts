import { errorCode } from "../../sdk/errors.ts";
import { isUnder } from "../../sdk/objects.ts";
import { type LocalPresence, watchLocalPresence } from "../../sdk/presence.ts";
import { TEXT } from "../../text.ts";

export interface SceneryArea {
  // the trigger zone covering the area, where this page's player counts as standing in it
  zone: BS.GameObject;
  // the object holding all that may be switched off while this page's player is elsewhere; the zone and the arrival's floor stay outside it
  scenery?: BS.GameObject;
  // what is brought in and taken out instead of switched, as `onDemandAreas(...).part(area)`; the zone stays in the scene
  onDemand?: AreaPart;
}

export interface AreaPart {
  // resolves once the part is there to stand on, or gone; rejects with the reason when it isn't
  switchTo(on: boolean): Promise<void>;
}

export interface AreaScenery<Area extends string> {
  // where this page's own player stands, null between areas
  standing(): Area | null;
  // switches the area's scenery on; resolves once the app has done it, so await it before moving the player there; it stays on until they next change area, which also cancels a load
  ready(area: Area): Promise<void>;
  // as `ready`, but kept through changes of area until setRespawnArea, for the area the spawn point is about to move to
  readyRespawn(area: Area): Promise<void>;
  // the one area kept on wherever the player stands, as a respawn lands there without warning
  setRespawnArea(area: Area): void;
  // leaves all scenery on, and what was loaded on demand as it is
  dispose(): void;
}

type SceneryScene = Pick<BS.Scene, "objects">;

interface PartState {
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

// Two areas may share one root, which then is one part.
function sceneryParts<Area extends string>(areas: Readonly<Record<Area, SceneryArea>>): Map<Area, AreaPart> {
  const byRoot = new Map<BS.GameObject, AreaPart>();
  const parts = new Map<Area, AreaPart>();
  for (const area of Object.keys(areas) as Area[]) {
    const root = areas[area].scenery;
    if (!root) continue;
    const part = byRoot.get(root) ?? { switchTo: (on) => root.SetActive(on) };
    byRoot.set(root, part);
    parts.set(area, part);
  }
  return parts;
}

// Switches each area's scenery on this page alone: on where its player stands or would respawn, off once they are known to be elsewhere.
export function wireAreaScenery<Area extends string>(
  scene: SceneryScene,
  areas: Readonly<Record<Area, SceneryArea>>,
): AreaScenery<Area> {
  const problems = sceneryProblems(scene, areas);
  if (problems.length > 0) throw new Error(TEXT.areaScenery.badAreas(problems));
  const names = Object.keys(areas) as Area[];
  const scenery = sceneryParts(areas);
  const partsOf = (area: Area): AreaPart[] => [scenery.get(area), areas[area].onDemand].filter((part) => part !== undefined);
  const states = new Map<AreaPart, PartState>();
  let standing: Area | null = null;
  let lastStood: Area | null = null;
  let respawnArea: Area | null = null;
  let nextRespawn: { area: Area } | null = null;
  const prepared = new Set<Area>();
  let isDisposed = false;

  const failure = (area: Area, part: AreaPart, on: boolean, reason: string): string => {
    if (part !== areas[area].onDemand) return TEXT.areaScenery.switchFailed(area, on, reason);
    return on ? TEXT.areaScenery.loadFailed(area, reason) : TEXT.areaScenery.removeFailed(area, reason);
  };
  const turn = (area: Area, part: AreaPart, on: boolean): void => {
    const state = states.get(part);
    // what the world itself loaded ahead of a visit is its own to remove
    if (state?.isOn === on || (!on && !state && part === areas[area].onDemand)) return;
    const next: PartState = { isOn: on, ready: part.switchTo(on) };
    states.set(part, next);
    next.ready.catch((error: unknown) => {
      // a later switch has already replaced this one, as leaving does to a load under way
      if (states.get(part) !== next) return;
      // forgotten, so the next change tries again
      states.delete(part);
      console.warn(failure(area, part, on, errorCode(error)));
    });
  };
  const showAll = (): void => {
    for (const [area, part] of scenery) turn(area, part, true);
  };
  const bringOn = async (area: Area): Promise<void> => {
    const parts = partsOf(area);
    for (const part of parts) turn(area, part, true);
    await Promise.all(parts.map((part) => states.get(part)?.ready));
  };
  const refresh = (): void => {
    // until a zone reports the player, any area could be the one underfoot
    if (lastStood === null || isDisposed) return;
    const kept = [lastStood, respawnArea, nextRespawn?.area];
    const wanted = names.filter((area) => kept.includes(area) || prepared.has(area));
    const wantedParts = new Set(wanted.flatMap(partsOf));
    for (const area of wanted) for (const part of partsOf(area)) turn(area, part, true);
    for (const area of names) for (const part of partsOf(area)) if (!wantedParts.has(part)) turn(area, part, false);
  };

  showAll();
  const stopWatching = watchStanding(areas, (area) => {
    standing = area;
    if (area === null) return;
    // the first report only says where the player already was, so what was asked for before it stays
    if (lastStood !== null && area !== lastStood) prepared.clear();
    lastStood = area;
    refresh();
  });
  return {
    standing: () => standing,
    ready(area) {
      prepared.add(area);
      return bringOn(area);
    },
    async readyRespawn(area) {
      const move = { area };
      nextRespawn = move;
      try {
        await bringOn(area);
      } catch (error) {
        if (nextRespawn === move) nextRespawn = null;
        throw error;
      }
    },
    setRespawnArea(area) {
      respawnArea = area;
      nextRespawn = null;
      refresh();
    },
    dispose() {
      isDisposed = true;
      stopWatching();
      showAll();
    },
  };
}
