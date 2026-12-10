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
}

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

// One pass over the table the SDK hands the page; a path two objects share maps to null, as Unity's own search must pick.
function objectsByPath(scene: BS.Scene): Map<string, BS.GameObject | null> {
  const byPath = new Map<string, BS.GameObject | null>();
  for (const object of Object.values(scene.objects ?? {})) {
    if (!object?.name) continue;
    const path = objectPath(scene, object);
    byPath.set(path, byPath.has(path) ? null : object);
  }
  return byPath;
}

// Resolves every exported object at once from the object table; only paths the table lacks or shares cost a bridge call.
export async function bindSceneExport<Export extends SceneExport>(
  scene: BS.Scene,
  exported: Export,
): Promise<SceneBinding<Export>> {
  if (exported.format !== SCENE_EXPORT_FORMAT)
    throw new Error(TEXT.sceneExport.otherFormat(exported.format, SCENE_EXPORT_FORMAT));
  const table = objectsByPath(scene);
  const objects = await Promise.all(
    exported.objects.map(async (entry) => table.get(entry.path) ?? (await scene.FindByPath(entry.path)) ?? null),
  );
  const bound = new Map<string, BoundObject<NameIn<Export>>>();
  const missing: ExportedObject[] = [];
  exported.objects.forEach((entry, at) => {
    const object = objects[at];
    if (object) bound.set(entry.name, { ...entry, object });
    else missing.push(entry);
  });
  if (missing.length > 0)
    console.warn(TEXT.sceneExport.missingAtRuntime(missing.length, exported.objects.length, missing[0]!.path, exported.scene));
  return {
    missing,
    one(name) {
      const found = bound.get(name);
      if (found) return found;
      const entry = exported.objects.find((candidate) => candidate.name === name);
      throw new Error(entry ? TEXT.sceneExport.missingObject(name, entry.path) : TEXT.sceneExport.notExported(name));
    },
    byKind(kind) {
      return [...bound.values()].filter((entry) => entry.kind === kind);
    },
  };
}
