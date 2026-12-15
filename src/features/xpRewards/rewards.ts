import type { HostedRoom } from "../../net/room.ts";
import { hasCapability, readCapabilities } from "../../sdk/capabilities.ts";
import { errorCode } from "../../sdk/errors.ts";
import { findObject } from "../../sdk/objects.ts";
import { TEXT } from "../../text.ts";
import { readXpStatus, XP_STATUS_UNREAD, type XpStatus } from "./status.ts";

export const XP_KEY_PATTERN = /^[a-z0-9_.-]{1,64}$/;
export const MOST_XP_KEYS = 64;
// the Grant XP component's own default Minimum Seconds, held here per key as the component's counts every key together
export const XP_GRANT_GAP_MS = 1000;
// the name the kit's Unity tool gives the object holding the Grant XP component
export const XP_HOLDER_NAME = "XpRewards";

// what became of a grant: only "sent" reached the app, and whether it pays is the key's rule on altvr.app
export type XpGrant = "sent" | "watching" | "too-soon" | "unnamed";

export interface XpRewards<Key extends string> {
  grant(key: Key): XpGrant;
  canEarn(key: Key): boolean;
  status(): XpStatus;
  // the newest status at each change; the function returned stops it
  onStatus(handler: (status: XpStatus) => void): () => void;
}

export interface XpRewardsOptions<Key extends string> {
  scene: Pick<BS.Scene, "On" | "HostExtension">;
  room: Pick<HostedRoom, "watchOnly">;
  keys: readonly Key[];
  grantKey: (key: Key) => Promise<void>;
  // once a page's life, the first status that says the player is at their weekly XP limit
  onWeeklyLimitReached?: () => void;
  grantGapMs?: number;
  clock?: () => number;
}

// Why the key list can't be named to the app, or null when every key passes the app's own key rule.
export function xpKeysProblem(keys: readonly string[]): string | null {
  if (keys.length === 0) return TEXT.xp.noKeys;
  const bad = keys.find((key) => !XP_KEY_PATTERN.test(key));
  if (bad !== undefined) return TEXT.xp.badKey(bad);
  const named = new Set(keys).size;
  return named > MOST_XP_KEYS ? TEXT.xp.tooManyKeys(named, MOST_XP_KEYS) : null;
}

// The world's XP rewards on this page: names every key to the app, keeps the newest status and sends grants.
export function xpRewards<Key extends string>({
  scene,
  room,
  keys,
  grantKey,
  onWeeklyLimitReached,
  grantGapMs = XP_GRANT_GAP_MS,
  clock = Date.now,
}: XpRewardsOptions<Key>): XpRewards<Key> {
  const problem = xpKeysProblem(keys);
  if (problem) throw new Error(problem);
  const named = new Set<string>(keys);
  const lastSentAt = new Map<Key, number>();
  const watchers = new Set<(status: XpStatus) => void>();
  let current = XP_STATUS_UNREAD;
  let limitTold = false;
  const take = (value: unknown, fromReply: boolean): void => {
    const next = readXpStatus(value);
    // a status event is newer than the reply to the first ask, whichever lands first
    if (!next || (fromReply && current.loaded)) return;
    current = next;
    for (const watcher of watchers) watcher(current);
    if (!current.loaded || !current.xpLimitReached || limitTold) return;
    limitTold = true;
    onWeeklyLimitReached?.();
  };
  scene.On("host-ext", (event) => {
    if (event.detail.command === "xp" && event.detail.evt === "status") take(event.detail.data, false);
  });
  void scene.HostExtension?.("xp", "status", { keys: [...named] }).then((reply) => {
    if (reply.ok) take(reply, true);
    else console.warn(TEXT.xp.statusRefused(reply.error ?? "unknown"));
  });
  return {
    grant(key) {
      if (!named.has(key)) {
        console.warn(TEXT.xp.unnamedKey(key, [...named]));
        return "unnamed";
      }
      if (room.watchOnly) return "watching";
      const now = clock();
      const last = lastSentAt.get(key);
      if (last !== undefined && now - last < grantGapMs) return "too-soon";
      lastSentAt.set(key, now);
      grantKey(key).catch((error: unknown) => console.warn(TEXT.xp.grantFailed(key, errorCode(error))));
      return "sent";
    },
    canEarn: (key) => current.keys[key]?.canEarn === true,
    status: () => current,
    onStatus(handler) {
      watchers.add(handler);
      return () => watchers.delete(handler);
    },
  };
}

export interface XpRewardsWiring {
  holder?: string;
  onWeeklyLimitReached?: () => void;
}

// Finds the scene's Grant XP holder and wires the rewards through it; null, said once, where the app or scene can't grant.
export async function wireXpRewards<Key extends string>(
  scene: BS.Scene,
  room: Pick<HostedRoom, "watchOnly">,
  keys: readonly Key[],
  { holder = XP_HOLDER_NAME, onWeeklyLimitReached }: XpRewardsWiring = {},
): Promise<XpRewards<Key> | null> {
  const problem = xpKeysProblem(keys);
  if (problem) throw new Error(problem);
  if (!hasCapability(readCapabilities(), "xpGrants")) return null;
  const found = await findObject(scene, holder, TEXT.xp.holderPurpose);
  const component = found ? await found.GetComponentAsync(BS.Unity.GrantXP) : null;
  if (found && !component) console.warn(TEXT.xp.noComponent(holder));
  if (!component) return null;
  return xpRewards({ scene, room, keys, grantKey: (key) => component.GrantKey(key), onWeeklyLimitReached });
}
