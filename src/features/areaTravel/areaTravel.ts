import type { Vec3 } from "../../math/geometry.ts";
import { isNumber } from "../../math/readers.ts";
import { untilInRoom } from "../../net/arrival.ts";
import { fromRoomHost, guardOwned, hostTenure, type OwnedKey } from "../../net/owned.ts";
import { type HostedRoom, ROOM_SETTLE_MS } from "../../net/room.ts";
import { toVector3 } from "../../sdk/bsValues.ts";
import { type Capability, readCapabilities } from "../../sdk/capabilities.ts";
import { errorCode } from "../../sdk/errors.ts";
import { localPlayer } from "../../sdk/localPlayer.ts";
import { watchLocalPresence } from "../../sdk/presence.ts";
import { spawnPoint } from "../../sdk/spawnPoint.ts";
import type { Store } from "../../sdk/store.ts";
import { TEXT } from "../../text.ts";
import type { TravelVeil, VeilLook } from "../travelVeil.ts";
import { type SceneryArea, wireAreaScenery } from "./areaScenery.ts";
import { carries, type Decided, decidedTravel, doorwayTravel, sameDecision, stateOnly, type TravelDecision } from "./host.ts";
import {
  outranks,
  readTravelRecord,
  readTravelWord,
  restingTravel,
  type TravelRecord,
  type TravelWord,
  type WordPlace,
} from "./record.ts";

export type { TravelDecision } from "./host.ts";

export interface TravelArea extends SceneryArea {
  arrival: { point: Vec3; yaw: number };
  // the veil's colours on the way into this area; a carry here plays behind `veil` only when both are given
  veil?: VeilLook;
}

export interface AreaTravelOptions<Area extends string> {
  // the space-state key of the room's current-area record
  path: string;
  // the one-shot tag the host's decisions travel under, as `${tag}:host`
  tag: string;
  areas: Readonly<Record<Area, TravelArea>>;
  // the area a room starts in, whose arrival the world's altvr.app spawn matches
  initial: NoInfer<Area>;
  // a walk-through zone that carries this page's player to the current area on entry while the host holds it open
  doorway?: BS.GameObject;
  veil?: TravelVeil;
  settleMs?: number;
}

export interface AreaTravelView<Area extends string> {
  area: Area;
  // where this page's own player stands, null between areas
  standing: Area | null;
  doorwayOpen: boolean;
  decision: number;
}

export interface AreaTravel<Area extends string> {
  // the host decides; on any other page, or a watch-only one, it returns false and changes nothing
  decide(area: Area, decision?: TravelDecision): boolean;
  openDoorway(open: boolean): boolean;
  view(): AreaTravelView<Area>;
  // await it before the world itself moves this page's player to an area, whatever area the room is in
  ready(area: Area): Promise<void>;
  dispose(): void;
}

const FEATURE = "Area travel";
const MOVE_CAPABILITIES: readonly Capability[] = ["teleport", "spawnPoint"];
// players' clocks disagree a little, so a reset this close before joining still counts as one made after
const RESET_CLOCK_LEEWAY_MS = 60_000;
const CHECK_MS = 1000;
// a one-shot can be lost, so the host repeats its latest word for a while; a page carries once per decision whatever it hears
const REPEAT_EVERY_MS = 2000;
const REPEAT_FOR_MS = 10_000;
// the host says its current state this often, so a page that missed every repeat of a change still catches up
const HEARTBEAT_MS = 3000;

function travelOptionsProblems<Area extends string>(options: AreaTravelOptions<Area>): string[] {
  const problems = TEXT.areaTravel.problems;
  const found: string[] = [];
  if (!options.path) found.push(problems.noPath);
  if (!options.tag) found.push(problems.noTag);
  const entries = Object.entries<TravelArea>(options.areas);
  const names = entries.map(([area]) => area);
  if (entries.length === 0) found.push(problems.noAreas);
  else if (!names.includes(options.initial)) found.push(problems.unknownInitial(options.initial, names));
  else if (options.areas[options.initial].onDemand) found.push(problems.initialOnDemand(options.initial));
  for (const [area, { arrival, zone }] of entries) {
    const { point, yaw } = arrival;
    if (![point.x, point.y, point.z, yaw].every(isNumber)) found.push(problems.badArrival(area));
    if (!zone) found.push(problems.noZone(area));
  }
  if (options.settleMs !== undefined && !(isNumber(options.settleMs) && options.settleMs >= 0))
    found.push(problems.badSettle(options.settleMs));
  return found;
}

function missingMoves(): string[] {
  return readCapabilities()
    .missing.filter(({ capability }) => MOVE_CAPABILITIES.includes(capability))
    .flatMap(({ members }) => members);
}

// Follows the room's current area, decided by the host: the spawn point moves with it, and this page's player is carried when the moment says so.
export async function wireAreaTravel<Area extends string>(
  scene: BS.Scene,
  store: Store,
  room: HostedRoom,
  options: AreaTravelOptions<Area>,
): Promise<AreaTravel<Area>> {
  const problems = travelOptionsProblems(options);
  if (problems.length > 0) throw new Error(TEXT.areaTravel.badOptions(problems));
  await untilInRoom(scene, store);
  const names = new Set(Object.keys(options.areas) as Area[]);
  const hostTag = `${options.tag}:host`;
  const joinedAt = Date.now();
  const missing = missingMoves();
  const canMove = missing.length === 0;
  if (!canMove) console.warn(TEXT.areaTravel.cannotMove(missing));
  const spawn = spawnPoint(scene);

  let record = restingTravel(options.initial);
  // the session of the host whose word set the record's decision, null when the record came from space state
  let decider: string | null = null;
  const current = (): Decided => ({ host: decider, record });
  // a reset in the record read on loading is history, not a call to move
  let loaded = current();
  let weighed: Decided | null = null;
  // the page's monotonic clock seeds its counters, so a rewiring on the same page orders above everything the earlier one said
  const counterBase = Math.floor(performance.now());
  // only this page counts its own decisions, so no record or other host can move or exhaust the count
  let decisions = counterBase;
  let settled = false;
  let joined = false;
  const tenure = hostTenure(room);
  let disposed = false;
  const scenery = wireAreaScenery(scene, options.areas);
  scenery.setRespawnArea(options.initial);

  let spawnMissed = false;
  let spawnMoves = 0;
  const moveSpawn = async (area: Area): Promise<void> => {
    const { arrival, onDemand } = options.areas[area];
    // a respawn comes without warning, so the spawn point never moves to a floor that isn't there yet
    if (onDemand) await scenery.readyRespawn(area);
    if (onDemand && (disposed || record.area !== area)) return;
    await spawn.set(arrival.point, arrival.yaw);
    if (record.area === area) scenery.setRespawnArea(area);
  };
  const placeSpawn = (area: Area): void => {
    if (!canMove) return;
    spawnMissed = false;
    spawnMoves += 1;
    const move = spawnMoves;
    void moveSpawn(area).catch((error: unknown) => {
      if (disposed || move !== spawnMoves) return;
      spawnMissed = true;
      console.warn(TEXT.areaTravel.spawnFailed(area, errorCode(error)));
    });
  };

  // the carry waiting for an area to load, which later calls for the same one join, so its end moves the player once
  let waitingCarry: { area: Area; decided: Decided; wantedBy: (() => boolean)[] } | null = null;
  const carryTo = (area: Area, stillWanted = (): boolean => true): void => {
    const { arrival, veil: look, onDemand } = options.areas[area];
    const decided = current();
    // the veil can hold a move a while, so it runs only if the decision it serves is still the latest
    const due = (): boolean => mayMove() && sameDecision(current(), decided) && record.area === area;
    const move = async (): Promise<void> => {
      if (!due() || scenery.standing() === null) return;
      await scenery.ready(area);
      if (due()) await scene.TeleportTo(toVector3(arrival.point), arrival.yaw, true);
    };
    const carry = (): Promise<unknown> => (options.veil && look ? options.veil.carry(look, move) : move());
    // a download can take a while, so it ends before the view closes; a failed one has said so itself
    const carryOnceLoaded = async (): Promise<void> => {
      if (waitingCarry?.area === area && sameDecision(waitingCarry.decided, decided)) {
        waitingCarry.wantedBy.push(stillWanted);
        return;
      }
      const waiting = { area, decided, wantedBy: [stillWanted] };
      waitingCarry = waiting;
      const isReady = await scenery.ready(area).then(
        () => true,
        () => false,
      );
      if (waitingCarry === waiting) waitingCarry = null;
      if (isReady && due() && waiting.wantedBy.some((isWanted) => isWanted())) await carry();
    };
    void (onDemand ? carryOnceLoaded() : carry()).catch((error: unknown) =>
      console.warn(TEXT.areaTravel.moveFailed(area, errorCode(error))),
    );
  };

  const mayMove = (): boolean => !disposed && settled && canMove && !room.watchOnly;

  const take = (next: TravelRecord<Area>, host: string | null): void => {
    if (disposed) return;
    const moved = next.area !== record.area;
    record = next;
    decider = host;
    if (moved || spawnMissed) placeSpawn(next.area);
  };

  // a reset is as fresh as its decision and believed only from a host word; only a joiner compares clocks, since the reset may predate its join
  const resetNewer = (joining: boolean): boolean =>
    wordAccepted &&
    record.resetAt > 0 &&
    (!joining || (!sameDecision(current(), loaded) && record.resetAt > joinedAt - RESET_CLOCK_LEEWAY_MS));

  const weigh = (): void => {
    if (!mayMove()) return;
    const joining = !joined;
    joined = true;
    const already = weighed !== null && sameDecision(weighed, current());
    const carry = carries(record, { standing: scenery.standing(), weighed: already, joining, resetNewer: resetNewer(joining) });
    weighed = current();
    if (carry) carryTo(record.area);
  };

  // the outgoing host's last record can land just after the handover; only a host that heard no host word has nothing better to start from
  const adoptsPredecessor = (value: unknown): boolean => {
    if (!tenure.justTookOver() || wordAccepted) return false;
    const stored = readTravelRecord(value, names);
    if (stored === null) return false;
    take({ ...record, area: stored.area, doorwayOpen: stored.doorwayOpen }, null);
    if (hosting) announceState();
    return true;
  };
  const key: OwnedKey = { path: options.path, feature: FEATURE, current: () => record, adopts: adoptsPredecessor };
  const owned = guardOwned(store, room, [key]);

  let repeatUntil = 0;
  // the host repeats its own word, never the record, which can be a stranger's write adopted just after a handover
  let told: TravelWord<Area> | null = null;
  // numbers this page's words and the serials of its writes across all its tenures, only ever upward
  let revision = counterBase;
  // the times this page has become host in its session, only ever upward
  let tenures = counterBase;
  let hosting = false;
  // a page's word belongs to its tenure, so a later one never republishes it
  const endTenure = (): void => {
    hosting = false;
    told = null;
    repeatUntil = 0;
  };
  const tell = ({ record: word, tenure, revision }: TravelWord<Area>): void => {
    void scene
      .OneShot({ ...word, tenure, revision, tag: hostTag })
      .catch((error: unknown) => console.warn(TEXT.areaTravel.newsMissed(word.area, errorCode(error))));
  };
  // an adopted record lends the host its area, never a carry, decision or reset to republish
  const ownRecord = (): TravelRecord<Area> => {
    const { carry, resetAt } = told?.record ?? restingTravel(record.area);
    return { ...record, decision: decisions, carry, resetAt };
  };
  // records only place a joiner; once a host word is in, a record is a delayed or stranger's write and changes nothing
  let wordAccepted = false;
  const adopt = (word: TravelRecord<Area>, host: string | null): void => {
    wordAccepted = true;
    take(word, host);
  };
  const accept = (word: TravelRecord<Area>, host: string | null): void => {
    adopt(word, host);
    weigh();
  };
  const announceState = (): void => {
    revision += 1;
    told = { record: stateOnly(ownRecord()), tenure: tenures, revision };
    tell(told);
  };
  const holdTenure = (): void => {
    if (hosting) return;
    endTenure();
    hosting = true;
    tenures += 1;
    announceState();
  };
  const publish = (next: TravelRecord<Area>): void => {
    revision += 1;
    const written = { ...next, serial: revision };
    void owned.write(key, written);
    told = { record: written, tenure: tenures, revision };
    tell(told);
    repeatUntil = Date.now() + REPEAT_FOR_MS;
    accept(written, localPlayer(scene)?.id ?? null);
  };

  const initial = readTravelRecord(await store.read(options.path, FEATURE), names);
  if (initial) record = initial;
  loaded = current();
  placeSpawn(record.area);
  store.watch(options.path, (value) => {
    if (disposed || room.isHost()) return;
    const heard = readTravelRecord(value, names);
    if (heard && !wordAccepted) take(heard, null);
  });

  // the highest word place heard from each app session, kept across handovers so a page hosting again can't replay an earlier tenure
  const heardFrom = new Map<string, WordPlace>();
  // a returning host's held-back words from an earlier tenure carry nobody, so its carries wait for a tenure above this
  const carryAbove = new Map<string, number>();
  // when a floored session was first heard at the floor's tenure since the host change
  const floorHeardAt = new Map<string, number>();
  // the latest word, when the floor held its carry back, so a repeat heard once the tenure is proven still carries
  let heldBack: (WordPlace & { session: string }) | null = null;
  let knownHost = room.host;
  const noteHost = (): void => {
    if (room.host === knownHost) return;
    knownHost = room.host;
    const session = Object.values(scene.users).find((user) => user?.uid === room.host)?.id;
    const held = session === undefined ? undefined : heardFrom.get(session);
    if (session === undefined || !held) return;
    carryAbove.set(session, held.tenure);
    floorHeardAt.delete(session);
  };
  // a held-back word lands once, but a host still in the floor's tenure keeps saying it, so heard across a heartbeat it is current
  const proveTenure = (session: string, tenure: number): void => {
    if (carryAbove.get(session) !== tenure) return;
    const now = Date.now();
    const since = floorHeardAt.get(session);
    if (since === undefined) floorHeardAt.set(session, now);
    else if (now - since > HEARTBEAT_MS) carryAbove.delete(session);
  };
  // anyone may write the record, so a carry happens only on the word of the host the room knows
  const hear = (event: CustomEvent<BS.OneShotDetail>): void => {
    const fromHost = fromRoomHost(scene, room, event.detail, hostTag);
    if (disposed || !fromHost) return;
    const word = readTravelWord(fromHost.message, names);
    if (!word) return;
    noteHost();
    const session = fromHost.sender.id;
    proveTenure(session, word.tenure);
    const floored = word.tenure <= (carryAbove.get(session) ?? 0);
    const resumes =
      !floored &&
      heldBack?.session === session &&
      heldBack.tenure === word.tenure &&
      heldBack.revision === word.revision &&
      sameDecision(current(), { host: session, record: word.record });
    // one-shots arrive out of order and repeat, so only a word that outranks all heard from that session is news
    const held = heardFrom.get(session);
    if (held && !outranks(word, held) && !resumes) return;
    heardFrom.set(session, { tenure: word.tenure, revision: word.revision });
    heldBack = floored ? { session, tenure: word.tenure, revision: word.revision } : null;
    endTenure();
    if (floored) adopt(stateOnly(word.record), session);
    else accept(word.record, session);
  };
  scene.On("one-shot", hear);

  // the doorway carries on every entry while open, whatever decision is current, unless the player already stands there
  let inDoorway = false;
  const doorway = options.doorway
    ? watchLocalPresence(options.doorway, (inside) => {
        inDoorway = inside;
        if (inside && record.doorwayOpen && scenery.standing() !== record.area && mayMove())
          carryTo(record.area, () => inDoorway && record.doorwayOpen);
      })
    : null;

  // an arrival's first moments may show a left-behind record the room replaces once settled, so nobody is carried before then
  const settleTimer = setTimeout(() => {
    settled = true;
    weigh();
  }, options.settleMs ?? ROOM_SETTLE_MS);
  const checkTimer = setInterval(() => {
    tenure.mark();
    noteHost();
    if (hostDecides()) holdTenure();
    else endTenure();
  }, CHECK_MS);
  const repeatTimer = setInterval(() => {
    if (told && hostDecides() && Date.now() <= repeatUntil) tell(told);
  }, REPEAT_EVERY_MS);
  const heartbeatTimer = setInterval(() => {
    if (!told || !hostDecides()) return;
    tell(Date.now() <= repeatUntil ? told : { ...told, record: stateOnly(told.record) });
  }, HEARTBEAT_MS);

  const hostDecides = (): boolean => !disposed && room.isHost() && !room.watchOnly;

  return {
    decide(area, decision = {}) {
      if (!hostDecides()) return false;
      holdTenure();
      const next = decidedTravel(ownRecord(), area, decision, Date.now());
      decisions = next.decision;
      publish(next);
      return true;
    },
    openDoorway(open) {
      if (!hostDecides()) return false;
      holdTenure();
      if (record.doorwayOpen !== open) publish(doorwayTravel(ownRecord(), open));
      return true;
    },
    view() {
      return { area: record.area, standing: scenery.standing(), doorwayOpen: record.doorwayOpen, decision: record.decision };
    },
    ready: scenery.ready,
    dispose() {
      disposed = true;
      scene.Off("one-shot", hear);
      scenery.dispose();
      doorway?.stop();
      clearTimeout(settleTimer);
      clearInterval(checkTimer);
      clearInterval(repeatTimer);
      clearInterval(heartbeatTimer);
      owned.dispose();
    },
  };
}
