import { isCount } from "../math/readers.ts";
import { wireHostNotices } from "../net/hostNotices.ts";
import type { HostedRoom } from "../net/room.ts";
import type { Store } from "../sdk/store.ts";
import { TEXT } from "../text.ts";

// the words the page and unity/Editor/Followers.cs share; a test holds both sides to them
export const FOLLOWER_WORDS = {
  keyStart: "followers.",
  only: "only ",
  except: "except ",
  place: "place ",
  reached: "reached:",
} as const;

// the nearest in sight of these players, the nearest of everyone but these, or a place counted in the scene's own list
export type FollowOrder = { only: readonly string[] } | { except: readonly string[] } | { place: number };
export type FollowerReached = { uid: string } | { place: number };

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
  dispose(): void;
}

interface ReachedNotice<Name extends string> {
  name: Name;
  // the order it was walking under, so one overtaken by a newer order no longer counts
  order: string;
  reached: string;
}

const FEATURE = "Followers";

function orderText(order: FollowOrder | null): string {
  if (order === null) return "";
  if ("place" in order) return `${FOLLOWER_WORDS.place}${order.place}`;
  if ("only" in order) return `${FOLLOWER_WORDS.only}${order.only.join(" ")}`;
  return `${FOLLOWER_WORDS.except}${order.except.join(" ")}`;
}

const readReached = (text: string): FollowerReached =>
  text.startsWith(FOLLOWER_WORDS.place) ? { place: Number(text.slice(FOLLOWER_WORDS.place.length)) } : { uid: text };

// Orders for characters the scene's follower graph walks: the host gives them, and hears what each one reached.
export function wireFollowers<Name extends string>(
  scene: BS.Scene,
  store: Store,
  room: HostedRoom,
  { tag, followers, onReached }: FollowersOptions<Name>,
): Followers<Name> {
  const names = Object.keys(followers) as Name[];
  const orders = new Map<Name, string>();
  let disposed = false;
  const notices = wireHostNotices<ReachedNotice<Name>>(scene, room, {
    tag,
    read({ name, order, reached }) {
      const isWhole = names.includes(name as Name) && typeof order === "string" && typeof reached === "string";
      return isWhole ? { name: name as Name, order, reached } : null;
    },
    heard({ name, order, reached }) {
      if (orders.get(name) === order) onReached(name, readReached(reached));
    },
  });
  const listeners = names.map((name) => {
    store.watch(FOLLOWER_WORDS.keyStart + name, (value) => {
      orders.set(name, typeof value === "string" ? value : "");
    });
    const hear = ({ detail }: CustomEvent<string>): void => {
      if (!detail.startsWith(FOLLOWER_WORDS.reached)) return;
      notices.tell({ name, order: orders.get(name) ?? "", reached: detail.slice(FOLLOWER_WORDS.reached.length) });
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
      if (order !== null && "place" in order && !isCount(order.place)) {
        console.warn(TEXT.followers.badPlace(name));
        return false;
      }
      const text = orderText(order);
      orders.set(name, text);
      void store.write(FOLLOWER_WORDS.keyStart + name, text, FEATURE, () => room.isHost());
      return true;
    },
    dispose() {
      disposed = true;
      for (const stop of listeners) stop();
      notices.dispose();
    },
  };
}
