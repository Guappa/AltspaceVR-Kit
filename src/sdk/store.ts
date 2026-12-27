import { TEXT } from "../text.ts";
import { errorCode } from "./errors.ts";
import { inRoom, waitForLocalSession } from "./localPlayer.ts";
import { type Branch, isPlainObject, reachesPrototype, stateWriteProblem } from "./stateKeys.ts";
import { NO_VALUE, queueStateWrites, RETRIED, valueWorkedOut } from "./stateWrites.ts";

// a write arrives one leaf per event, old leaves deleted first, so watchers wait for the burst to end
const SETTLE_MS = 80;

interface StateChange {
  path: string;
  value?: unknown;
  deleted: boolean;
}

export interface StateScene {
  spaceStateJson?: BS.SpaceStateMirror;
  On(event: "space-state", handler: (event: { detail: { full: boolean; changes: StateChange[] } }) => void): void;
  SpaceStateGet(path: string): Promise<unknown>;
  SpaceStateSet(path: string, value: unknown): Promise<void>;
}

type Watcher = (value: unknown, live: boolean) => void;
interface Watching {
  onChange: Watcher;
  // whether it has been handed a value yet, live or not
  isTold: boolean;
}
type Screen = (value: unknown, live: boolean) => boolean;

export interface Store {
  shared: boolean;
  watch(path: string, onChange: Watcher): void;
  // runs before the path's watchers, and a change it turns away never reaches them
  screen(path: string, admits: Screen): void;
  // hands every watcher the room's current value again, as a snapshot on joining does
  catchUp(): void;
  read(path: string, feature: string): Promise<unknown>;
  writing(): boolean;
  // a function value is called afresh for each try, so a value stamped with its send time stays true through retries
  write(path: string, value: unknown, feature: string, allowed?: () => boolean): Promise<void>;
  // a replaced or cancelled queued value reports false, as does a value kept only on this client
  share(path: string, value: unknown, feature: string, allowed?: () => boolean): Promise<boolean>;
}

// space state keeps an object only as its leaves, so an undefined member or an empty object never comes back
function storedForm(value: unknown): unknown {
  if (!isPlainObject(value)) return value;
  const members = Object.entries(value).flatMap(([key, member]) => {
    const stored = storedForm(member);
    return stored === undefined ? [] : [[key, stored] as const];
  });
  return members.length === 0 ? undefined : Object.fromEntries(members);
}

function sameShape(left: unknown, right: unknown): boolean {
  if (left === right) return true;
  if (left === null || right === null || typeof left !== "object" || typeof right !== "object") return false;
  if (Array.isArray(left) !== Array.isArray(right)) return false;
  const leftMembers = Object.entries(left);
  const rightMembers = right as Record<string, unknown>;
  return (
    leftMembers.length === Object.keys(right).length &&
    leftMembers.every(([key, member]) => key in rightMembers && sameShape(member, rightMembers[key]))
  );
}

// whether two values read back from space state the same, whatever order their members arrived in
export function sameStoredValue(left: unknown, right: unknown): boolean {
  return sameShape(storedForm(left), storedForm(right));
}

const under = (path: string, parent: string): boolean => path === parent || path.startsWith(`${parent}.`);

const mirroredValues = ({ spaceStateJson }: Pick<StateScene, "spaceStateJson">): [string, unknown][] =>
  Object.entries({ ...spaceStateJson?.public, ...spaceStateJson?.protected });

export function createStore(scene: StateScene): Store {
  const leaves = new Map<string, unknown>();
  const watchers = new Map<string, Watching[]>();
  const screens = new Map<string, Screen[]>();
  const pending = new Map<string, { live: boolean; timer: ReturnType<typeof setTimeout> }>();
  const refusedPaths = new Set<string>();
  let handedOver = false;

  const setLeaves = (path: string, value: unknown): void => {
    if (!isPlainObject(value)) {
      // any player may write any key, and the kit's own writes never hold these parts
      if (!reachesPrototype(path.split("."))) leaves.set(path, value);
      return;
    }
    for (const [key, member] of Object.entries(value)) setLeaves(`${path}.${key}`, member);
  };

  // space state keeps an object only as its leaves
  const valueAt = (path: string): unknown => {
    if (leaves.has(path)) return leaves.get(path);
    let built: Branch | undefined;
    for (const [leaf, value] of leaves) {
      if (!leaf.startsWith(`${path}.`)) continue;
      const keys = leaf.slice(path.length + 1).split(".");
      const last = keys.pop() as string;
      built ??= {};
      let node = built;
      for (const key of keys) {
        const next = Object.hasOwn(node, key) ? node[key] : undefined;
        if (!isPlainObject(next)) node[key] = {};
        node = node[key] as Branch;
      }
      node[last] = value;
    }
    return built;
  };

  const settle = (watched: string, live: boolean): void => {
    const waiting = pending.get(watched);
    if (waiting) clearTimeout(waiting.timer);
    const anyLive = live || (waiting?.live ?? false);
    const timer = setTimeout(() => {
      pending.delete(watched);
      const value = valueAt(watched);
      if (!admitted(watched, value, anyLive)) return;
      for (const watching of watchers.get(watched) ?? []) {
        watching.isTold = true;
        watching.onChange(value, anyLive);
      }
    }, SETTLE_MS);
    pending.set(watched, { live: anyLive, timer });
  };

  const admitted = (watched: string, value: unknown, live: boolean): boolean =>
    (screens.get(watched) ?? []).every((admits) => admits(value, live));

  // a watcher added after the room was handed over still hears what it holds, without the others hearing it twice
  const tellHeld = (path: string, watching: Watching): void => {
    setTimeout(() => {
      const value = valueAt(path);
      if (watching.isTold || pending.has(path) || value === undefined || !admitted(path, value, false)) return;
      watching.isTold = true;
      watching.onChange(value, false);
    }, SETTLE_MS);
  };

  const watchedPaths = (): Set<string> => new Set([...watchers.keys(), ...screens.keys()]);

  const apply = (changes: StateChange[], full: boolean): void => {
    if (full) {
      handedOver = true;
      leaves.clear();
    }
    for (const { path, value, deleted } of changes) {
      for (const leaf of [...leaves.keys()]) if (under(leaf, path)) leaves.delete(leaf);
      if (!deleted) setLeaves(path, value);
    }
    for (const watched of watchedPaths()) {
      // a snapshot on joining only catches up, so its changes are not live
      if (full || changes.some(({ path }) => under(path, watched) || under(watched, path))) settle(watched, !full);
    }
  };

  scene.On("space-state", (event) => apply(event.detail.changes, event.detail.full));

  // the app hands a room over once, as the player joins, and a page that starts after that finds it only in the mirror
  for (const [path, value] of mirroredValues(scene)) {
    handedOver = true;
    setLeaves(path, value);
  }

  const keepLocally = (path: string, value: unknown): void => apply([{ path, value, deleted: value === undefined }], false);
  const refuses = (path: string, value: unknown, feature: string): boolean => {
    const problem = stateWriteProblem(path, value);
    if (!problem) return false;
    if (!refusedPaths.has(path)) console.warn(TEXT.store.keyRefused(feature, path, problem));
    refusedPaths.add(path);
    return true;
  };
  const writes = queueStateWrites((path, value) => scene.SpaceStateSet(path, value), keepLocally, refuses);

  const store: Store = {
    shared: false,
    writing: writes.pending,
    watch(path, onChange) {
      const watching: Watching = { onChange, isTold: false };
      watchers.set(path, [...(watchers.get(path) ?? []), watching]);
      if (handedOver) tellHeld(path, watching);
    },
    screen(path, admits) {
      screens.set(path, [...(screens.get(path) ?? []), admits]);
    },
    catchUp() {
      for (const watched of watchedPaths()) settle(watched, false);
    },
    async read(path, feature) {
      const known = valueAt(path);
      if (known !== undefined || !store.shared) return known;
      try {
        const value = await scene.SpaceStateGet(path);
        return valueAt(path) ?? value;
      } catch (error) {
        console.warn(TEXT.store.readFailed(feature, path, errorCode(error)));
        return undefined;
      }
    },
    async write(path, value, feature, allowed) {
      await store.share(path, value, feature, allowed);
    },
    async share(path, value, feature, allowed = () => true) {
      if (!allowed()) return false;
      // a plain value turned away here leaves any queued write to the path in place
      if (typeof value !== "function" && refuses(path, value, feature)) return false;
      const valueNow = (): unknown => (typeof value === "function" ? value() : value);
      if (store.shared) return writes.share(path, valueNow, feature, () => store.shared && allowed());
      const local = valueWorkedOut(valueNow, path, feature);
      if (local !== NO_VALUE && !refuses(path, local, feature)) keepLocally(path, local);
      return false;
    },
  };
  return store;
}

const PROBE_EVERY_MS = 1000;
// a page that gives up runs its own game beside the room's for the whole visit, so a slow join gets this long
const PROBE_LIMIT_MS = 20_000;

export async function sharedStateAvailable(scene: StateScene, probePath: string, keptLocally: string): Promise<boolean> {
  const startedAt = Date.now();
  for (;;) {
    try {
      await scene.SpaceStateGet(probePath);
      return true;
    } catch (error) {
      const code = errorCode(error);
      if (!RETRIED.has(code) || Date.now() - startedAt >= PROBE_LIMIT_MS) {
        console.warn(TEXT.store.unavailable(code, keptLocally));
        return false;
      }
    }
    await new Promise<void>((resolve) => setTimeout(resolve, PROBE_EVERY_MS));
  }
}

// the player's name in the room and its values arrive apart
const NAMED_FIRST_MS = 1000;

type JoiningScene = Pick<BS.Scene, "On" | "Off" | "WaitForUnityLoaded" | "localUser" | "users" | "spaceStateJson">;

// Whether the player gets their place in the room, counted from the loaded world, as a download may take minutes.
export async function placeInRoom(scene: Omit<JoiningScene, "spaceStateJson">, isMoot = (): boolean => false): Promise<boolean> {
  try {
    await scene.WaitForUnityLoaded();
    await waitForLocalSession(scene, { purpose: TEXT.store.joining, timeoutMs: PROBE_LIMIT_MS });
    return true;
  } catch (error) {
    if (!isMoot()) console.warn(error instanceof Error ? error.message : String(error));
    return false;
  }
}

// Until the room is joined it answers as an empty one does, so a page started in the loading screen waits here before it reads.
export function roomJoined(scene: JoiningScene): Promise<boolean> {
  if (mirroredValues(scene).length > 0) return Promise.resolve(true);
  return new Promise((resolve) => {
    let handedOver = false;
    scene.On("space-state", ({ detail }) => {
      // a snapshot of nothing says the room is empty only once the player is in it
      if (!detail.full || (detail.changes.length === 0 && !inRoom(scene))) return;
      handedOver = true;
      // the store's watchers hear the values first, as a page that hosts by then turns them away
      setTimeout(() => resolve(true), SETTLE_MS);
    });
    // an empty room handed over before this page listened leaves no trace but the player's place in it
    void placeInRoom(scene, () => handedOver).then((placed) => {
      if (placed) setTimeout(() => resolve(true), NAMED_FIRST_MS);
      else if (!handedOver) resolve(false);
    });
  });
}
