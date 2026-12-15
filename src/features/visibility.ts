import { hasCapability, readCapabilities } from "../sdk/capabilities.ts";
import { errorCode } from "../sdk/errors.ts";
import { localPlayer } from "../sdk/localPlayer.ts";
import { objectsUnder } from "../sdk/objects.ts";
import type { Store } from "../sdk/store.ts";
import { TEXT } from "../text.ts";

// "owner" is world.isOwner; "roomAdmins" adds moderators and a private instance's creator inside it (isAdmin); "granted" adds the players the owner grants; { access } the players the world's server holds on that list
export type Audience = "owner" | "roomAdmins" | "granted" | "everyone" | { access: string };
export type InstanceKind = "public" | "private" | "event";
export type InstancePlaces = "any" | InstanceKind | readonly InstanceKind[];

export interface VisibilityRule {
  // names the rule in current() and in warnings
  name: string;
  who: Audience;
  where?: InstancePlaces;
  // a scene object switched with SetActive, or its hierarchy path; give this or apply
  object?: BS.GameObject | string;
  // anything else to switch, such as a button's interactivity or a collider; called with the rule's answer
  apply?: (allowed: boolean) => void | Promise<void>;
}

// where the room is known, which instance it is and who the local player is in it
export type VisibilityRoom =
  | { kind: InstanceKind; owner: boolean; roomAdmin: boolean }
  | { kind: "unknown" }
  | { kind: "play-mode" };

export interface VisibilityView {
  room: VisibilityRoom;
  allowed: Readonly<Record<string, boolean>>;
}

export interface VisibilityOptions {
  // SDK Play mode has no room: "hidden" (the default) denies every rule, "shown" allows every rule for testing in the editor
  playMode?: "hidden" | "shown";
}

export interface Visibility {
  current(): VisibilityView;
  // the uids the owner has granted, as the world keeps them; each call replaces the last, and none is granted before the first
  setGranted(uids: readonly string[]): void;
  // the access lists the world's server holds the local player on; each call replaces the last, and none holds before the first
  setAccess(lists: readonly string[]): void;
  // each change of the room or of any rule's answer; the function returned stops it
  onChange(handler: (view: VisibilityView) => void): () => void;
  // stops listening and leaves every object as it last was
  dispose(): void;
}

const AUDIENCES: readonly unknown[] = ["owner", "roomAdmins", "granted", "everyone"];

const isAudience = (who: unknown): boolean =>
  AUDIENCES.includes(who) ||
  (typeof who === "object" &&
    who !== null &&
    typeof (who as { access?: unknown }).access === "string" &&
    (who as { access: string }).access !== "");
const INSTANCE_KINDS: readonly InstanceKind[] = ["public", "private", "event"];
const PLAY_MODES = ["hidden", "shown"] as const;

const placesOf = (where: InstancePlaces = "any"): readonly InstanceKind[] =>
  where === "any" ? INSTANCE_KINDS : typeof where === "string" ? [where] : where;

function ruleProblems(rule: VisibilityRule, names: Set<string>): string[] {
  const problems = TEXT.visibility.problems;
  const found: string[] = [];
  if (!rule.name) found.push(problems.noName);
  else if (names.has(rule.name)) found.push(problems.sameName(rule.name));
  names.add(rule.name);
  if (!isAudience(rule.who)) found.push(problems.badWho(rule.name, JSON.stringify(rule.who)));
  const places =
    rule.where === undefined || rule.where === "any" ? [] : typeof rule.where === "string" ? [rule.where] : rule.where;
  if (Array.isArray(rule.where) && rule.where.length === 0) found.push(problems.noPlaces(rule.name));
  for (const place of places) if (!INSTANCE_KINDS.includes(place)) found.push(problems.badWhere(rule.name, String(place)));
  if ((rule.object === undefined) === (rule.apply === undefined)) found.push(problems.oneTarget(rule.name));
  if (rule.object === "") found.push(problems.emptyPath(rule.name));
  return found;
}

function visibilityProblems(rules: readonly VisibilityRule[], options: VisibilityOptions): string[] {
  const names = new Set<string>();
  const found = rules.length === 0 ? [TEXT.visibility.problems.noRules] : rules.flatMap((rule) => ruleProblems(rule, names));
  if (options.playMode !== undefined && !PLAY_MODES.includes(options.playMode))
    found.push(TEXT.visibility.problems.badPlayMode(String(options.playMode)));
  return found;
}

type Fields = Readonly<Record<string, unknown>>;
const fieldsOf = (value: unknown): Fields | null =>
  typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Fields) : null;

// The room as the page may rely on it: a kind it doesn't know, or "" before joining, leaves the room unknown.
function readRoom(value: unknown): VisibilityRoom {
  const fields = fieldsOf(value);
  const kind = INSTANCE_KINDS.find((known) => known === fields?.roomKind);
  if (!fields || !kind) return { kind: "unknown" };
  const owner = fieldsOf(fields.world)?.isOwner === true;
  return { kind, owner, roomAdmin: owner || fields.isAdmin === true };
}

interface Holdings {
  isGranted(): boolean;
  holdsAccess(list: string): boolean;
}

function allows(rule: VisibilityRule, room: VisibilityRoom, playMode: "hidden" | "shown", holdings: Holdings): boolean {
  if (room.kind === "unknown") return false;
  if (room.kind === "play-mode") return playMode === "shown";
  if (!placesOf(rule.where).includes(room.kind)) return false;
  if (typeof rule.who === "object") return holdings.holdsAccess(rule.who.access);
  if (rule.who === "owner") return room.owner;
  if (rule.who === "granted") return room.owner || holdings.isGranted();
  return rule.who === "everyone" || room.roomAdmin;
}

const sameView = (one: VisibilityView, two: VisibilityView): boolean => JSON.stringify(one) === JSON.stringify(two);

async function resolveObject(scene: BS.Scene, path: string, canFindPaths: boolean): Promise<BS.GameObject | null> {
  const listed = objectsUnder(scene, path).find((entry) => entry.path === path)?.object;
  if (listed) return listed;
  return canFindPaths ? ((await scene.FindByPath(path)) ?? null) : null;
}

// One change at a time per rule, so a slow change finishing late never overwrites a newer answer.
interface Switch {
  set(allowed: boolean): void;
  stop(): void;
}

function serialSwitch(name: string, change: (allowed: boolean) => void | Promise<void>): Switch {
  let wanted = false;
  let applied: boolean | null = null;
  let running = false;
  let stopped = false;
  const run = async (): Promise<void> => {
    running = true;
    while (!stopped && applied !== wanted) {
      const next = wanted;
      try {
        await change(next);
        applied = next;
      } catch (error: unknown) {
        console.warn(TEXT.visibility.switchFailed(name, next, errorCode(error)));
        applied = null;
        // the same answer waits for the next room update; only a newer one is tried now
        if (wanted === next) break;
      }
    }
    running = false;
  };
  return {
    set(allowed) {
      wanted = allowed;
      if (!running && !stopped) void run();
    },
    stop() {
      stopped = true;
    },
  };
}

// Shows each rule's objects only to the players and in the rooms it names, from the room the player's own app reports; denied until the room is known.
export async function wireVisibility(
  scene: BS.Scene,
  rules: readonly VisibilityRule[],
  { playMode = "hidden" }: VisibilityOptions = {},
): Promise<Visibility> {
  const problems = visibilityProblems(rules, { playMode });
  if (problems.length > 0) throw new Error(TEXT.visibility.badOptions(problems));
  const capabilities = readCapabilities();
  const canFindPaths = hasCapability(capabilities, "objectPaths");
  let disposed = false;
  let room: VisibilityRoom = { kind: "unknown" };
  let granted: ReadonlySet<string> = new Set();
  const isGranted = (): boolean => {
    const uid = localPlayer(scene)?.uid;
    return uid !== undefined && granted.has(uid);
  };
  let access: ReadonlySet<string> = new Set();
  const holdings: Holdings = { isGranted, holdsAccess: (list) => access.has(list) };
  let heardEvent = false;
  let view: VisibilityView = { room, allowed: Object.fromEntries(rules.map((rule) => [rule.name, false])) };
  const switches = new Map<string, Switch>();
  const attach = (name: string, change: (allowed: boolean) => void | Promise<void>): void => {
    const toggle = serialSwitch(name, change);
    switches.set(name, toggle);
    toggle.set(view.allowed[name] === true);
  };
  // each target is switched as soon as it is in hand, so one slow path lookup leaves no other control showing
  await Promise.all(
    rules.map(async ({ name, object, apply }) => {
      if (apply) return attach(name, apply);
      if (typeof object !== "string") return object && attach(name, (allowed) => object.SetActive(allowed));
      const target = await resolveObject(scene, object, canFindPaths);
      if (!target) return console.warn(TEXT.visibility.missingObject(name, object));
      attach(name, (allowed) => target.SetActive(allowed));
    }),
  );
  const watchers = new Set<(view: VisibilityView) => void>();
  const evaluate = (): void => {
    const allowed = Object.fromEntries(rules.map((rule) => [rule.name, allows(rule, room, playMode, holdings)]));
    const next = { room, allowed };
    // every switch hears each update, so one left unknown by a failure is tried again
    for (const [name, toggle] of switches) toggle.set(allowed[name] === true);
    if (sameView(view, next)) return;
    view = next;
    for (const watcher of watchers) watcher(next);
  };

  const take = (next: VisibilityRoom): void => {
    if (disposed) return;
    room = next;
    evaluate();
  };
  const hear = (event: CustomEvent<BS.HostExtensionEvent>): void => {
    if (event.detail.command !== "instances" || event.detail.evt !== "room") return;
    heardEvent = true;
    take(readRoom(event.detail.data));
  };
  scene.On("host-ext", hear);
  // the local player's uid can arrive after the room and the grants, and a grant naming them counts from then
  const meet = (): void => {
    if (!disposed) evaluate();
  };
  scene.On("user-joined", meet);
  if (!hasCapability(capabilities, "roomInfo") || !scene.GetRoomInfo) {
    console.warn(TEXT.visibility.noRoomInfo);
  } else {
    void scene.GetRoomInfo().then((reply) => {
      // the room event is newer than the reply to the first ask, whichever lands first
      if (heardEvent) return;
      if (reply.ok) return take(readRoom(reply));
      if (reply.error === "app_unavailable") {
        console.log(TEXT.visibility.playMode(playMode));
        return take({ kind: "play-mode" });
      }
      console.warn(TEXT.visibility.roomRefused(reply.error));
    });
  }

  return {
    current: () => view,
    setGranted(uids) {
      if (disposed) return;
      granted = new Set(uids);
      evaluate();
    },
    setAccess(lists) {
      if (disposed) return;
      access = new Set(lists);
      evaluate();
    },
    onChange(handler) {
      watchers.add(handler);
      return () => watchers.delete(handler);
    },
    dispose() {
      disposed = true;
      for (const toggle of switches.values()) toggle.stop();
      watchers.clear();
      scene.Off("host-ext", hear);
      scene.Off("user-joined", meet);
    },
  };
}

const grantedUids = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((uid): uid is string => typeof uid === "string") : [];

// Passes the uid list kept at a protected state path to setGranted: the list already there, then every change.
export function wireGrants(store: Pick<Store, "read" | "watch">, path: string, visibility: Pick<Visibility, "setGranted">): void {
  let watched = false;
  store.watch(path, (value) => {
    watched = true;
    visibility.setGranted(grantedUids(value));
  });
  void store.read(path, "Visibility").then((value) => {
    // a change heard while the read was out is newer than its answer
    if (!watched) visibility.setGranted(grantedUids(value));
  });
}
