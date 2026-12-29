import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import {
  type AreaPart,
  type AreaTravel,
  type AreaTravelOptions,
  type TravelArea,
  wireAreaTravel,
} from "../src/features/index.ts";
import { type Vec3, vec } from "../src/math/index.ts";
import { ROOM_SETTLE_MS } from "../src/net/index.ts";
import { arcadeRoom, BUILD, playerOf } from "./support/arcadeRoom.ts";
import {
  advance,
  closeRooms,
  crash,
  elapsed,
  type FakePage,
  join,
  leave,
  linesSince,
  type Network,
  runAs,
  startLoading,
} from "./support/fakeRoom.ts";
import { fakeZone } from "./support/fakeZone.ts";

const AREA_NAMES = ["hall", "yard", "roof"] as const;
type AreaName = (typeof AREA_NAMES)[number];
const ARRIVALS: Record<AreaName, TravelArea["arrival"]> = {
  hall: { point: vec(0, 0, 0), yaw: 0 },
  yard: { point: vec(40, 0, 0), yaw: 90 },
  roof: { point: vec(80, 12, 0), yaw: 180 },
};
const PATH = "plaza.area";
const TAG = "plaza-area";
const RESET_LEEWAY_MS = 60_000;
const REPEAT_EVERY_MS = 2000;
const REPEAT_FOR_MS = 10_000;
const HEARTBEAT_MS = 3000;
const PREDECESSOR_WRITE_MS = 3000;
const LOOK = { tint: { r: 0, g: 0, b: 0 }, glow: { r: 1, g: 1, b: 1 } };

// the page only reads a teleport's position back, so a plain point stands in for the app's vector
function Vector3(east: number, up: number, north: number): Vec3 {
  return { x: east, y: up, z: north };
}

const movingScene = class {
  TeleportTo(): void {}
  SetSpawnPoint(): void {}
};
const stillScene = class {
  SetSpawnPoint(): void {}
};
const installSdk = (scene: typeof movingScene | typeof stillScene): void => {
  Reflect.set(globalThis, "BS", { Vector3, Scene: scene });
};

const previousSdk = Reflect.get(globalThis, "BS");
beforeEach(() => installSdk(movingScene));
afterEach(() => {
  closeRooms();
  Reflect.set(globalThis, "BS", previousSdk);
});

interface Traveller {
  page: FakePage;
  travel: AreaTravel<AreaName>;
  moves: AreaName[];
  spawns: AreaName[];
  stand(area: AreaName | null): void;
  walkThroughDoorway(): void;
}

const areaAt = (east: number): AreaName => AREA_NAMES.find((area) => ARRIVALS[area].point.x === east)!;

async function board(
  page: FakePage,
  extra: Partial<AreaTravelOptions<AreaName>> = {},
  arrivesIn?: AreaName,
  sceneryOf?: (area: AreaName) => Pick<BS.GameObject, "name" | "SetActive">,
  onDemand: Partial<Record<AreaName, AreaPart>> = {},
): Promise<Traveller> {
  const zones = Object.fromEntries(AREA_NAMES.map((area) => [area, fakeZone(area)])) as Record<
    AreaName,
    ReturnType<typeof fakeZone>
  >;
  const doorway = fakeZone("doorway");
  if (arrivesIn) zones[arrivesIn].enter();
  const moves: AreaName[] = [];
  const spawns: AreaName[] = [];
  Object.assign(page.scene, {
    TeleportTo: (position: Vec3) => {
      moves.push(areaAt(position.x));
      return Promise.resolve();
    },
    SetSpawnPoint: (east: number) => {
      spawns.push(areaAt(east));
      return Promise.resolve();
    },
  });
  const areas = Object.fromEntries(
    AREA_NAMES.map((area) => [
      area,
      {
        arrival: ARRIVALS[area],
        zone: zones[area].zone,
        veil: LOOK,
        scenery: sceneryOf?.(area) as BS.GameObject | undefined,
        onDemand: onDemand[area],
      },
    ]),
  ) as Record<AreaName, TravelArea>;
  const options = { path: PATH, tag: TAG, areas, initial: "hall" as const, doorway: doorway.zone, ...extra };
  const travel = await runAs(page, () => wireAreaTravel(page.scene as unknown as BS.Scene, page.store, page.game, options));
  return {
    page,
    travel,
    moves,
    spawns,
    stand(area) {
      for (const zone of Object.values(zones)) if (zone.inside) zone.leave();
      if (area) zones[area].enter();
    },
    walkThroughDoorway() {
      doorway.enter();
      doorway.leave();
    },
  };
}

async function plaza(
  count: number,
  prepare?: (network: Network) => void,
): Promise<{ network: Network; travellers: Traveller[] }> {
  const network = await arcadeRoom(count);
  prepare?.(network);
  const travellers: Traveller[] = [];
  for (let index = 0; index < count; index++) travellers.push(await board(network.page(playerOf(index).uid)));
  for (const traveller of travellers) traveller.stand("hall");
  await advance(ROOM_SETTLE_MS + 1000);
  return { network, travellers };
}

// a page that hears none of the host's words, so it has only records to go on
const deafen =
  (index: number) =>
  (network: Network): void => {
    const deaf = playerOf(index).uid;
    network.drops = ({ to, message }) => to.uid === deaf && message.tag === `${TAG}:host`;
  };

const decide = (traveller: Traveller, area: AreaName, how?: Parameters<AreaTravel<AreaName>["decide"]>[1]): Promise<boolean> =>
  runAs(traveller.page, () => traveller.travel.decide(area, how));

// a room whose owner reset it well before anyone else joins
async function afterOldReset(): Promise<{ network: Network; host: Traveller }> {
  const { network, travellers } = await plaza(1);
  const host = travellers[0]!;
  await decide(host, "yard", { reset: true });
  await advance(RESET_LEEWAY_MS * 2);
  return { network, host };
}

// the host leaves and the play waits until its heir holds the role
async function passOn(network: Network, leaving: Traveller, heir: Traveller): Promise<void> {
  await leave(network, leaving.page.uid);
  while (!heir.page.game.isHost()) await advance(100);
}

// the second page hosts and carries the guest to the roof, then hands the role back to the first
async function roofThenBack(first: Traveller, second: Traveller, guest: Traveller): Promise<void> {
  await runAs(first.page, () => first.page.handover.handOver());
  while (!second.page.game.isHost()) await advance(100);
  await decide(second, "roof", { carry: true });
  await advance(500);
  guest.stand("roof");
  await runAs(second.page, () => second.page.handover.handOver());
  while (!first.page.game.isHost()) await advance(100);
}

// a guest is carried by the old host's decision, then the heir makes its first; returns the guest's moves
async function carriedByOldThenHeir(prepare: (network: Network, heir: Traveller) => void): Promise<AreaName[]> {
  const { network, travellers } = await plaza(3);
  const [old, heir, guest] = travellers as [Traveller, Traveller, Traveller];
  prepare(network, heir);
  await decide(old, "yard", { carry: true });
  await advance(500);
  assert.deepEqual(guest.moves, ["yard"]);
  guest.stand("yard");
  await passOn(network, old, heir);
  await decide(heir, "roof", { carry: true });
  await advance(500);
  return guest.moves;
}

// the host carries the guest through `before`, then disposes and rewires area travel on its page and carries the guest to the hall
async function carriedAfterRewire(before: AreaName[]): Promise<void> {
  const { network, travellers } = await plaza(2);
  const [host, guest] = travellers as [Traveller, Traveller];
  for (const area of before) {
    await decide(host, area, { carry: true });
    await advance(500);
  }
  assert.deepEqual(guest.moves, before);
  const last = before.at(-1)!;
  guest.stand(last);
  await runAs(host.page, () => host.travel.dispose());
  // the guest misses the rewired host's opening state, so only the decision's own count can tell it apart
  network.drops = ({ to, message }) => to === guest.page && message.tag === `${TAG}:host`;
  const rewired = await board(host.page);
  rewired.stand(last);
  await advance(ROOM_SETTLE_MS + 1000);
  network.drops = () => false;
  assert.equal(await decide(rewired, "hall", { carry: true }), true);
  await advance(500);
  assert.deepEqual(guest.moves, [...before, "hall"]);
  assert.equal(guest.travel.view().area, "hall");
}

describe("area travel", () => {
  it("moves the spawn with every decision and carries a player standing elsewhere once per decision", async () => {
    const { network, travellers } = await plaza(2);
    const [host, guest] = travellers as [Traveller, Traveller];
    assert.equal(await decide(host, "yard", { carry: true }), true);
    await advance(500);
    assert.deepEqual(host.moves, ["yard"]);
    assert.deepEqual(guest.moves, ["yard"]);
    assert.deepEqual(guest.spawns, ["hall", "yard"]);
    guest.stand("roof");
    // the host's word heard again is the same decision, which carries nobody twice
    await runAs(host.page, () => host.page.scene.OneShot({ ...(network.valueAt(PATH) as object), tag: `${TAG}:host` }));
    await advance(500);
    assert.deepEqual(guest.moves, ["yard"]);
    assert.equal(await decide(host, "roof"), true);
    await advance(500);
    assert.deepEqual(guest.moves, ["yard"], "a decision that doesn't require a carry only moves the spawn");
    assert.deepEqual(guest.spawns, ["hall", "yard", "roof"]);
    assert.equal(await decide(guest, "hall", { carry: true }), false, "only the host decides");
  });

  it("never carries a player standing in no area", async () => {
    const { travellers } = await plaza(2);
    const [host, guest] = travellers as [Traveller, Traveller];
    guest.stand(null);
    await decide(host, "yard", { carry: true });
    await advance(500);
    assert.deepEqual(guest.moves, []);
    assert.deepEqual(guest.spawns, ["hall", "yard"]);
  });

  it("carries a page that missed the host's word from a repeat", async () => {
    const { network, travellers } = await plaza(2);
    const [host, guest] = travellers as [Traveller, Traveller];
    let dropped = 0;
    network.drops = ({ to, message }) => to === guest.page && message.tag === `${TAG}:host` && dropped++ === 0;
    await decide(host, "yard", { carry: true });
    await advance(500);
    assert.deepEqual(guest.moves, []);
    await advance(REPEAT_EVERY_MS);
    assert.deepEqual(guest.moves, ["yard"]);
    await advance(REPEAT_FOR_MS);
    assert.deepEqual(guest.moves, ["yard"], "repeats of one decision carry once");
  });

  it("repeats a carry only within the window, then says its state without one", async () => {
    const { network, travellers } = await plaza(2);
    const [host, guest] = travellers as [Traveller, Traveller];
    const decidedAt = elapsed();
    const toldAfter: Record<string, unknown>[] = [];
    network.drops = ({ to, message }) => {
      if (to !== guest.page) return false;
      if (elapsed() - decidedAt <= REPEAT_FOR_MS) return true;
      if (message.tag === `${TAG}:host`) toldAfter.push(message);
      return false;
    };
    await decide(host, "yard", { carry: true });
    await advance(REPEAT_FOR_MS * 2);
    assert.ok(toldAfter.length > 0);
    assert.ok(toldAfter.every(({ carry, resetAt }) => carry === false && resetAt === 0));
    assert.deepEqual(guest.moves, []);
    assert.equal(guest.travel.view().area, "yard");
  });

  it("catches up from the host's heartbeat after missing every repeat of a change", async () => {
    const { network, travellers } = await plaza(2);
    const [host, guest] = travellers as [Traveller, Traveller];
    await decide(host, "roof");
    await advance(500);
    assert.equal(guest.travel.view().area, "roof");
    const decidedAt = elapsed();
    network.drops = ({ to, message }) =>
      to === guest.page && message.tag === `${TAG}:host` && elapsed() - decidedAt <= REPEAT_FOR_MS;
    await decide(host, "yard");
    await advance(REPEAT_FOR_MS + HEARTBEAT_MS + 500);
    assert.equal(guest.travel.view().area, "yard");
    assert.equal(guest.spawns.at(-1), "yard");
  });

  it("drops a host word that arrives after a newer one, so neither the area nor a carry rolls back", async () => {
    const { network, travellers } = await plaza(2);
    const [host, guest] = travellers as [Traveller, Traveller];
    let delayed = 0;
    network.delays = ({ to, message }) => (to === guest.page && message.tag === `${TAG}:host` && delayed++ === 0 ? 1000 : 0);
    await decide(host, "yard", { carry: true });
    await advance(100);
    await decide(host, "roof", { carry: true });
    await advance(2000);
    assert.deepEqual(guest.moves, ["roof"]);
    assert.equal(guest.travel.view().area, "roof");
  });

  it("repeats only its own decision when a stranger's record is adopted just after a handover", async () => {
    const { network, travellers } = await plaza(3);
    const [, heir, stranger] = travellers as [Traveller, Traveller, Traveller];
    await leave(network, travellers[0]!.page.uid);
    while (!heir.page.game.isHost()) await advance(100);
    await decide(heir, "yard", { carry: true });
    const told: unknown[] = [];
    network.drops = ({ from, message }) => {
      if (from === heir.page && message.tag === `${TAG}:host`) told.push(message.area);
      return false;
    };
    const forged = { serial: 99, decision: 99, area: "roof", carry: true, resetAt: 0, doorwayOpen: false };
    await runAs(stranger.page, () => stranger.page.store.write(PATH, forged, "Forger"));
    await advance(REPEAT_FOR_MS);
    assert.ok(told.length > 0);
    assert.deepEqual(new Set(told), new Set(["yard"]));
  });

  it("carries on a new host's first decision after a guest weighed the old host's", async () => {
    assert.deepEqual(await carriedByOldThenHeir(() => {}), ["yard", "roof"]);
  });

  it("carries on a new host's first decision though it never heard the old host's", async () => {
    const cutOff = (network: Network, heir: Traveller): void => {
      network.drops = ({ to, message }) => to === heir.page && message.tag === `${TAG}:host`;
      network.stateDelays = (page, path) => (page === heir.page && path === PATH ? 60_000 : 0);
    };
    assert.deepEqual(await carriedByOldThenHeir(cutOff), ["yard", "roof"]);
  });

  it("decides on from its own count after a stranger's record claims the highest decision", async () => {
    const { network, travellers } = await plaza(3);
    const [old, heir, guest] = travellers as [Traveller, Traveller, Traveller];
    const forged = { serial: 99, decision: Number.MAX_SAFE_INTEGER, area: "hall", carry: false, resetAt: 0, doorwayOpen: false };
    await runAs(guest.page, () => guest.page.store.write(PATH, forged, "Forger"));
    await advance(500);
    await leave(network, old.page.uid);
    while (!heir.page.game.isHost()) await advance(100);
    await decide(heir, "yard", { carry: true });
    await advance(500);
    assert.deepEqual(guest.moves, ["yard"]);
    assert.equal(guest.travel.view().area, "yard");
  });

  it("decides and opens the doorway after adopting a record whose serial is the highest count", async () => {
    const { network, travellers } = await plaza(4, deafen(1));
    const [old, heir, forger, guest] = travellers as [Traveller, Traveller, Traveller, Traveller];
    await leave(network, old.page.uid);
    while (!heir.page.game.isHost()) await advance(100);
    const forged = { serial: Number.MAX_SAFE_INTEGER, decision: 0, area: "roof", carry: false, resetAt: 0, doorwayOpen: false };
    await runAs(forger.page, () => forger.page.store.write(PATH, forged, "Forger"));
    await advance(500);
    await decide(heir, "yard", { carry: true });
    await runAs(heir.page, () => heir.travel.openDoorway(true));
    await advance(500);
    assert.deepEqual(guest.moves, ["yard"]);
    assert.equal(guest.travel.view().area, "yard");
    assert.equal(guest.travel.view().doorwayOpen, true);
  });

  it("keeps a successor's word when the predecessor's record with a higher serial lands after it", async () => {
    const { network, travellers } = await plaza(3);
    const [old, heir, guest] = travellers as [Traveller, Traveller, Traveller];
    network.drops = ({ to, message }) => to === heir.page && message.tag === `${TAG}:host`;
    network.stateDelays = (page, path) => {
      if (path !== PATH) return 0;
      if (page === heir.page) return 60_000;
      return page === guest.page && !heir.page.game.isHost() ? 20_000 : 0;
    };
    await decide(old, "roof");
    await decide(old, "hall");
    await decide(old, "roof");
    await advance(500);
    await leave(network, old.page.uid);
    while (!heir.page.game.isHost()) await advance(100);
    await decide(heir, "yard");
    await advance(25_000);
    assert.equal(guest.travel.view().area, "yard");
    assert.equal(guest.spawns.at(-1), "yard");
  });

  it("drops a delayed word from a page's earlier tenure once it hosts again", async () => {
    const { network, travellers } = await plaza(3);
    const [first, second, guest] = travellers as [Traveller, Traveller, Traveller];
    let toGuest = 0;
    network.delays = ({ from, to, message }) =>
      from === first.page && to === guest.page && message.tag === `${TAG}:host` && toGuest++ === 0 ? 40_000 : 0;
    const decidedAt = elapsed();
    await decide(first, "yard", { carry: true });
    await advance(REPEAT_EVERY_MS + 500);
    assert.deepEqual(guest.moves, ["yard"], "the repeat carries while the first word is held back");
    guest.stand("yard");
    await roofThenBack(first, second, guest);
    assert.ok(elapsed() < decidedAt + 40_000, "the first page hosts again before its held word lands");
    await advance(decidedAt + 41_000 - elapsed());
    assert.deepEqual(guest.moves, ["yard", "roof"]);
    assert.equal(guest.travel.view().area, "roof");
  });

  it("carries nobody on an earlier tenure's held-back word, though it was never heard, once its page hosts again", async () => {
    const { network, travellers } = await plaza(3);
    const [first, second, guest] = travellers as [Traveller, Traveller, Traveller];
    let hostingAgain = false;
    network.delays = ({ from, to, message }) =>
      from === first.page && to === guest.page && message.tag === `${TAG}:host` && !hostingAgain ? 30_000 : 0;
    await decide(first, "yard", { carry: true });
    await advance(500);
    await roofThenBack(first, second, guest);
    assert.deepEqual(guest.moves, ["roof"]);
    hostingAgain = true;
    // the returning host's own words stay away until the held ones land, so only the tenure floor stands between them and a carry
    network.drops = ({ from, to, message }) => from === first.page && to === guest.page && message.tag === `${TAG}:host`;
    await advance(30_000);
    assert.deepEqual(guest.moves, ["roof"]);
    network.drops = () => false;
    await advance(HEARTBEAT_MS + 500);
    assert.equal(guest.travel.view().area, "roof");
    assert.deepEqual(guest.moves, ["roof"]);
  });

  it("carries on a host's word once its tenure proves current after the guest misread a handover", async () => {
    const { travellers } = await plaza(3);
    const [first, second, guest] = travellers as [Traveller, Traveller, Traveller];
    guest.page.game.host = second.page.uid;
    await advance(1500);
    guest.page.game.host = first.page.uid;
    await advance(HEARTBEAT_MS * 3 + 500);
    await decide(first, "yard", { carry: true });
    await advance(500);
    assert.deepEqual(guest.moves, ["yard"]);
  });

  it("carries on a repeat of a word held back by the tenure floor once the tenure proves current", async () => {
    const { travellers } = await plaza(3);
    const [first, second, guest] = travellers as [Traveller, Traveller, Traveller];
    guest.page.game.host = second.page.uid;
    await advance(1500);
    guest.page.game.host = first.page.uid;
    await advance(100);
    await decide(first, "yard", { carry: true });
    await advance(500);
    assert.deepEqual(guest.moves, [], "the floor holds the carry back");
    assert.equal(guest.travel.view().area, "yard");
    await advance(REPEAT_FOR_MS);
    assert.deepEqual(guest.moves, ["yard"]);
  });

  it("carries on each decision when a page hosts again, and never repeats its old word", async () => {
    const { travellers } = await plaza(3);
    const [first, second, guest] = travellers as [Traveller, Traveller, Traveller];
    await decide(first, "yard", { carry: true });
    await advance(500);
    await roofThenBack(first, second, guest);
    await decide(first, "hall", { carry: true });
    await advance(REPEAT_FOR_MS);
    assert.deepEqual(guest.moves, ["yard", "roof", "hall"]);
    assert.equal(guest.travel.view().area, "hall");
  });

  it("carries on a decision from area travel rewired on the host's page after one decision", async () => {
    await carriedAfterRewire(["yard"]);
  });

  it("carries on a decision from area travel rewired on the host's page, above the words of the one it replaced", async () => {
    await carriedAfterRewire(["yard", "roof"]);
  });

  it("adopts a later predecessor's record over an earlier host's when it never heard a host word", async () => {
    const { network, travellers } = await plaza(4, deafen(2));
    const [first, second, heir, guest] = travellers as [Traveller, Traveller, Traveller, Traveller];
    await decide(first, "roof");
    await decide(first, "hall");
    await decide(first, "roof");
    await advance(500);
    assert.equal(heir.travel.view().area, "roof");
    await passOn(network, first, second);
    const heldFrom = elapsed();
    network.stateDelays = (page, path) => (page === heir.page && path === PATH ? 1500 : 0);
    await decide(second, "yard");
    await passOn(network, second, heir);
    assert.ok(elapsed() < heldFrom + 1500, "the heir hosts before the second host's record lands");
    await advance(PREDECESSOR_WRITE_MS);
    assert.equal(heir.travel.view().area, "yard");
    assert.equal((network.valueAt(PATH) as { area: string }).area, "yard");
    assert.equal(guest.travel.view().area, "yard");
  });

  it("resets players on a successor's reset though its clock runs behind its predecessor's", async () => {
    const network = await arcadeRoom(1);
    await join(network, { ...playerOf(1), skew: -RESET_LEEWAY_MS / 2 }, BUILD);
    await join(network, playerOf(2), BUILD);
    const travellers: Traveller[] = [];
    for (let index = 0; index < 3; index++) travellers.push(await board(network.page(playerOf(index).uid)));
    const [old, heir, guest] = travellers as [Traveller, Traveller, Traveller];
    for (const traveller of travellers) traveller.stand("hall");
    await advance(ROOM_SETTLE_MS + 1000);
    await decide(old, "yard", { reset: true });
    await advance(500);
    assert.deepEqual(guest.moves, ["yard"]);
    guest.stand("yard");
    await leave(network, old.page.uid);
    while (!heir.page.game.isHost()) await advance(100);
    await decide(heir, "yard", { reset: true });
    await advance(500);
    assert.deepEqual(guest.moves, ["yard", "yard"]);
  });

  it("republishes none of an adopted stranger's carry when the new host opens the doorway", async () => {
    const { network, travellers } = await plaza(4, deafen(1));
    const [, heir, stranger, guest] = travellers as [Traveller, Traveller, Traveller, Traveller];
    await leave(network, travellers[0]!.page.uid);
    while (!heir.page.game.isHost()) await advance(100);
    const forged = { serial: 99, decision: 99, area: "roof", carry: true, resetAt: Date.now(), doorwayOpen: false };
    await runAs(stranger.page, () => stranger.page.store.write(PATH, forged, "Forger"));
    await advance(500);
    await runAs(heir.page, () => heir.travel.openDoorway(true));
    await advance(500);
    assert.deepEqual(guest.moves, []);
    assert.equal(guest.travel.view().area, "roof", "the adopted record still sets the area");
  });

  it("drops a carry the veil held once a newer decision returns to where the player stands", async () => {
    const network = await arcadeRoom(2);
    const held: (() => Promise<void>)[] = [];
    const veil = {
      carry: (_look: unknown, move: () => Promise<void>) => {
        held.push(move);
        return Promise.resolve();
      },
    };
    const host = await board(network.page(playerOf(0).uid));
    const guest = await board(network.page(playerOf(1).uid), { veil });
    host.stand("hall");
    guest.stand("hall");
    await advance(ROOM_SETTLE_MS + 1000);
    await decide(host, "yard", { carry: true });
    await advance(500);
    await decide(host, "hall", { carry: true });
    await advance(500);
    assert.equal(held.length, 1);
    await held[0]!();
    assert.deepEqual(guest.moves, []);
  });

  it("keeps the latest host word when an older record lands after it", async () => {
    const { network, travellers } = await plaza(2);
    const [host, guest] = travellers as [Traveller, Traveller];
    let delayed = 0;
    network.stateDelays = (page, path) => (page === guest.page && path === PATH && delayed++ === 0 ? 1000 : 0);
    await decide(host, "yard");
    await advance(100);
    await decide(host, "roof");
    // the delayed record lands before the host repeats its word
    await advance(REPEAT_EVERY_MS - 500);
    assert.equal(guest.travel.view().area, "roof");
    assert.equal(guest.spawns.at(-1), "roof");
  });

  it("believes a carry only from the host the room knows", async () => {
    const { travellers } = await plaza(3);
    const [, guest, stranger] = travellers as [Traveller, Traveller, Traveller];
    const forged = { serial: 9, decision: 9, area: "roof", carry: true, resetAt: 0, doorwayOpen: false, tag: `${TAG}:host` };
    await runAs(stranger.page, () => stranger.page.scene.OneShot(forged));
    await advance(500);
    assert.deepEqual(guest.moves, []);
  });

  it("carries a joiner once, after the room settles", async () => {
    const { network, travellers } = await plaza(1);
    await decide(travellers[0]!, "yard");
    await advance(500);
    const joiner = await board(await join(network, playerOf(1), BUILD));
    joiner.stand("hall");
    await advance(1000);
    await decide(travellers[0]!, "roof");
    await advance(ROOM_SETTLE_MS - 1500);
    assert.deepEqual(joiner.moves, [], "nobody is carried before the room settles");
    await advance(1000);
    assert.deepEqual(joiner.moves, ["roof"]);
    await advance(10_000);
    assert.deepEqual(joiner.moves, ["roof"]);
  });

  it("carries on an owner reset only when it is newer than the page's join", async () => {
    const { network, host } = await afterOldReset();
    const joiner = await board(await join(network, playerOf(1), BUILD));
    joiner.stand("yard");
    await advance(ROOM_SETTLE_MS + 1000);
    assert.deepEqual(joiner.moves, [], "a reset from before the join is history");
    await decide(host, "yard", { reset: true });
    await advance(500);
    assert.deepEqual(joiner.moves, ["yard"], "a reset carries back to the arrival even within the area");
  });

  it("ignores an old reset a joiner hears only after loading, and takes one a clock ahead of the host's", async () => {
    const { network, host } = await afterOldReset();
    const late = await join(network, playerOf(1), BUILD);
    // the app has no value for the key yet, so the record first arrives in the room's snapshot
    Object.assign(late.scene, { SpaceStateGet: () => Promise.resolve(undefined) });
    const lateJoiner = await board(late);
    lateJoiner.stand("yard");
    await advance(ROOM_SETTLE_MS + 1000);
    assert.deepEqual(lateJoiner.moves, []);
    const ahead = await board(await join(network, { ...playerOf(2), skew: RESET_LEEWAY_MS / 2 }, BUILD));
    ahead.stand("yard");
    await decide(host, "yard", { reset: true });
    await advance(ROOM_SETTLE_MS + 1000);
    assert.deepEqual(ahead.moves, ["yard"]);
  });

  it("never resets a joiner on a stranger's record, which only places it", async () => {
    const { network, travellers } = await plaza(2, deafen(2));
    const [host, stranger] = travellers as [Traveller, Traveller];
    const joiner = await board(await join(network, playerOf(2), BUILD));
    joiner.stand("hall");
    // a host that sees the stranger's record late puts nothing back while the joiner settles
    network.stateDelays = (page, path) => (page === host.page && path === PATH ? 60_000 : 0);
    const forged = { serial: 99, decision: 99, area: "hall", carry: false, resetAt: Date.now(), doorwayOpen: false };
    await runAs(stranger.page, () => stranger.page.store.write(PATH, forged, "Forger"));
    await advance(ROOM_SETTLE_MS + 1000);
    assert.equal(joiner.travel.view().decision, 99, "the stranger's record places the joiner");
    assert.deepEqual(joiner.moves, []);
  });

  it("carries through the doorway only while the host holds it open", async () => {
    const { travellers } = await plaza(2);
    const [host, guest] = travellers as [Traveller, Traveller];
    await decide(host, "roof");
    await advance(500);
    guest.walkThroughDoorway();
    assert.deepEqual(guest.moves, []);
    assert.equal(await runAs(host.page, () => host.travel.openDoorway(true)), true);
    await advance(500);
    guest.walkThroughDoorway();
    guest.walkThroughDoorway();
    await runAs(host.page, () => host.travel.openDoorway(false));
    await advance(500);
    guest.walkThroughDoorway();
    assert.deepEqual(guest.moves, ["roof", "roof"]);
  });

  it("moves nobody from a watch-only page", async () => {
    const { network, travellers } = await plaza(2);
    const [host, guest] = travellers as [Traveller, Traveller];
    guest.page.game.watchOnly = true;
    await decide(host, "yard", { carry: true });
    await advance(500);
    assert.deepEqual(guest.moves, []);
    const joiner = await join(network, playerOf(2), BUILD);
    joiner.game.watchOnly = true;
    const watcher = await board(joiner);
    watcher.stand("hall");
    await advance(ROOM_SETTLE_MS + 1000);
    assert.deepEqual(watcher.moves, []);
    host.page.game.watchOnly = true;
    assert.equal(await decide(host, "roof"), false);
  });

  it("counts a slow loader's first moments from their place in the room, not from the loading screen", async () => {
    const { network, travellers } = await plaza(1);
    await decide(travellers[0]!, "yard", { carry: true });
    crash(network, playerOf(0).uid);
    await advance(1000);
    const page = await startLoading(network, { uid: "newcomer", name: "Newcomer" }, BUILD, { loadsMs: 4000 });
    const boarding = board(page, {}, "hall");
    await advance(4000 + ROOM_SETTLE_MS - 1000);
    const newcomer = await boarding;
    assert.deepEqual(newcomer.moves, []);
  });

  it("moves nothing where the app can't teleport, and says so once", async () => {
    installSdk(stillScene);
    const from = elapsed();
    const { travellers } = await plaza(2);
    const [host, guest] = travellers as [Traveller, Traveller];
    await decide(host, "yard", { carry: true });
    await decide(host, "roof", { carry: true });
    await advance(500);
    assert.deepEqual(guest.moves, []);
    assert.deepEqual(guest.spawns, []);
    const warned = linesSince(from, "Area travel: this app's page API has no Scene#TeleportTo");
    assert.equal(warned.filter((line) => line.page === guest.page.label).length, 1);
  });

  it("moves a player only once the far area is on, and switches the one they left off when they arrive", async () => {
    const { network, travellers } = await plaza(1);
    const host = travellers[0]!;
    const guestPage = await join(network, playerOf(1), BUILD);
    const isOn: Record<string, boolean> = {};
    let switchMs = 0;
    const guest = await board(guestPage, {}, undefined, (area) => ({
      name: `${area}-scenery`,
      SetActive: async (on: boolean): Promise<void> => {
        if (switchMs > 0) await new Promise((done) => setTimeout(done, switchMs));
        isOn[area] = on;
      },
    }));
    guest.stand("hall");
    await advance(ROOM_SETTLE_MS + 1000);
    assert.deepEqual(isOn, { hall: true, yard: false, roof: false });
    switchMs = 1000;
    await decide(host, "yard", { carry: true });
    await advance(500);
    assert.deepEqual(guest.moves, []);
    guest.stand(null);
    await advance(1100);
    assert.deepEqual(guest.moves, ["yard"]);
    assert.deepEqual(isOn, { hall: true, yard: true, roof: false });
    await runAs(guestPage, () => guest.stand("yard"));
    await advance(1100);
    assert.deepEqual(isOn, { hall: false, yard: true, roof: false });
  });

  it("keeps the area a respawn still lands in on when the spawn point won't move", async () => {
    const { network, travellers } = await plaza(1);
    const page = await join(network, playerOf(1), BUILD);
    const isOn: Record<string, boolean> = {};
    const guest = await board(page, {}, undefined, (area) => ({
      name: `${area}-scenery`,
      SetActive: async (on: boolean): Promise<void> => {
        isOn[area] = on;
      },
    }));
    Object.assign(page.scene, { SetSpawnPoint: () => Promise.reject({ code: "REFUSED" }) });
    guest.stand("roof");
    await advance(ROOM_SETTLE_MS + 1000);
    await decide(travellers[0]!, "yard");
    await advance(500);
    assert.equal(guest.travel.view().area, "yard");
    assert.deepEqual(isOn, { hall: true, yard: false, roof: true });
  });

  describe("into an area loaded on demand", () => {
    // the roof loads for as long as `loadMs` says, or fails
    async function plazaWithLoadedRoof(extra: Partial<AreaTravelOptions<AreaName>> = {}) {
      const { network, travellers } = await plaza(1);
      const page = await join(network, playerOf(1), BUILD);
      const roof = { loadMs: 5000, failure: null as string | null, isThere: false };
      const switchTo = async (on: boolean): Promise<void> => {
        if (on) await new Promise((done) => setTimeout(done, roof.loadMs));
        if (on && roof.failure) throw new Error(roof.failure);
        roof.isThere = on;
      };
      const guest = await board(page, extra, undefined, undefined, { roof: { switchTo } });
      guest.stand("hall");
      await advance(ROOM_SETTLE_MS + 1000);
      return { host: travellers[0]!, guest, roof };
    }

    it("moves the spawn point and the player only once it stands, whatever zones they walk through", async () => {
      const { host, guest, roof } = await plazaWithLoadedRoof();
      guest.spawns.length = 0;
      await decide(host, "roof", { carry: true });
      await advance(2000);
      await runAs(guest.page, () => guest.stand("yard"));
      await advance(2000);
      assert.deepEqual([guest.moves, guest.spawns], [[], []]);
      await advance(2000);
      assert.deepEqual([guest.moves, guest.spawns], [["roof"], ["roof"]]);
      await runAs(guest.page, () => guest.stand("roof"));
      await decide(host, "hall");
      await advance(1000);
      assert.equal(roof.isThere, true);
      await runAs(guest.page, () => guest.stand("hall"));
      await advance(1000);
      assert.equal(roof.isThere, false);
    });

    it("closes the view only once it has loaded", async () => {
      const closedAt: number[] = [];
      const veil = {
        carry: (_look: unknown, move: () => Promise<void>) => {
          closedAt.push(elapsed());
          return move();
        },
      };
      const { host, guest } = await plazaWithLoadedRoof({ veil: veil as never });
      const decidedAt = elapsed();
      await decide(host, "roof", { carry: true });
      await advance(7000);
      assert.deepEqual(guest.moves, ["roof"]);
      assert.equal(closedAt.length, 1);
      assert.ok(closedAt[0]! - decidedAt >= 5000);
    });

    it("moves nobody when it won't load, and the next decision tries both again", async () => {
      const { host, guest, roof } = await plazaWithLoadedRoof();
      guest.spawns.length = 0;
      roof.failure = "no floor";
      const from = elapsed();
      await decide(host, "roof", { carry: true });
      await advance(7000);
      assert.deepEqual([guest.moves, guest.spawns], [[], []]);
      assert.ok(linesSince(from, "Area scenery: roof didn't load (no floor)").length > 0);
      roof.failure = null;
      await decide(host, "roof", { carry: true });
      await advance(7000);
      assert.deepEqual([guest.moves, guest.spawns], [["roof"], ["roof"]]);
    });

    it("leaves a player who walked out of the doorway while it loaded where they are", async () => {
      const { host, guest } = await plazaWithLoadedRoof();
      await decide(host, "roof");
      await runAs(host.page, () => host.travel.openDoorway(true));
      await advance(500);
      await runAs(guest.page, () => guest.walkThroughDoorway());
      await advance(7000);
      assert.deepEqual(guest.moves, []);
    });

    it("moves a player once, however many times they were called there while it loaded", async () => {
      const { host, guest } = await plazaWithLoadedRoof();
      await decide(host, "roof", { carry: true });
      await runAs(host.page, () => host.travel.openDoorway(true));
      await advance(500);
      for (let entry = 0; entry < 3; entry++) await runAs(guest.page, () => guest.walkThroughDoorway());
      await advance(7000);
      assert.deepEqual(guest.moves, ["roof"]);
    });

    it("can't be where a room starts", async () => {
      const { network } = await plaza(1);
      const part = { switchTo: () => Promise.resolve() };
      await assert.rejects(
        board(network.page(playerOf(0).uid), {}, undefined, undefined, { hall: part }),
        /initial is "hall", which loads on demand/,
      );
    });
  });

  it("names every problem in its options at once", async () => {
    const { network } = await plaza(1);
    const page = network.page(playerOf(0).uid);
    await assert.rejects(
      board(page, {
        path: "",
        initial: "cellar" as AreaName,
        settleMs: -1,
        areas: { hall: { arrival: { point: vec(Number.NaN, 0, 0), yaw: 0 } } } as unknown as Record<AreaName, TravelArea>,
      }),
      (error: Error) =>
        ["path is empty", 'initial is "cellar"', "hall's arrival point", "hall has no presence zone", "settleMs is -1"].every(
          (part) => error.message.includes(part),
        ),
    );
  });
});
