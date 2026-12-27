import { isCount } from "../math/readers.ts";
import { fromRoomHost } from "../net/owned.ts";
import type { HostedRoom } from "../net/room.ts";
import { wireRequests } from "../net/requests.ts";
import { errorCode } from "../sdk/errors.ts";
import { readTagged, senderOf } from "../sdk/oneShots.ts";
import { watchLocalPresence } from "../sdk/presence.ts";
import { TEXT } from "../text.ts";

// the words the page and unity/Editor/HoldGraph.cs share; a test holds both sides to them
export const HOLD_MESSAGES = {
  offer: "offer",
  tap: "tap",
  press: "press",
  letGo: "letgo",
  begun: "begun",
  ended: "ended",
  held: "held",
} as const;

export interface HoldAction {
  // the trigger zone the player works from; shape it to the room, as a plain distance reaches through walls and floors
  zone: BS.GameObject;
  seconds: number;
}

export interface HoldWorker {
  uid: string;
  // 0 to 1, as this page has followed it
  progress: number;
}

export interface HoldActionOptions<Name extends string> {
  // the one-shot tag this feature's messages travel under
  tag: string;
  // the start of the hold graph's Return IDs, and the object that carries the graph
  graph: string;
  holder: BS.GameObject;
  actions: Readonly<Record<Name, HoldAction>>;
  // whether the world has this to do for the player now; every page asks for itself, and the host again before it completes
  offered(name: Name, uid: string): boolean;
  // the host's: the hold is done, so change the world's own state, after which offered() no longer holds for it
  onDone(name: Name, uid: string): void;
  // on this page, when the action within reach changes: move the bar and its words to it, or put them away
  onOffer?(name: Name | null): void;
  // on every page, when who works on it changes
  onWorkers?(name: Name, workers: readonly HoldWorker[]): void;
  // a press starts it and another stops it, for players who can't keep a button held
  tapInstead?(): boolean;
}

export interface HoldActions<Name extends string> {
  // stops this player's hold, for a hit, a stun or whatever else the world counts as an interruption
  interrupt(): void;
  workers(name: Name): readonly HoldWorker[];
  dispose(): void;
}

// a finished hold as its player's page asks for it; `run` counts up, so one sent again is never carried out twice
interface DoneRequest<Name extends string> {
  name: Name;
  run: number;
}

interface Work<Name extends string> {
  name: Name;
  startedAt: number;
  heardAt: number;
  // it went quiet rather than being let go, so hearing it again carries it on
  lapsed?: boolean;
}

const CHECK_MS = 250;
// repeated while the hold goes on, so a player who joins partway sees it too
const REPEAT_MS = 1000;
const LAPSES_MS = 2500;
// a lost first word and the way over can shorten a hold this much in the host's eyes
const HOST_LEEWAY_MS = 1500;
// a finished hold whose request was lost is still good when it is sent again
const REMEMBERED_MS = 10_000;
// a press reaches the graph as the app's grab and the page as its key, and the later of the two mustn't undo the first
const SAME_PRESS_MS = 300;
// a hold just done isn't offered again before the host has had time to answer
const ANSWER_MS = 3000;

// One hold at a time for this page's player: the graph times it and fills the bar, the host checks and carries it out.
export function wireHoldActions<Name extends string>(
  scene: BS.Scene,
  room: HostedRoom,
  options: HoldActionOptions<Name>,
): HoldActions<Name> {
  const { actions, graph, holder } = options;
  const names = Object.keys(actions) as Name[];
  const workTag = `${options.tag}:work`;
  const answerTag = `${options.tag}:answer`;
  const within: Name[] = [];
  const working = new Map<string, Work<Name>>();
  const finished = new Map<string, Work<Name>>();
  const answeredRuns = new Map<string, number>();
  let offered: Name | null = null;
  let isTap = false;
  let mine: Name | null = null;
  let lastRun = 0;
  let saidAt = 0;
  let changedAt = 0;
  let disposed = false;

  const send = (message: string, data: string | number | boolean): void => {
    void scene
      .SendToVisualScripting(`${graph}:${message}`, data)
      .catch((error: unknown) => console.warn(TEXT.holdActions.graphUnreached(graph, errorCode(error))));
  };
  const isOffered = (name: Name): boolean => {
    const uid = room.me();
    return uid !== undefined && options.offered(name, uid);
  };
  const answeredRun = (): number => answeredRuns.get(room.me() ?? "") ?? 0;
  const workersOn = (name: Name): HoldWorker[] =>
    [...working].flatMap(([uid, work]) =>
      work.name === name ? [{ uid, progress: Math.min(1, (Date.now() - work.startedAt) / (actions[name].seconds * 1000)) }] : [],
    );
  const noteWork = (uid: string, name: Name | null, lapsed = false): void => {
    const before = working.get(uid);
    const now = Date.now();
    if (before?.name === name && before) {
      before.heardAt = now;
      return;
    }
    const past = finished.get(uid);
    const isBack = past?.lapsed === true && past.name === name && now - past.heardAt < REMEMBERED_MS;
    if (before) finished.set(uid, { ...before, heardAt: lapsed ? before.heardAt : now, lapsed });
    if (name === null) working.delete(uid);
    else working.set(uid, { name, startedAt: isBack ? past.startedAt : now, heardAt: now });
    for (const changed of [before?.name, name]) if (changed) options.onWorkers?.(changed, workersOn(changed));
  };
  const sayWork = (name: Name | null): void => {
    mine = name;
    saidAt = Date.now();
    const uid = room.me();
    if (uid) noteWork(uid, name);
    void scene
      .OneShot({ tag: workTag, name })
      .catch((error: unknown) => console.warn(TEXT.holdActions.workUnheard(errorCode(error))));
  };

  // the zone entered last wins, so one press never fills two holds
  const offer = (): void => {
    const isAwaiting = lastRun > answeredRun() && Date.now() - lastRun < ANSWER_MS;
    const next = isAwaiting ? null : ([...within].reverse().find(isOffered) ?? null);
    if (next === offered) return;
    offered = next;
    send(HOLD_MESSAGES.offer, next === null ? 0 : actions[next].seconds);
    options.onOffer?.(next);
  };

  const readName = (value: unknown): Name | null => (names.includes(value as Name) ? (value as Name) : null);
  const requests = wireRequests<DoneRequest<Name>>(scene, room, {
    tag: `${options.tag}:done`,
    read: ({ name: named, run }) => {
      const name = readName(named);
      return name === null || !isCount(run) ? null : { name, run };
    },
    answered: ({ run }) => answeredRun() >= run,
  });
  const heldFor = (uid: string, name: Name): number => {
    const now = Date.now();
    const [active, past] = [working.get(uid), finished.get(uid)];
    if (active?.name === name) return now - active.startedAt;
    return past?.name === name && now - past.heardAt < REMEMBERED_MS ? past.heardAt - past.startedAt : 0;
  };
  const answer = (uid: string, run: number): void => {
    answeredRuns.set(uid, run);
    void scene
      .OneShot({ tag: answerTag, uid, run })
      .catch((error: unknown) => console.warn(TEXT.holdActions.workUnheard(errorCode(error))));
  };
  requests.serve(({ name, run }, by) => {
    const isAgain = (answeredRuns.get(by) ?? 0) >= run;
    if (!isAgain) {
      const isLongEnough = heldFor(by, name) >= actions[name].seconds * 1000 - HOST_LEEWAY_MS;
      if (isLongEnough && options.offered(name, by)) options.onDone(name, by);
      else console.log(TEXT.holdActions.turnedDown(name, room.nameOf(by)));
    }
    answer(by, run);
  });

  const hearGraph = ({ detail }: CustomEvent<string>): void => {
    if (disposed) return;
    changedAt = Date.now();
    if (detail === HOLD_MESSAGES.begun && offered !== null) sayWork(offered);
    else if (detail === HOLD_MESSAGES.ended && mine !== null) sayWork(null);
    else if (detail === HOLD_MESSAGES.held && mine !== null) {
      lastRun = Math.max(lastRun + 1, Date.now());
      requests.send({ name: mine, run: lastRun });
      sayWork(null);
      // the graph has spent this offer, so the next one goes out afresh
      offered = null;
      options.onOffer?.(null);
    }
  };
  holder.On("browser-message", hearGraph);
  const hearWork = ({ detail }: CustomEvent<BS.OneShotDetail>): void => {
    const message = readTagged(detail.data, workTag);
    const sender = message && senderOf(scene, detail.fromId);
    if (sender) noteWork(sender.uid, readName(message.name));
    const answered = fromRoomHost(scene, room, detail, answerTag)?.message;
    if (answered && typeof answered.uid === "string" && isCount(answered.run)) answeredRuns.set(answered.uid, answered.run);
  };
  scene.On("one-shot", hearWork);

  // on a keyboard the app's grab can stay on after its key is up, so the page passes the key itself on
  const isGrabKey = (key: number): boolean => [BS.KeyCode.E, BS.KeyCode.G, BS.KeyCode.H].includes(key);
  const pressKey = ({ detail }: CustomEvent<{ key: number }>): void => {
    if (offered === null || !isGrabKey(detail.key) || Date.now() - changedAt < SAME_PRESS_MS) return;
    if (mine === null) send(HOLD_MESSAGES.press, true);
    else if (isTap) send(HOLD_MESSAGES.letGo, true);
  };
  const releaseKey = ({ detail }: CustomEvent<{ key: number }>): void => {
    // a short press can end before the graph's word that it began is back, so an offer is enough to pass the release on
    if ((mine ?? offered) !== null && !isTap && isGrabKey(detail.key)) send(HOLD_MESSAGES.letGo, true);
  };
  scene.On("key-press", pressKey);
  scene.On("key-release", releaseKey);

  const zones = names.map((name) =>
    watchLocalPresence(actions[name].zone, (isInside) => {
      const at = within.indexOf(name);
      if (at >= 0) within.splice(at, 1);
      if (isInside) within.push(name);
      offer();
    }),
  );
  const checkTimer = setInterval(() => {
    const now = Date.now();
    const wantsTap = options.tapInstead?.() === true;
    if (wantsTap !== isTap) {
      isTap = wantsTap;
      send(HOLD_MESSAGES.tap, isTap);
    }
    offer();
    if (mine !== null && now - saidAt >= REPEAT_MS) sayWork(mine);
    for (const [uid, { heardAt }] of working) if (now - heardAt >= LAPSES_MS) noteWork(uid, null, true);
  }, CHECK_MS);

  return {
    interrupt: () => send(HOLD_MESSAGES.letGo, true),
    workers: workersOn,
    dispose() {
      disposed = true;
      clearInterval(checkTimer);
      for (const zone of zones) zone.stop();
      holder.Off("browser-message", hearGraph);
      scene.Off("one-shot", hearWork);
      scene.Off("key-press", pressKey);
      scene.Off("key-release", releaseKey);
      requests.dispose();
      send(HOLD_MESSAGES.offer, 0);
    },
  };
}
