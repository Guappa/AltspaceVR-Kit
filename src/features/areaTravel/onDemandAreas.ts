import type { Vec3 } from "../../math/geometry.ts";
import { isNumber } from "../../math/readers.ts";
import { errorCode } from "../../sdk/errors.ts";
import { TEXT } from "../../text.ts";
import { type AreaLanding, type LandingScene, landingProblem, onlyObjectBelow } from "./areaLanding.ts";
import type { AreaPart } from "./areaScenery.ts";

export interface OnDemandArea extends AreaLanding {
  title: string;
  // the full address of the area's encrypted bundle, asked for at each load, so an area can come in versions
  asset(): string;
  position: Vec3;
  // an object only this area's prefab holds; it and every object above it, the prefab's root too, carry a BS Object Id
  marker: string;
}

export type AreaLoad =
  | { state: "absent" }
  | { state: "loading"; progress: number }
  | { state: "ready"; loadMs: number }
  | { state: "removing" }
  | { state: "failed"; reason: string };

export interface OnDemandAreas<Area extends string> {
  view(area: Area): AreaLoad;
  // true once the floor is proven underfoot; a second call joins the load under way, and one for another version of an area still there is refused
  load(area: Area): Promise<boolean>;
  // move the player out first: the floor goes too. True once the app has dropped the area's objects
  remove(area: Area): Promise<boolean>;
  // this area as an area's `onDemand` in wireAreaScenery or wireAreaTravel, which then load and remove it
  part(area: Area): AreaPart;
}

export interface OnDemandTiming {
  now(): number;
  wait(ms: number): Promise<void>;
}

export interface OnDemandOptions<Area extends string> {
  areas: Readonly<Record<Area, OnDemandArea>>;
  page: Pick<Document, "body" | "createElement">;
  onChange?(area: Area): void;
  timing?: OnDemandTiming;
}

interface Request {
  asset: string;
  // null while the copy before it is still being taken out
  element: BS.SnippetElement | null;
  // what went wrong, null once the area is ready
  problem: Promise<string | null>;
}

const CHECK_MS = 250;
// a slow download still moves; one with no progress for this long has died
const STALL_MS = 60_000;
// the app says loaded for a failed bundle too, so the prefab gets this long to show itself and its floor
const PREFAB_GRACE_MS = 5000;
const REMOVAL_MS = 10_000;
const REAL_TIMING: OnDemandTiming = {
  now: () => performance.now(),
  wait: (ms) => new Promise((done) => setTimeout(done, ms)),
};

function areaProblems(areas: Readonly<Record<string, OnDemandArea>>): string[] {
  const isPoint = (point: Vec3): boolean => [point.x, point.y, point.z].every(isNumber);
  return Object.entries(areas).flatMap(([area, { position, landing }]) => [
    ...(landing.length === 0 ? [TEXT.onDemandAreas.noLanding(area)] : []),
    ...([position, ...landing].every(isPoint) ? [] : [TEXT.onDemandAreas.badPoint(area)]),
  ]);
}

// Brings separate prefabs in as asset snippets and takes them out again, on this page alone.
export function onDemandAreas<Area extends string>(scene: LandingScene, options: OnDemandOptions<Area>): OnDemandAreas<Area> {
  const { areas, page } = options;
  const problems = areaProblems(areas);
  if (problems.length > 0) throw new Error(TEXT.onDemandAreas.badAreas(problems));
  const timing = options.timing ?? REAL_TIMING;
  const views = new Map<Area, AreaLoad>();
  const requests = new Map<Area, Request>();
  const removals = new Map<Area, Promise<boolean>>();
  // copies the app hadn't let go of in time
  const leftovers = new Map<Area, BS.GameObject>();

  const show = (area: Area, view: AreaLoad): void => {
    views.set(area, view);
    try {
      options.onChange?.(area);
    } catch (error) {
      console.warn(TEXT.onDemandAreas.listenerFailed(area, errorCode(error)));
    }
  };

  const addElement = (area: Area, asset: string): BS.SnippetElement => {
    const { title, position } = areas[area];
    const element = page.createElement("bs-snippet") as BS.SnippetElement;
    const attributes = { name: `area-${area}`, title, asset, position: `${position.x} ${position.y} ${position.z}` };
    for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
    page.body.append(element);
    return element;
  };

  // tells when the download last moved, null until there is one to follow
  const followDownload = (area: Area, request: Request, holder: BS.GameObject): (() => number) | null => {
    const bundle = holder.GetComponent(BS.CT.AssetBundle);
    if (!bundle) return null;
    let furthest = 0;
    let movedAt = timing.now();
    bundle.On("progress", ({ detail }) => {
      if (requests.get(area) !== request || detail.progress <= furthest) return;
      furthest = detail.progress;
      movedAt = timing.now();
      show(area, { state: "loading", progress: furthest });
    });
    return () => movedAt;
  };

  const watch = async (area: Area, request: Request, element: BS.SnippetElement): Promise<string | null> => {
    const { marker } = areas[area];
    const askedAt = timing.now();
    let movedAt: (() => number) | null = null;
    let loadedAt: number | null = null;
    let shownAt: number | null = null;
    const isPastGrace = (since: number | null): boolean => since !== null && timing.now() - since > PREFAB_GRACE_MS;
    while (requests.get(area) === request) {
      const holder = element.gameObject ?? null;
      if (holder) movedAt ??= followDownload(area, request, holder);
      if (holder && onlyObjectBelow(scene, holder, marker)) {
        shownAt ??= timing.now();
        const problem = await landingProblem(scene, areas[area], holder);
        if (problem === null || isPastGrace(shownAt)) return problem;
      }
      if (["failed", "skipped"].includes(element.getAttribute("data-bs-state") ?? "")) return TEXT.onDemandAreas.refused;
      if (holder?.GetComponent(BS.CT.KitItem)?.isLoaded) loadedAt ??= timing.now();
      if (shownAt === null && isPastGrace(loadedAt)) return TEXT.onDemandAreas.nothingCame(request.asset, marker);
      if (timing.now() - (movedAt?.() ?? askedAt) > STALL_MS) return TEXT.onDemandAreas.stalled;
      await timing.wait(CHECK_MS);
    }
    return TEXT.onDemandAreas.cancelled;
  };

  const isHeld = (holder: BS.GameObject | null | undefined): boolean =>
    holder?.unityId !== undefined && Boolean(scene.objects?.[holder.unityId]);

  const takeOut = (area: Area, element: BS.SnippetElement): Promise<boolean> => {
    const holder = element.gameObject;
    element.remove();
    const untilGone = async (): Promise<boolean> => {
      const deadline = timing.now() + REMOVAL_MS;
      while (isHeld(holder) && timing.now() < deadline) await timing.wait(CHECK_MS);
      removals.delete(area);
      if (holder && isHeld(holder)) leftovers.set(area, holder);
      return !isHeld(holder);
    };
    const removal = untilGone();
    removals.set(area, removal);
    return removal;
  };

  const fail = (area: Area, problem: string): string => {
    requests.delete(area);
    show(area, { state: "failed", reason: problem });
    return problem;
  };

  const run = async (area: Area, request: Request): Promise<string | null> => {
    const leaving = removals.get(area);
    if (leaving) await leaving;
    if (requests.get(area) !== request) return TEXT.onDemandAreas.cancelled;
    // two copies in one place would cost twice the memory, and the old floor would hide the new one
    if (isHeld(leftovers.get(area))) return fail(area, TEXT.onDemandAreas.stillHeld);
    leftovers.delete(area);
    const startedAt = timing.now();
    const element = addElement(area, request.asset);
    request.element = element;
    show(area, { state: "loading", progress: 0 });
    const problem = await watch(area, request, element).catch((error: unknown) =>
      TEXT.onDemandAreas.appAnswered(errorCode(error)),
    );
    if (requests.get(area) !== request) return TEXT.onDemandAreas.cancelled;
    if (problem !== null) {
      void takeOut(area, element);
      return fail(area, problem);
    }
    show(area, { state: "ready", loadMs: timing.now() - startedAt });
    return null;
  };

  const loadProblem = (area: Area): Promise<string | null> => {
    const asset = areas[area].asset();
    const current = requests.get(area);
    if (current && current.asset !== asset) {
      const refusal = TEXT.onDemandAreas.otherVersion(area);
      console.warn(refusal);
      return Promise.resolve(refusal);
    }
    if (current) return current.problem;
    const request: Request = { asset, element: null, problem: Promise.resolve(null) };
    requests.set(area, request);
    request.problem = run(area, request);
    return request.problem;
  };

  const remove = async (area: Area): Promise<boolean> => {
    const element = requests.get(area)?.element;
    requests.delete(area);
    if (!element) return (await removals.get(area)) ?? true;
    const removal = takeOut(area, element);
    show(area, { state: "removing" });
    const isGone = await removal;
    show(area, isGone ? { state: "absent" } : { state: "failed", reason: TEXT.onDemandAreas.stillHeld });
    return isGone;
  };

  const partOf = (area: Area): AreaPart => ({
    async switchTo(on) {
      const problem = on ? await loadProblem(area) : (await remove(area)) ? null : TEXT.onDemandAreas.stillHeld;
      if (problem !== null) throw new Error(problem);
    },
  });
  // one part per area, so two zones that share an area are known to share it
  const parts = new Map((Object.keys(areas) as Area[]).map((area) => [area, partOf(area)] as const));

  return {
    view: (area) => views.get(area) ?? { state: "absent" },
    async load(area) {
      return (await loadProblem(area)) === null;
    },
    remove,
    part: (area) => parts.get(area)!,
  };
}
