import type { Vec3 } from "../math/geometry.ts";
import { isCount, isNumber } from "../math/readers.ts";
import { wireHostNotices } from "../net/hostNotices.ts";
import { guardOwned, hostTenure, type OwnedKey } from "../net/owned.ts";
import type { HostedRoom } from "../net/room.ts";
import type { Store } from "../sdk/store.ts";
import { TEXT } from "../text.ts";

// the words the page and unity/Editor/Followers.cs share; a test holds both sides to them
export const FOLLOWER_WORDS = {
  keyStart: "followers.",
  only: "only ",
  except: "except ",
  place: "place ",
  spot: "spot ",
  stand: "stand ",
  reached: "reached:",
  under: "|",
} as const;

// the nearest in sight of these players, the nearest of everyone but these, a place counted in the scene's own list, a point
// to walk to, or a point to be at once without walking
export type FollowOrder =
  { only: readonly string[] } | { except: readonly string[] } | { place: number } | { spot: Vec3 } | { stand: Vec3 };
export type FollowerReached = { uid: string } | Exclude<FollowOrder, { only: unknown } | { except: unknown }>;

export interface FollowersOptions<Name extends string> {
  tag: string;
  // the scene objects that carry the follower graph, by the name after "followers." in their Key variable
  followers: Readonly<Record<Name, BS.GameObject>>;
  // the host's, once each time one gets to its target: what that means, and the next order, are the world's
  onReached(name: Name, reached: FollowerReached): void;
}

export interface Followers<Name extends string> {
  // the host's own; null lets it rest. False when nothing was sent
  order(name: Name, order: FollowOrder | null): boolean;
  // the order it is under, as this page last knew it
  orderOf(name: Name): FollowOrder | null;
  dispose(): void;
}

interface ReachedNotice<Name extends string> {
  name: Name;
  // the order it was walking under, so one overtaken by a newer order no longer counts
  order: string;
  reached: string;
}

const FEATURE = "Followers";
const TENURE_CHECK_MS = 500;

const pointText = ({ x, y, z }: Vec3): string => [x, y, z].map((metres) => Number(metres.toFixed(2)) + 0).join(" ");

export function orderText(order: FollowOrder | null): string {
  if (order === null) return "";
  if ("place" in order) return `${FOLLOWER_WORDS.place}${order.place}`;
  if ("spot" in order) return FOLLOWER_WORDS.spot + pointText(order.spot);
  if ("stand" in order) return FOLLOWER_WORDS.stand + pointText(order.stand);
  if ("only" in order) return `${FOLLOWER_WORDS.only}${order.only.join(" ")}`;
  return `${FOLLOWER_WORDS.except}${order.except.join(" ")}`;
}

function readTarget(text: string): Exclude<FollowerReached, { uid: string }> | null {
  const [word = "", ...numbers] = text.split(" ");
  const [x = NaN, y = NaN, z = NaN] = numbers.map(Number);
  if (`${word} ` === FOLLOWER_WORDS.place) return isCount(x) ? { place: x } : null;
  if (![x, y, z].every(isNumber)) return null;
  if (`${word} ` === FOLLOWER_WORDS.spot) return { spot: { x, y, z } };
  return `${word} ` === FOLLOWER_WORDS.stand ? { stand: { x, y, z } } : null;
}

const readReached = (text: string): FollowerReached => readTarget(text) ?? { uid: text };

function readOrder(text: string): FollowOrder | null {
  const uidsAfter = (word: string): string[] => text.slice(word.length).split(" ").filter(Boolean);
  if (text.startsWith(FOLLOWER_WORDS.only)) return { only: uidsAfter(FOLLOWER_WORDS.only) };
  if (text.startsWith(FOLLOWER_WORDS.except)) return { except: uidsAfter(FOLLOWER_WORDS.except) };
  return readTarget(text);
}

function orderProblem(name: string, order: FollowOrder | null): string | null {
  if (order === null) return null;
  if ("place" in order) return isCount(order.place) ? null : TEXT.followers.badPlace(name);
  const point = "spot" in order ? order.spot : "stand" in order ? order.stand : null;
  return point === null || [point.x, point.y, point.z].every(isNumber) ? null : TEXT.followers.badSpot(name);
}

// Orders for characters the scene's follower graph walks: the host gives them, and hears what each one reached.
export function wireFollowers<Name extends string>(
  scene: BS.Scene,
  store: Store,
  room: HostedRoom,
  { tag, followers, onReached }: FollowersOptions<Name>,
): Followers<Name> {
  const names = Object.keys(followers) as Name[];
  const orders = new Map<Name, string>();
  // who last told of an arrival: the player who takes over a character standing at its target tells of it once more
  const arrivals = new Map<Name, { by: string; order: string; reached: string }>();
  const tenure = hostTenure(room);
  const tenureTimer = setInterval(tenure.mark, TENURE_CHECK_MS);
  const keyOf = (name: Name): OwnedKey => ({
    path: FOLLOWER_WORDS.keyStart + name,
    feature: FEATURE,
    current: () => orders.get(name) ?? "",
    // the outgoing host's last order can land just after the handover
    adopts(value) {
      if (typeof value !== "string" || !tenure.justTookOver()) return false;
      orders.set(name, value);
      return true;
    },
  });
  const keys = Object.fromEntries(names.map((name) => [name, keyOf(name)])) as Record<Name, OwnedKey>;
  const owned = guardOwned(store, room, Object.values(keys));
  let disposed = false;
  const notices = wireHostNotices<ReachedNotice<Name>>(scene, room, {
    tag,
    read({ name, order, reached }) {
      const isWhole = names.includes(name as Name) && typeof order === "string" && typeof reached === "string";
      return isWhole ? { name: name as Name, order, reached } : null;
    },
    heard({ name, order, reached }, by) {
      const last = arrivals.get(name);
      const isTakenOver = last !== undefined && last.by !== by && last.order === order && last.reached === reached;
      arrivals.set(name, { by, order, reached });
      if (!isTakenOver && orders.get(name) === order) onReached(name, readReached(reached));
    },
  });
  const listeners = names.map((name) => {
    store.watch(keys[name].path, (value, live) => {
      // the host's own writes come back late, perhaps behind a newer order
      if (!room.isHost() || !live) orders.set(name, typeof value === "string" ? value : "");
    });
    const hear = ({ detail }: CustomEvent<string>): void => {
      if (!detail.startsWith(FOLLOWER_WORDS.reached)) return;
      const [reached = "", order = ""] = detail.slice(FOLLOWER_WORDS.reached.length).split(FOLLOWER_WORDS.under);
      notices.tell({ name, order, reached });
    };
    followers[name].On("browser-message", hear);
    return () => followers[name].Off("browser-message", hear);
  });
  return {
    order(name, order) {
      if (disposed) return false;
      if (!room.isHost()) {
        console.warn(TEXT.followers.notHost(name));
        return false;
      }
      const problem = orderProblem(name, order);
      if (problem !== null) {
        console.warn(problem);
        return false;
      }
      const text = orderText(order);
      orders.set(name, text);
      void owned.write(keys[name], text);
      return true;
    },
    orderOf: (name) => readOrder(orders.get(name) ?? ""),
    dispose() {
      disposed = true;
      clearInterval(tenureTimer);
      owned.dispose();
      for (const stop of listeners) stop();
      notices.dispose();
    },
  };
}
