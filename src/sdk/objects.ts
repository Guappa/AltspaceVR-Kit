import { TEXT } from "../text.ts";

interface ObjectIndex {
  // a name more than one object carries maps to null, so Unity's own search decides which one is meant
  byName: Map<string, BS.GameObject | null>;
  size: number;
}

// One index per scene, rebuilt only when a name is missing from it, so thousands of lookups read it without a bridge call each.
const indexes = new WeakMap<BS.Scene, ObjectIndex>();

function buildIndex(scene: BS.Scene): ObjectIndex {
  const byName = new Map<string, BS.GameObject | null>();
  const objects = Object.values(scene.objects ?? {});
  for (const object of objects) {
    if (!object?.name) continue;
    byName.set(object.name, byName.has(object.name) ? null : object);
  }
  const index = { byName, size: objects.length };
  indexes.set(scene, index);
  return index;
}

// The SDK hands the page every object with an id as the scene loads; only a name missing or shared there asks Unity.
export async function lookUp(scene: BS.Scene, name: string): Promise<BS.GameObject | null> {
  const cached = indexes.get(scene);
  let index = cached ?? buildIndex(scene);
  if (!index.byName.has(name) && cached && Object.keys(scene.objects ?? {}).length !== cached.size) index = buildIndex(scene);
  // an area taken out and loaded again comes back as new objects under the same names
  const isStale = (object: BS.GameObject): boolean => object.unityId !== undefined && !scene.objects?.[object.unityId];
  const indexed = index.byName.get(name);
  if (indexed && isStale(indexed)) index = buildIndex(scene);
  const known = index.byName.get(name);
  return known ?? scene.Find(name);
}

// Clicks reach the object a collider sits on, so a control listens on its children; a parent id may come as text or a number.
export function childrenOf(scene: BS.Scene, parent: BS.GameObject): BS.GameObject[] {
  if (parent.unityId === undefined) return [];
  const id = String(parent.unityId);
  return Object.values(scene.objects ?? {}).filter(
    (object): object is BS.GameObject => object?.parent !== undefined && String(object.parent) === id,
  );
}

// The table holds each object's parent by id, so what holds an object, nearest first, is read by walking up it with no bridge call.
function holdersOf(scene: Pick<BS.Scene, "objects">, object: BS.GameObject): BS.GameObject[] {
  const holders: BS.GameObject[] = [];
  for (let parent = object.parent ? scene.objects?.[object.parent] : undefined; parent; ) {
    holders.push(parent);
    parent = parent.parent ? scene.objects?.[parent.parent] : undefined;
  }
  return holders;
}

export function objectPath(scene: BS.Scene, object: BS.GameObject): string {
  return [object, ...holdersOf(scene, object)]
    .map((each) => each.name ?? "")
    .reverse()
    .join("/");
}

const isSameObject = (one: BS.GameObject, other: BS.GameObject): boolean =>
  one === other || (one.unityId !== undefined && one.unityId === other.unityId);

// Whether `object` sits anywhere below `holder`, as far as the objects between them have a BS Object Id.
export function isUnder(scene: Pick<BS.Scene, "objects">, object: BS.GameObject, holder: BS.GameObject): boolean {
  return holdersOf(scene, object).some((each) => isSameObject(each, holder));
}

// Every object in the table at `path` or below it, with its full path, for a family a world addresses by its holder.
export function objectsUnder(scene: BS.Scene, path: string): { object: BS.GameObject; path: string }[] {
  return Object.values(scene.objects ?? {})
    .filter((object): object is BS.GameObject => Boolean(object))
    .map((object) => ({ object, path: objectPath(scene, object) }))
    .filter((entry) => entry.path === path || entry.path.startsWith(`${path}/`));
}

// A missing object is reported with what it is for, which is what its builder needs to know to put it back.
export async function findObject(scene: BS.Scene, name: string, purpose: string): Promise<BS.GameObject | null> {
  const found = await lookUp(scene, name);
  if (!found) console.warn(TEXT.scene.missingObject(name, purpose));
  return found;
}

// Built scenes stay cached for minutes after an upload while pages never are, so a page checks for the stamp of the scene it was built with.
export async function carriesSceneBuild(scene: BS.Scene, stampName: string): Promise<boolean> {
  if (await lookUp(scene, stampName)) return true;
  console.warn(TEXT.scene.otherBuild(stampName));
  return false;
}

// A pool or family that is missing says so once, with how much is missing and the first name to look for.
export async function findObjects(scene: BS.Scene, names: readonly string[], purpose: string): Promise<(BS.GameObject | null)[]> {
  const found = await Promise.all(names.map((name) => lookUp(scene, name)));
  const missing = names.filter((_name, at) => !found[at]);
  if (missing.length > 0) console.warn(TEXT.scene.missingObjects(missing.length, names.length, missing[0]!, purpose));
  return found;
}
