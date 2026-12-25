import type { Quat, Vec3 } from "../math/geometry.ts";
import { TEXT } from "../text.ts";
import { objectPath } from "./objects.ts";

// Unity's SceneExport.cs writes the same number and kinds; a test reads them from it.
export const SCENE_EXPORT_FORMAT = 1;
export const SCENE_OBJECT_KINDS = ["button", "seat", "spawn", "screen", "sound", "custom"] as const;
export type SceneObjectKind = (typeof SCENE_OBJECT_KINDS)[number];

export interface ExportedObject {
  readonly name: string;
  readonly kind: SceneObjectKind;
  readonly path: string;
  readonly position: Readonly<Vec3>;
  readonly rotation: Readonly<Quat>;
}

export interface SceneExport {
  readonly format: number;
  readonly scene: string;
  readonly objects: readonly ExportedObject[];
}

type NameIn<Export extends SceneExport> = Export["objects"][number]["name"];

export interface BoundObject<Name extends string = string> extends ExportedObject {
  readonly name: Name;
  readonly object: BS.GameObject;
}

export interface SceneBinding<Export extends SceneExport> {
  one(name: NameIn<Export>): BoundObject<NameIn<Export>>;
  byKind(kind: SceneObjectKind): readonly BoundObject<NameIn<Export>>[];
  // every exported object the loaded scene doesn't hold at its path
  readonly missing: readonly ExportedObject[];
  // every exported object whose path more than one loaded object shares, which the page can't tell apart
  readonly ambiguous: readonly ExportedObject[];
}

// how often the page looks again for objects still on their way, and how long it waits for them before naming them missing
export const ARRIVAL_CHECK_MS = 500;
export const ARRIVAL_LIMIT_MS = 60_000;

export interface ArrivalClock {
  now(): number;
  wait(milliseconds: number): Promise<void>;
}

export interface BindOptions {
  // every interval and limit with a named default, and a clock a test can drive
  checkEveryMs?: number;
  waitAtMostMs?: number;
  clock?: ArrivalClock;
}

const pageClock: ArrivalClock = {
  now: () => performance.now(),
  wait: (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds)),
};

const isFiniteNumber = (value: unknown): boolean => typeof value === "number" && Number.isFinite(value);

function entryProblems(entry: ExportedObject): string[] {
  const problems: string[] = [];
  if (!SCENE_OBJECT_KINDS.includes(entry.kind)) problems.push(TEXT.sceneExport.unknownKind(entry.name, String(entry.kind)));
  const numbers = [
    entry.position.x,
    entry.position.y,
    entry.position.z,
    entry.rotation.x,
    entry.rotation.y,
    entry.rotation.z,
    entry.rotation.w,
  ];
  if (!numbers.every(isFiniteNumber)) problems.push(TEXT.sceneExport.badPose(entry.name));
  return problems;
}

function repeated(values: readonly string[]): string[] {
  const seen = new Set<string>();
  const twice = new Set<string>();
  for (const value of values) (seen.has(value) ? twice : seen).add(value);
  return [...twice];
}

// For a world's test: what a hand edit, an export from another kit tag or a renamed object the page still asks for would break.
export function sceneExportProblems(exported: SceneExport, namesThePageUses: readonly string[] = []): string[] {
  if (exported.format !== SCENE_EXPORT_FORMAT) return [TEXT.sceneExport.otherFormat(exported.format, SCENE_EXPORT_FORMAT)];
  const names = exported.objects.map((entry) => entry.name);
  const sorted = [...names].sort();
  const problems = exported.objects.flatMap(entryProblems);
  if (names.some((name, at) => name !== sorted[at])) problems.push(TEXT.sceneExport.unsorted);
  for (const name of repeated(names)) problems.push(TEXT.sceneExport.sharedName(name));
  for (const path of repeated(exported.objects.map((entry) => entry.path))) problems.push(TEXT.sceneExport.sharedPath(path));
  const known = new Set(names);
  for (const name of namesThePageUses) if (!known.has(name)) problems.push(TEXT.sceneExport.notExported(name));
  return problems;
}

// One pass over the table the SDK hands the page; a path two objects share maps to null rather than to either.
function objectsByPath(scene: BS.Scene): Map<string, BS.GameObject | null> {
  const byPath = new Map<string, BS.GameObject | null>();
  for (const object of Object.values(scene.objects ?? {})) {
    if (!object?.name) continue;
    const path = objectPath(scene, object);
    byPath.set(path, byPath.has(path) ? null : object);
  }
  return byPath;
}

const allArrived = (table: Map<string, BS.GameObject | null>, exported: SceneExport): boolean =>
  exported.objects.every((entry) => table.has(entry.path));

// The app can report the scene loaded while its object table is still filling, so the page looks again until every exported path is in it.
async function arrivedTable(
  scene: BS.Scene,
  exported: SceneExport,
  options: BindOptions,
): Promise<Map<string, BS.GameObject | null>> {
  const { checkEveryMs = ARRIVAL_CHECK_MS, waitAtMostMs = ARRIVAL_LIMIT_MS, clock = pageClock } = options;
  let table = objectsByPath(scene);
  if (allArrived(table, exported)) return table;
  console.info(TEXT.sceneExport.waitingForObjects(Math.round(waitAtMostMs / 1000)));
  const deadline = clock.now() + waitAtMostMs;
  while (!allArrived(table, exported) && clock.now() < deadline) {
    await clock.wait(checkEveryMs);
    table = objectsByPath(scene);
  }
  return table;
}

// Resolves every exported object from the object table once Unity has loaded the scene, with no bridge call per object.
export async function bindSceneExport<Export extends SceneExport>(
  scene: BS.Scene,
  exported: Export,
  options: BindOptions = {},
): Promise<SceneBinding<Export>> {
  if (exported.format !== SCENE_EXPORT_FORMAT)
    throw new Error(TEXT.sceneExport.otherFormat(exported.format, SCENE_EXPORT_FORMAT));
  await scene.WaitForUnityLoaded();
  const table = await arrivedTable(scene, exported, options);
  const bound = new Map<string, BoundObject<NameIn<Export>>>();
  const missing: ExportedObject[] = [];
  const ambiguous: ExportedObject[] = [];
  for (const entry of exported.objects) {
    const object = table.get(entry.path);
    if (object) bound.set(entry.name, { ...entry, object });
    else (object === null ? ambiguous : missing).push(entry);
  }
  const total = exported.objects.length;
  if (missing.length > 0)
    console.warn(TEXT.sceneExport.missingAtRuntime(missing.length, total, missing[0]!.path, exported.scene));
  if (ambiguous.length > 0)
    console.warn(TEXT.sceneExport.ambiguousAtRuntime(ambiguous.length, total, ambiguous[0]!.path, exported.scene));
  return {
    missing,
    ambiguous,
    one(name) {
      const found = bound.get(name);
      if (found) return found;
      const entry = exported.objects.find((candidate) => candidate.name === name);
      if (!entry) throw new Error(TEXT.sceneExport.notExported(name));
      const shared = ambiguous.includes(entry);
      throw new Error((shared ? TEXT.sceneExport.ambiguousObject : TEXT.sceneExport.missingObject)(name, entry.path));
    },
    byKind(kind) {
      return [...bound.values()].filter((entry) => entry.kind === kind);
    },
  };
}
