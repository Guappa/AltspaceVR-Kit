import { errorCode } from "../sdk/errors.ts";
import { readTagged, senderOf } from "../sdk/oneShots.ts";
import { ownsWorld } from "../sdk/roles.ts";
import { sameStoredValue } from "../sdk/store.ts";
import { TEXT } from "../text.ts";
import type { HostedRoom, HostHeartbeat } from "./room.ts";

// `fromAdmin` is the one-shot's word that the world's owner sent it; on the host's own page, whether it owns the world for a channel that asks (`needsAdmin` or `ownership`), null for any other
type RequestHandler<Request> = (request: Request, by: string, fromAdmin: boolean | null) => void;

export interface Requests<Request> {
  send(request: Request): void;
  serve(handler: RequestHandler<Request>): void;
  dispose(): void;
}

export interface RequestChannel<Request> {
  tag: string;
  read(message: Record<string, unknown>): Request | null;
  // whether the state the request asks for has appeared, so it needs sending no more
  answered(request: Request): boolean;
  // a press leaving the queue, answered or not: its state appeared, the host turned it down, or it is too old to send
  dropped?(request: Request): void;
  // the host serves its own presses only once the app says whether it owns the world, as the channel's handler decides by it
  needsAdmin?: boolean;
  // the answer the channel's feature acts on, so the feature and its queue never disagree on who owns the world
  ownership?: Promise<boolean>;
}

export interface RequestPacing {
  confirmWithinSeconds?: number;
  resendsToSameHost?: number;
  requestsPerSecond?: number;
  // the host's heartbeat, so a new host gets only the presses its predecessor may not have heard
  heartbeat?: HostHeartbeat;
}

// a one-shot can be lost, so a press whose state hasn't appeared by then goes to the same host again
export const CONFIRM_WITHIN_SECONDS = 2;
// a press the host turned down never shows its state, so the same host is asked only this many more times
export const RESENDS_TO_SAME_HOST = 2;
// more distinct presses than a hand makes, so only a page that bypasses the queue's own pacing reaches it
export const REQUESTS_PER_SECOND = 8;
// a one-shot arrives well within this, so a press sent this long before the host was last heard from reached them
const IN_FLIGHT_MS = 1000;
const HOST_CHECK_MS = 500;
// a press this old is past sending again, whoever runs the game by then
export const PRESS_KEPT_MS = 30_000;
const SECOND_MS = 1000;

interface Pressed<Request> {
  request: Request;
  pressId: string;
  pressedAt: number;
  sentTo: string | null;
  sentAt: number;
  resends: number;
}

// who runs the space (owner, staff, group moderators) by the player's own app, which can fake it: fit to decide what to show
export function isSpaceAdmin(users: Record<string, BS.UserData | undefined>, uid: string): boolean {
  return Object.values(users).some((user) => user?.uid === uid && user.isSpaceAdmin === true);
}

interface SeenPress {
  at: number;
  request: object;
  repeats: number;
}

// Counts each sender's new presses over the last second; the same press again (a resend, served or turned down) is free.
function capPerSender(
  game: HostedRoom,
  perSecond: number,
  rememberMs: number,
  freeRepeats: number,
): (uid: string, pressId: unknown, request: object, now: number) => boolean {
  const senders = new Map<string, { seen: Map<string, SeenPress>; counted: number[]; lastAt: number }>();
  const warned = new Set<string>();
  return (uid, pressId, request, now) => {
    // a sender quiet this long holds nothing still counted, which is all a player who left leaves behind
    for (const [known, kept] of senders) {
      if (now - kept.lastAt < rememberMs) continue;
      senders.delete(known);
      warned.delete(known);
    }
    const sender = senders.get(uid) ?? { seen: new Map<string, SeenPress>(), counted: [], lastAt: now };
    sender.lastAt = now;
    senders.set(uid, sender);
    for (const [press, first] of sender.seen) if (now - first.at >= rememberMs) sender.seen.delete(press);
    // a message that names no press of the queue's own counts as a new one every time
    const press = typeof pressId === "string" ? pressId : null;
    // a resend carries the press it repeats, so an id reused for another request is a new press
    const firstSeen = press === null ? undefined : sender.seen.get(press);
    const repeat = firstSeen !== undefined && sameStoredValue(firstSeen.request, request);
    // a page repeats a press only as often as it resends, so more repeats under one id are a flood and count as presses
    if (repeat && firstSeen.repeats < freeRepeats) {
      firstSeen.repeats += 1;
      return true;
    }
    sender.counted = sender.counted.filter((at) => now - at < SECOND_MS);
    if (sender.counted.length < perSecond) {
      sender.counted.push(now);
      if (press !== null && !repeat) sender.seen.set(press, { at: now, request, repeats: 0 });
      return true;
    }
    if (!warned.has(uid)) {
      warned.add(uid);
      console.warn(TEXT.requests.tooMany(game.nameOf(uid), uid, perSecond));
    }
    return false;
  };
}

// Each press names the state it wants, so one sent again after the host did act on it is turned down as a duplicate.
export function wireRequests<Request extends object>(
  scene: BS.Scene,
  game: HostedRoom,
  channel: RequestChannel<Request>,
  {
    confirmWithinSeconds = CONFIRM_WITHIN_SECONDS,
    resendsToSameHost = RESENDS_TO_SAME_HOST,
    requestsPerSecond = REQUESTS_PER_SECOND,
    heartbeat,
  }: RequestPacing = {},
): Requests<Request> {
  let disposed = false;
  let handler: RequestHandler<Request> | null = null;
  let pressed: Pressed<Request>[] = [];
  // the count restarts when a page reloads, so each load's ids carry when it loaded
  const loadId = Date.now().toString(36);
  let pressCount = 0;
  let firstSends: number[] = [];
  let askedHost = game.host;
  let lastHeard = Date.now();
  // null until the app answers; an admin channel's own presses wait in the queue for it, so the owner's are never served as anyone's
  let ownsHere: boolean | null = null;
  // a channel that asks neither leaves the host's own press for the world's handler to judge, so it goes unvouched and unheld
  const asksOwnership = channel.needsAdmin === true || channel.ownership !== undefined;
  const hostPressReady = (): boolean => !channel.needsAdmin || ownsHere !== null;
  const hostPressFromAdmin = (): boolean | null => (asksOwnership ? (ownsHere ?? false) : null);
  // a press goes at most this long after it was first sent, so the host remembers it that long to know its resends
  const resendHorizonMs = (confirmWithinSeconds * (resendsToSameHost + 1) + 1) * 1000;
  const settleOwnership = (owns: boolean): void => {
    if (disposed) return;
    ownsHere = owns;
    if (!game.isHost()) return;
    // a host change since the last tick drops the presses the old host turned down before these are served
    catchUpHost(Date.now());
    serveQueuedHere();
  };
  // the lookup can outlast a held press, which is better served as anyone's than dropped unanswered
  const ownershipDeadline = channel.needsAdmin
    ? setTimeout(() => {
        console.warn(TEXT.requests.ownershipSlow(PRESS_KEPT_MS / SECOND_MS));
        settleOwnership(false);
      }, PRESS_KEPT_MS - HOST_CHECK_MS)
    : null;
  if (asksOwnership)
    void (channel.ownership ?? ownsWorld(scene)).then((owns) => {
      if (ownershipDeadline !== null) clearTimeout(ownershipDeadline);
      settleOwnership(owns);
    });
  const withinCap = capPerSender(game, requestsPerSecond, resendHorizonMs, resendsToSameHost);
  const hear = (event: CustomEvent<BS.OneShotDetail>): void => {
    if (!game.isHost() || !handler) return;
    const message = readTagged(event.detail.data, channel.tag);
    const request = message ? channel.read(message) : null;
    const sender = senderOf(scene, event.detail.fromId);
    if (request && sender && withinCap(sender.uid, message?.pressId, request, Date.now()))
      handler(request, sender.uid, event.detail.fromAdmin === true);
  };
  scene.On("one-shot", hear);
  const deliver = (entry: Pressed<Request>, host: string): void => {
    entry.sentTo = host;
    entry.sentAt = Date.now();
    scene
      .OneShot({ ...entry.request, tag: channel.tag, pressId: entry.pressId })
      .catch((error: unknown) => console.warn(TEXT.requests.hostUnreachable(errorCode(error))));
  };
  // the queue paces its own first sends to the host's cap, so presses held through a silence never trip it at once
  const deliverPaced = (entry: Pressed<Request>, host: string, now: number): void => {
    firstSends = firstSends.filter((at) => now - at < SECOND_MS);
    if (firstSends.length >= requestsPerSecond) return;
    firstSends.push(now);
    entry.resends = 0;
    deliver(entry, host);
  };
  const letGo = (keep: (entry: Pressed<Request>) => boolean): void => {
    const dropped = pressed.filter((entry) => !keep(entry));
    pressed = pressed.filter(keep);
    for (const entry of dropped) channel.dropped?.(entry.request);
  };
  const handleHere = (request: Request): void => {
    const me = game.me();
    if (me && handler) handler(request, me, hostPressFromAdmin());
  };
  const stillWanted =
    (now: number) =>
    (entry: Pressed<Request>): boolean =>
      !game.watchOnly && now - entry.pressedAt < PRESS_KEPT_MS && !channel.answered(entry.request);
  const serveQueuedHere = (): void => {
    letGo(stillWanted(Date.now()));
    for (const entry of pressed) handleHere(entry.request);
    letGo(() => false);
  };
  const send = (request: Request): void => {
    if (disposed) return;
    if (game.watchOnly) {
      console.warn(TEXT.requests.watchOnly);
      return;
    }
    if (game.isHost() && hostPressReady()) {
      handleHere(request);
      return;
    }
    const now = Date.now();
    pressCount += 1;
    const entry: Pressed<Request> = {
      request,
      pressId: `${loadId}.${pressCount}`,
      pressedAt: now,
      sentTo: null,
      sentAt: 0,
      resends: 0,
    };
    letGo((kept) => now - kept.pressedAt < PRESS_KEPT_MS);
    pressed = [...pressed, entry];
    if (game.isHost()) return;
    if (game.host === null) console.warn(TEXT.requests.choosingHost);
    else deliverPaced(entry, game.host, now);
  };
  // a new host gets the presses made since a little before the old one was last heard, never ones it long since turned down
  const followHostChange = (): void => {
    const before = lastHeard - IN_FLIGHT_MS;
    letGo((entry) => entry.sentTo === null || entry.pressedAt >= before);
    for (const entry of pressed) entry.sentTo = null;
  };
  const catchUpHost = (now: number): void => {
    letGo(stillWanted(now));
    const host = game.host;
    if (host !== askedHost) {
      askedHost = host;
      followHostChange();
    } else if (host !== null) lastHeard = heartbeat ? heartbeat.heardAt() : now;
  };
  const recheck = setInterval(() => {
    const now = Date.now();
    catchUpHost(now);
    const host = game.host;
    if (host === null) return;
    if (game.isHost()) {
      if (hostPressReady()) serveQueuedHere();
      return;
    }
    for (const entry of pressed) {
      if (entry.sentTo !== host) deliverPaced(entry, host, now);
      else if (now - entry.sentAt >= confirmWithinSeconds * 1000 && entry.resends < resendsToSameHost) {
        entry.resends += 1;
        console.log(TEXT.requests.resent(confirmWithinSeconds));
        deliver(entry, host);
      }
    }
  }, HOST_CHECK_MS);
  return {
    send,
    serve(next) {
      if (disposed) return;
      handler = next;
    },
    dispose() {
      disposed = true;
      handler = null;
      pressed = [];
      clearInterval(recheck);
      if (ownershipDeadline !== null) clearTimeout(ownershipDeadline);
      scene.Off("one-shot", hear);
    },
  };
}
