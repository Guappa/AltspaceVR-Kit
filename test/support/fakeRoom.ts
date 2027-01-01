import {
  type BuildStamp,
  buildBanner,
  guardOwned,
  type HostedRoom,
  type OwnedKey,
  type OwnedWrites,
  type Requests,
  type RoomBuilds,
  type RoomHandover,
  type SnapshotLink,
  type UpdateNotice,
  watchForUpdates,
  wireBuilds,
  wireRequests,
  wireRoom,
  wireSnapshots,
} from "../../src/net/index.ts";
import { createStore, type Store } from "../../src/sdk/index.ts";

// a room of players on a virtual clock; each test file runs in its own process, so taking over globals here reaches no other

interface Timer {
  at: number;
  callback: () => void;
  ms: number;
  repeat: boolean;
  owner: FakePage | null;
  id: number;
  cancelled: boolean;
}

const START = 1_800_000_000_000;
const realSetImmediate = setImmediate;
const clock = { now: START, timers: [] as Timer[], sequence: 0, sessions: 0, current: null as FakePage | null };

function addTimer(callback: () => void, ms: number | undefined, repeat: boolean): Timer {
  const wait = Math.max(0, ms ?? 0);
  const timer = {
    at: clock.now + wait,
    callback,
    ms: Math.max(1, wait),
    repeat,
    owner: clock.current,
    id: clock.sequence++,
    cancelled: false,
  };
  clock.timers.push(timer);
  return timer;
}

const cancel = (timer: unknown): void => {
  if (timer && typeof timer === "object") (timer as Timer).cancelled = true;
};

Date.now = () => clock.now + (clock.current?.skew ?? 0);
performance.now = () => clock.now - START;
globalThis.setTimeout = ((callback: () => void, ms?: number) => addTimer(callback, ms, false)) as unknown as typeof setTimeout;
globalThis.setInterval = ((callback: () => void, ms?: number) => addTimer(callback, ms, true)) as unknown as typeof setInterval;
globalThis.clearTimeout = cancel as typeof clearTimeout;
globalThis.clearInterval = cancel as typeof clearInterval;

export interface LogLine {
  page: string | null;
  at: number;
  line: string;
}

export const logLines: LogLine[] = [];
const record = (line: string): void => {
  logLines.push({ page: clock.current?.label ?? null, at: elapsed(), line });
};
console.log = (...parts: unknown[]) => record(parts.join(" "));
console.warn = (...parts: unknown[]) => record(`WARN ${parts.join(" ")}`);

export const elapsed = (): number => clock.now - START;

export async function flush(): Promise<void> {
  for (let round = 0; round < 30; round += 1) await new Promise((resolve) => realSetImmediate(resolve));
}

export async function runAs<Result>(page: FakePage | null, work: () => Result | Promise<Result>): Promise<Result> {
  const before = clock.current;
  clock.current = page;
  try {
    const result = await work();
    await flush();
    return result;
  } finally {
    clock.current = before;
  }
}

// every timer due within `ms` runs in order, as its own page; a dead page's never run again, a stalled one's wait until it wakes
export async function advance(ms: number): Promise<void> {
  const end = clock.now + ms;
  for (;;) {
    clock.timers = clock.timers.filter((timer) => !timer.cancelled && !timer.owner?.dead);
    let next: Timer | null = null;
    for (const timer of clock.timers) {
      if (timer.owner?.stalled) continue;
      if (!next || timer.at < next.at || (timer.at === next.at && timer.id < next.id)) next = timer;
    }
    if (!next || next.at > end) break;
    clock.now = Math.max(clock.now, next.at);
    if (next.repeat) next.at = clock.now + next.ms;
    else next.cancelled = true;
    const due = next;
    await runAs(due.owner, () => {
      try {
        due.callback();
      } catch (error) {
        record(`THREW ${error instanceof Error ? error.stack : String(error)}`);
      }
    });
  }
  clock.now = end;
}

// ends every room a test opened, so the next test's clock runs nothing of theirs
export function closeRooms(): void {
  for (const timer of clock.timers) if (timer.owner) timer.owner.dead = true;
  clock.timers = [];
}

type Handler = (event: { detail: unknown }) => void;

export interface Member {
  uid: string;
  name: string;
  sessionId: string;
  skew: number;
}

export interface Board {
  coins: number;
  slots: Record<string, number>;
  round: number;
  turnedDown: number;
  snapshotsHeard: number;
}

export interface FakePage {
  uid: string;
  label: string;
  sessionId: string;
  skew: number;
  build: BuildStamp;
  dead: boolean;
  // a headset taken off: the page runs nothing and hears nothing until it wakes, then catches up at once
  stalled: boolean;
  // until then nothing the page sends leaves it and nothing sent to it arrives, while it runs on; then all of it does, in order
  hungUntil: number;
  group: string;
  queued: [string, unknown][];
  // set while the app keeps a cut-off page's writes unanswered until it is back; null when it answers them at once
  unanswered: (() => void)[] | null;
  view: Map<string, Member>;
  // in the loading screen, where the room answers as an empty one does and takes no writes
  loading: boolean;
  // whether the app has handed this page the room's values
  handedOver: boolean;
  loaded: Promise<void>;
  scene: FakeScene;
  game: HostedRoom;
  board: Board;
  store: Store;
  link: SnapshotLink<{ t: number }>;
  requests: Requests<SlotRequest>;
  builds: RoomBuilds;
  handover: RoomHandover;
  owned: OwnedWrites;
  coinsKey: OwnedKey;
  notices: UpdateNotice[];
}

const isPlain = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const under = (path: string, parent: string): boolean => path === parent || path.startsWith(`${parent}.`);

function leavesOf(path: string, value: unknown): [string, unknown][] {
  if (value === undefined) return [];
  if (!isPlain(value)) return [[path, value]];
  return Object.entries(value).flatMap(([key, member]) => leavesOf(`${path}.${key}`, member));
}

type ScenePage = Pick<FakePage, "uid" | "sessionId" | "view" | "dead" | "loading" | "handedOver" | "loaded">;

export class FakeScene {
  private readonly handlers: Record<string, Handler[]> = {};
  private readonly network: Network;
  private readonly page: ScenePage;
  constructor(network: Network, page: ScenePage) {
    this.network = network;
    this.page = page;
  }
  get users(): Record<string, BS.UserData> {
    return Object.fromEntries(
      [...this.page.view.values()].map((member) => [
        member.sessionId,
        { uid: member.uid, id: member.sessionId, name: member.name, isLocal: member.uid === this.page.uid },
      ]),
    );
  }
  get localUser(): BS.UserData | undefined {
    if (this.page.loading) return { uid: this.page.uid, id: "local", name: "", isLocal: true };
    return this.users[this.page.sessionId];
  }
  get spaceStateJson(): BS.SpaceStateMirror {
    const isEmpty = this.network.joining || !this.page.handedOver;
    return { public: isEmpty ? {} : Object.fromEntries(this.network.leaves), protected: {} };
  }
  get match(): BS.Match | null {
    return this.network.match;
  }
  WaitForUnityLoaded(): Promise<void> {
    return this.page.loaded;
  }
  On(event: string, handler: Handler): void {
    this.handlers[event] = [...(this.handlers[event] ?? []), handler];
  }
  Off(event: string, handler: Handler): void {
    this.handlers[event] = (this.handlers[event] ?? []).filter((kept) => kept !== handler);
  }
  emit(event: string, detail: unknown): void {
    if (this.page.dead) return;
    for (const handler of this.handlers[event] ?? []) handler({ detail });
  }
  GetRoomInfo(): Promise<{ ok: true; world: { isOwner: boolean } }> {
    return Promise.resolve({ ok: true, world: { isOwner: this.page.uid === this.network.owner } });
  }
  OneShot(message: Record<string, unknown>): Promise<void> {
    if (!this.page.dead) this.network.oneShot(this.page as FakePage, message);
    return Promise.resolve();
  }
  SpaceStateGet(path: string): Promise<unknown> {
    const error = this.network.readError(path);
    if (error) return Promise.reject({ code: error });
    if (this.page.loading) return Promise.resolve(undefined);
    // a path that only has values under it holds none itself
    return Promise.resolve(this.network.leaves.get(path));
  }
  SpaceStateSet(path: string, value: unknown): Promise<void> {
    const page = this.page as FakePage;
    if (page.loading) return Promise.reject({ code: "rate_limited" });
    const send = (): void => {
      const error = this.network.stateError(page, path);
      if (error) throw { code: error };
      if (!page.dead) this.network.set(page, path, value);
    };
    const delay = this.network.writeDelay(page, path) + hungFor(page);
    if (!delay) {
      try {
        send();
        const { unanswered } = page;
        return unanswered ? new Promise((resolve) => unanswered.push(resolve)) : Promise.resolve();
      } catch (error) {
        return Promise.reject(error);
      }
    }
    return new Promise((resolve, reject) => {
      this.network.deliver(page, delay, () => {
        try {
          send();
          resolve();
        } catch (error) {
          reject(error);
        }
      });
    });
  }
}

const hungFor = (page: FakePage): number => Math.max(0, page.hungUntil - clock.now);

export const asScene = (scene: FakeScene): BS.Scene => scene as unknown as BS.Scene;

export interface Delivery {
  from: FakePage;
  to: FakePage;
  message: Record<string, unknown>;
}

export class Network {
  leaves = new Map<string, unknown>();
  members: Member[] = [];
  pages: FakePage[] = [];
  latency = 40;
  match: BS.Match | null = null;
  liveBuild: BuildStamp;
  handoverTag?: string;
  // a one-shot it turns down never arrives, and the extra wait it gives one arrives that much later
  drops: (delivery: Delivery) => boolean = () => false;
  delays: (delivery: Delivery) => number = () => 0;
  stateDelays: (page: FakePage, path: string) => number = () => 0;
  writeDelay: (page: FakePage, path: string) => number = () => 0;
  stateError: (page: FakePage, path: string) => string | null = () => null;
  readError: (path: string) => string | null = () => null;
  // the app can take a while to say which player a page belongs to
  namesPlayersAfterMs = 0;
  // the app's one snapshot on joining came before the page listened, so only the app's mirror holds the room
  pagesStartLate = false;
  // a page that starts before the room is joined finds the mirror empty, and hears the room with the snapshot
  joining = false;
  writes: { at: number; by: string | undefined; path: string; value: unknown }[] = [];
  oneShots: { from: string; tag: unknown; at: number }[] = [];
  served: string[] = [];
  // the slots whose presses reached a page that ran the game when it heard them
  reachedHost = new Set<string>();
  resets = 0;
  roundOn = false;
  // the world's owner, whose one-shots the app marks fromAdmin
  owner: string | null = null;
  // sets who runs the room in place of the kit's election
  wireHost: ((page: FakePage) => Promise<void>) | null = null;
  constructor(liveBuild: BuildStamp) {
    this.liveBuild = liveBuild;
    globalThis.fetch = (async () => new Response(`${buildBanner(this.liveBuild)}\n(function () {})();\n`)) as typeof fetch;
  }
  livePages(): FakePage[] {
    return this.pages.filter((page) => !page.dead);
  }
  page(uid: string): FakePage {
    const page = this.livePages().find((candidate) => candidate.uid === uid);
    if (!page) throw new Error(`no live page for ${uid}`);
    return page;
  }
  nameOf(uid: string): string {
    return this.members.find((member) => member.uid === uid)?.name ?? `player ${uid}`;
  }
  valueAt(path: string): unknown {
    if (this.leaves.has(path)) return this.leaves.get(path);
    let built: Record<string, unknown> | undefined;
    for (const [leaf, value] of this.leaves) {
      if (!leaf.startsWith(`${path}.`)) continue;
      const keys = leaf.slice(path.length + 1).split(".");
      const last = keys.pop()!;
      built ??= {};
      let node = built;
      for (const key of keys) {
        if (!isPlain(node[key])) node[key] = {};
        node = node[key] as Record<string, unknown>;
      }
      node[last] = value;
    }
    return built;
  }
  set(from: FakePage, path: string, value: unknown): void {
    if (from.group !== "main") {
      from.queued.push([path, value]);
      return;
    }
    this.apply(path, value, from);
  }
  apply(path: string, value: unknown, from: FakePage | null): void {
    this.writes.push({ at: elapsed(), by: from?.uid, path, value });
    const changes: { path: string; value?: unknown; deleted: boolean }[] = [];
    for (const leaf of [...this.leaves.keys()]) {
      if (!under(leaf, path) && !under(path, leaf)) continue;
      this.leaves.delete(leaf);
      changes.push({ path: leaf, deleted: true });
    }
    for (const [leaf, member] of leavesOf(path, value)) {
      this.leaves.set(leaf, member);
      changes.push({ path: leaf, value: member, deleted: false });
    }
    for (const page of this.livePages()) {
      if (page.group !== "main") continue;
      const delay = this.latency + this.stateDelays(page, path);
      for (const change of changes)
        this.deliver(page, delay, () => page.scene.emit("space-state", { full: false, changes: [change] }));
    }
  }
  deliver(page: FakePage, delay: number, work: () => void): void {
    const before = clock.current;
    clock.current = page;
    setTimeout(work, Math.max(delay, hungFor(page)));
    clock.current = before;
  }
  fullSnapshot(page: FakePage): void {
    const changes = [...this.leaves].map(([path, value]) => ({ path, value, deleted: false }));
    this.deliver(page, this.latency, () => {
      page.handedOver = true;
      page.scene.emit("space-state", { full: true, changes });
    });
  }
  oneShot(from: FakePage, message: Record<string, unknown>): void {
    this.oneShots.push({ from: from.uid, tag: message.tag, at: elapsed() });
    for (const to of this.livePages()) {
      if (to.uid === from.uid || to.group !== from.group) continue;
      const delivery = { from, to, message };
      if (this.drops(delivery)) continue;
      const data = JSON.stringify(message);
      this.deliver(to, this.latency + this.delays(delivery) + hungFor(from), () => {
        if (to.game.isHost() && message.tag === REQUEST_TAG) this.reachedHost.add(String(message.slot));
        to.scene.emit("one-shot", { data, fromId: from.sessionId, fromAdmin: from.uid === this.owner });
      });
    }
  }
  announce(event: "user-joined" | "user-left", member: Member): void {
    for (const page of this.livePages()) {
      if (page.uid === member.uid || page.group !== "main") continue;
      this.deliver(page, this.latency, () => {
        if (event === "user-joined") page.view.set(member.uid, member);
        else page.view.delete(member.uid);
        page.scene.emit(event, { uid: member.uid, id: member.sessionId, name: member.name });
      });
    }
  }
}

export const PATHS = {
  host: "game.host",
  alive: "game.alive",
  builds: "game.builds",
  coins: "game.coins",
  slots: "game.slots",
};
export const REQUEST_TAG = "game";
export const SNAPSHOT_TAG = "game-snapshot";
export const START_COINS = 100;
export const SLOT_PRICE = 10;
const SNAPSHOT_MS = 500;
const BEAT_MS = 1000;

export interface SlotRequest {
  slot: string;
  level: number;
}

const readSlotRequest = (message: Record<string, unknown>): SlotRequest | null =>
  typeof message.slot === "string" && Number.isInteger(message.level)
    ? { slot: message.slot, level: message.level as number }
    : null;

// the host raises a slot only one level past what it has, so a press sent again after it was served is turned down
function serveBoard(network: Network, page: FakePage): void {
  const { board, store } = page;
  page.requests.serve((request, by) => {
    const have = board.slots[request.slot] ?? 0;
    if (request.level !== have + 1) {
      board.turnedDown += 1;
      return;
    }
    network.served.push(`${by}:${request.slot}:${request.level}`);
    board.slots[request.slot] = request.level;
    board.coins -= SLOT_PRICE;
    void store.write(`${PATHS.slots}.${request.slot}`, request.level, "Slots");
    void page.owned.write(page.coinsKey, board.coins);
  });
}

async function followBoard(page: FakePage): Promise<void> {
  const { store, game, board } = page;
  board.coins = ((await store.read(PATHS.coins, "Coins")) as number | undefined) ?? START_COINS;
  board.slots = { ...((await store.read(PATHS.slots, "Slots")) as Record<string, number> | undefined) };
  store.watch(PATHS.coins, (value) => {
    if (!game.isHost() && typeof value === "number") board.coins = value;
  });
  store.watch(PATHS.slots, (value) => {
    if (!game.isHost()) board.slots = { ...(value as Record<string, number> | undefined) };
  });
}

// the host sends its game twice a second while a round is on, and beats once a second between rounds
function hostTalks(network: Network, page: FakePage): void {
  let dueAt = 0;
  setInterval(() => {
    if (!page.game.isHost()) return;
    const now = Date.now();
    if (now < dueAt) return;
    dueAt = now + (network.roundOn ? SNAPSHOT_MS : BEAT_MS);
    if (network.roundOn) void page.scene.OneShot({ tag: SNAPSHOT_TAG, snapshot: 1, t: now });
    else page.link.beat({ id: "break", elapsedSeconds: elapsed() / 1000 });
  }, 100);
}

async function boot(network: Network, page: FakePage): Promise<void> {
  const scene = asScene(page.scene);
  const store = createStore(scene);
  store.shared = true;
  page.store = store;
  page.link = wireSnapshots(scene, page.game, {
    tag: SNAPSHOT_TAG,
    read: (message) => (message.snapshot ? { t: Number(message.t) } : null),
  });
  page.link.onSnapshot(() => {
    page.board.snapshotsHeard += 1;
  });
  const answered = (request: SlotRequest): boolean => (page.board.slots[request.slot] ?? 0) >= request.level;
  page.requests = wireRequests(scene, page.game, { tag: REQUEST_TAG, read: readSlotRequest, answered }, { heartbeat: page.link });
  await followBoard(page);
  page.coinsKey = { path: PATHS.coins, feature: "Coins", current: () => page.board.coins };
  page.owned = guardOwned(store, page.game, [page.coinsKey]);
  serveBoard(network, page);
  page.builds = await wireBuilds(store, page.game, { buildsPath: PATHS.builds, build: page.build });
  const resetGame = async (): Promise<void> => {
    network.resets += 1;
    await store.write(PATHS.slots, {}, "Slots");
  };
  if (network.wireHost) await network.wireHost(page);
  else
    page.handover = await wireRoom(scene, store, page.game, page.link, {
      hostPath: PATHS.host,
      handoverTag: network.handoverTag,
      alivePath: PATHS.alive,
      builds: page.builds,
      resetGame,
    });
  watchForUpdates(page.game, page.builds, {
    scriptUrl: "https://example.test/game/script.js",
    onUpdate: (notice) => page.notices.push(notice),
  });
  hostTalks(network, page);
}

function gameOf(network: Network, page: Pick<FakePage, "uid" | "view">): HostedRoom {
  const namedAt = clock.now + network.namesPlayersAfterMs;
  return {
    host: null,
    watchOnly: false,
    me: () => (clock.now >= namedAt ? page.uid : undefined),
    isHost() {
      return this.host !== null && this.host === this.me();
    },
    room: () => new Set(page.view.keys()),
    nameOf: (uid) => network.nameOf(uid),
  };
}

export interface Player {
  uid: string;
  name: string;
  skew?: number;
}

function newMember(player: Player): Member {
  clock.sessions += 1;
  return {
    uid: player.uid,
    name: player.name,
    sessionId: `session-${player.uid}-${clock.sessions}`,
    skew: player.skew ?? 0,
  };
}

function newPage(network: Network, member: Member, build: BuildStamp): FakePage {
  const page = {
    uid: member.uid,
    label: member.name,
    sessionId: member.sessionId,
    skew: member.skew,
    build,
    dead: false,
    stalled: false,
    hungUntil: 0,
    group: "main",
    queued: [],
    unanswered: null,
    view: new Map(),
    loading: false,
    handedOver: true,
    loaded: Promise.resolve(),
    board: { coins: START_COINS, slots: {}, round: 0, turnedDown: 0, snapshotsHeard: 0 },
    notices: [],
  } as unknown as FakePage;
  page.scene = new FakeScene(network, page);
  page.game = gameOf(network, page);
  network.pages.push(page);
  return page;
}

function enterRoom(network: Network, member: Member): Map<string, Member> {
  network.members.push(member);
  network.announce("user-joined", member);
  return new Map(network.members.map((entry) => [entry.uid, entry]));
}

export async function join(network: Network, player: Player, build: BuildStamp): Promise<FakePage> {
  const member = newMember(player);
  const page = newPage(network, member, build);
  page.view = enterRoom(network, member);
  if (!network.pagesStartLate) network.fullSnapshot(page);
  await runAs(page, () => boot(network, page));
  return page;
}

// a page that starts in the loading screen, whose player gets into the room once the world has loaded
export async function startLoading(
  network: Network,
  player: Player,
  build: BuildStamp,
  { loadsMs, valuesAfterMs = 0, neverJoins = false }: { loadsMs: number; valuesAfterMs?: number; neverJoins?: boolean },
): Promise<FakePage> {
  const member = newMember(player);
  const page = newPage(network, member, build);
  Object.assign(page, { loading: true, handedOver: false, group: "loading" });
  page.loaded = new Promise((resolve) => network.deliver(page, loadsMs, resolve));
  if (valuesAfterMs < 0) network.deliver(page, loadsMs + valuesAfterMs, () => network.fullSnapshot(page));
  if (!neverJoins)
    network.deliver(page, loadsMs, () => {
      page.loading = false;
      page.group = "main";
      page.view = enterRoom(network, member);
      page.scene.emit("user-joined", { uid: member.uid, id: member.sessionId, name: member.name });
      if (valuesAfterMs >= 0) setTimeout(() => network.fullSnapshot(page), valuesAfterMs);
    });
  await runAs(page, () => {
    void boot(network, page);
  });
  return page;
}

// the app closes without a goodbye, so the room hears only that the player left
export function crash(network: Network, uid: string): void {
  const page = network.page(uid);
  page.dead = true;
  const member = network.members.find((entry) => entry.uid === uid)!;
  network.members = network.members.filter((entry) => entry.uid !== uid);
  network.announce("user-left", member);
}

export async function leave(network: Network, uid: string): Promise<void> {
  const page = network.page(uid);
  const waits: Promise<unknown>[] = [];
  await runAs(page, () =>
    page.scene.emit("user-leaving", {
      isLastUser: network.members.length === 1,
      waitUntil: (work: Promise<unknown>) => waits.push(work),
    }),
  );
  await runAs(page, () => Promise.all(waits));
  crash(network, uid);
}

// a page whose connection hangs runs on alone; what it sent and what was sent to it arrives late rather than never
export function hang(page: FakePage, ms: number): void {
  page.hungUntil = Math.max(page.hungUntil, clock.now + ms);
}

// a page whose connection drops hears nothing and reaches nobody; its writes wait until it is back
export function cutOff(page: FakePage): void {
  page.group = `alone-${page.uid}`;
}

function answerWaiting(network: Network, page: FakePage): void {
  for (const answer of page.unanswered ?? []) network.deliver(page, network.latency, answer);
  page.unanswered = null;
}

export function reconnect(network: Network, page: FakePage): void {
  page.group = "main";
  for (const [path, value] of page.queued) network.apply(path, value, page);
  page.queued = [];
  answerWaiting(network, page);
  page.view = new Map(network.members.map((entry) => [entry.uid, entry]));
  network.fullSnapshot(page);
}

export const pageRunning = (): FakePage => clock.current!;

// a player who drops out of the room and comes back on the same page, which sees everyone else leave meanwhile
export async function dropOut(network: Network, page: FakePage, { writesWait = false } = {}): Promise<void> {
  const member = network.members.find((entry) => entry.uid === page.uid)!;
  cutOff(page);
  if (writesWait) page.unanswered = [];
  network.members = network.members.filter((entry) => entry !== member);
  network.announce("user-left", member);
  const others = [...page.view.values()].filter((entry) => entry !== member);
  page.view = new Map([[member.uid, member]]);
  for (const { uid, sessionId, name } of others)
    await runAs(page, () => page.scene.emit("user-left", { uid, id: sessionId, name }));
}

export async function comeBack(network: Network, page: FakePage): Promise<void> {
  const others = [...network.members];
  const member: Member = { uid: page.uid, name: page.label, sessionId: page.sessionId, skew: page.skew };
  network.members.push(member);
  network.announce("user-joined", member);
  reconnect(network, page);
  for (const { uid, sessionId, name } of others)
    await runAs(page, () => page.scene.emit("user-joined", { uid, id: sessionId, name }));
}

// the others see the player leave and come back, while the player's own page sees nobody go and may get no fresh copy of the room
export async function slipOut(
  network: Network,
  page: FakePage,
  ms: number,
  { stillConnected = false, writesWait = false, freshCopy = false } = {},
): Promise<void> {
  const member = network.members.find((entry) => entry.uid === page.uid)!;
  if (!stillConnected) cutOff(page);
  if (writesWait) page.unanswered = [];
  network.members = network.members.filter((entry) => entry !== member);
  network.announce("user-left", member);
  await advance(ms);
  network.members.push(member);
  network.announce("user-joined", member);
  page.group = "main";
  for (const [path, value] of page.queued) network.apply(path, value, page);
  page.queued = [];
  answerWaiting(network, page);
  if (freshCopy) network.fullSnapshot(page);
}

export const hostsSeen = (network: Network): (string | null)[] => network.livePages().map((page) => page.game.host);

export const linesSince = (from: number, ...parts: string[]): LogLine[] =>
  logLines.filter((entry) => entry.at >= from && parts.every((part) => entry.line.includes(part)));
