import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import {
  CONTROL_SCHEMES,
  type MountOptions,
  type Mounts,
  type MountTiming,
  NEUTRAL_INTENTS,
  rebindControls,
  wireMounts,
} from "../src/features/index.ts";
import { PRESS_KEPT_MS } from "../src/net/index.ts";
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
} from "./support/fakeRoom.ts";
import { type GraphMessage, recordGraphMessages } from "./support/graphMessages.ts";

type SendToGraph = (id: string, data: unknown) => Promise<void>;

const TIMING = { beatSeconds: 2, silentReleaseAfterSeconds: 8, homeAfterSeconds: 30 };
const GRAPHS = ["mount-a", "mount-b"];
const KEY_CODES = {
  UpArrow: 273,
  DownArrow: 274,
  RightArrow: 275,
  LeftArrow: 276,
  Return: 13,
  F: 102,
  Backspace: 8,
  Space: 32,
};

// every wiring reads the scheme's desktop keys by the app's names
beforeEach(() => {
  Object.defineProperty(globalThis, "BS", {
    configurable: true,
    value: {
      KeyCode: KEY_CODES,
      ButtonType: { PRIMARY: 2, SECONDARY: 3, TRIGGER_ACTION: 6 },
      HandSide: { LEFT: 0, RIGHT: 1 },
    },
  });
});
afterEach(() => {
  closeRooms();
  Reflect.deleteProperty(globalThis, "BS");
});

// a mount's root as the page knows it, where its drive graph's Send Page Message lands
class FakeBody {
  private readonly listeners = new Set<(event: { detail: string }) => void>();
  On(_event: string, listener: (event: { detail: string }) => void): void {
    this.listeners.add(listener);
  }
  Off(_event: string, listener: (event: { detail: string }) => void): void {
    this.listeners.delete(listener);
  }
  say(text: string): void {
    for (const listener of this.listeners) listener({ detail: text });
  }
}

interface Stable {
  network: Network;
  pages: FakePage[];
  mounts: Mounts[];
  // what each page's scene graphs were sent, and which of the app's controls each page has blocked and every block call
  graph: Map<string, GraphMessage[]>;
  blocked: Map<string, Set<string>>;
  blockCalls: Map<string, [string, boolean][]>;
  bodies: Map<string, FakeBody[]>;
}

const BLOCKERS = [
  "SetBlockLeftThumbstick",
  "SetBlockRightThumbstick",
  "SetBlockRightPrimary",
  "SetBlockRightSecondary",
  "SetBlockLeftTrigger",
  "SetBlockRightTrigger",
];
const STEER_BLOCKS = ["SetBlockLeftThumbstick", "SetBlockRightPrimary", "SetBlockRightSecondary"];

// the app's side of one page's scene: the graphs it messages and the blocks it holds, minus any setter an older app lacks
function wire(
  world: Stable,
  page: FakePage,
  options: Partial<MountOptions> = {},
  lacking: string[] = [],
  around: (send: SendToGraph) => SendToGraph = (send) => send,
): Promise<Mounts> {
  world.graph.set(page.uid, []);
  world.blocked.set(page.uid, new Set());
  world.blockCalls.set(page.uid, []);
  world.bodies.set(
    page.uid,
    GRAPHS.map(() => new FakeBody()),
  );
  const setters = BLOCKERS.filter((setter) => !lacking.includes(setter)).map((setter) => [
    setter,
    (on: boolean): Promise<void> => {
      world.blockCalls.get(page.uid)!.push([setter, on]);
      if (on) world.blocked.get(page.uid)!.add(setter);
      else world.blocked.get(page.uid)!.delete(setter);
      return Promise.resolve();
    },
  ]);
  Object.assign(page.scene, {
    SendToVisualScripting: around(recordGraphMessages(world.graph.get(page.uid)!)),
    ...Object.fromEntries(setters),
  });
  for (const setter of lacking) Reflect.deleteProperty(page.scene, setter);
  const bodies = world.bodies.get(page.uid)! as unknown as BS.GameObject[];
  const all = { path: "stable.mounts", tag: "stable", graphs: GRAPHS, bodies, timing: TIMING, ...options };
  return runAs(page, () => wireMounts(page.scene as unknown as BS.Scene, page.store, page.game, all));
}

async function wiredOn(network: Network, pages: FakePage[], options: Partial<MountOptions> = {}): Promise<Stable> {
  const world: Stable = {
    network,
    pages,
    mounts: [],
    graph: new Map(),
    blocked: new Map(),
    blockCalls: new Map(),
    bodies: new Map(),
  };
  for (const page of pages) world.mounts.push(await wire(world, page, options));
  return world;
}

async function stable(count: number, options: Partial<MountOptions> = {}): Promise<Stable> {
  const network = await arcadeRoom(count);
  const world = await wiredOn(
    network,
    [...Array(count).keys()].map((index) => network.page(playerOf(index).uid)),
    options,
  );
  await advance(1000);
  return world;
}

// the player's page loads again while they stay in the world, as a reload does
async function reload(world: Stable, index: number, around?: (send: SendToGraph) => SendToGraph): Promise<void> {
  const old = world.pages[index]!;
  old.dead = true;
  world.network.members = world.network.members.filter((member) => member.uid !== old.uid);
  const page = await join(world.network, playerOf(index), BUILD);
  world.pages[index] = page;
  world.mounts[index] = await wire(world, page, {}, [], around);
}

const act = (page: FakePage, work: () => unknown): Promise<unknown> => runAs(page, work);
const sent = (stable: Stable, page: FakePage, id: string): GraphMessage[] =>
  stable.graph.get(page.uid)!.filter((message) => message.id === id);
// what steering sent, leaving out the zeros that go with every get on and off
const steered = (stable: Stable, page: FakePage, id: string): GraphMessage[] => {
  const all = stable.graph.get(page.uid)!;
  const rideAt = new Set(all.filter((message) => message.id.endsWith(":ride")).map((message) => message.at));
  return sent(stable, page, id).filter((message) => message.data !== 0 || !rideAt.has(message.at));
};
const DRIVE = ["moveX", "moveY", "turn", "jump", "action"];
const riders = ({ mounts }: Stable, mount: number): (string | null)[] => mounts.map((each) => each.view(mount).rider);

async function mounted(count: number, riderIndex: number, options: Partial<MountOptions> = {}): Promise<Stable> {
  const world = await stable(count, options);
  await act(world.pages[riderIndex]!, () => world.mounts[riderIndex]!.ride(0));
  await advance(3000);
  return world;
}

// player 2 acts just before the host leaves, and the record reaches player 1, who hosts next, only after the handover
async function handOverAfter(world: Stable, work: () => unknown): Promise<void> {
  const { network, pages } = world;
  network.stateDelays = (page, path) => (page === pages[1] && path.startsWith("stable.mounts") ? 300 : 0);
  await act(pages[2]!, work);
  await advance(50);
  await leave(network, pages[0]!.uid);
  await advance(5000);
  assert.equal(pages[1]!.game.host, pages[1]!.uid);
}

describe("a mount's rider lock", () => {
  it("is granted through the host, shown on every page, and gets the rider on through the mount's graph", async () => {
    const world = await mounted(3, 1);
    const { pages, mounts, blocked } = world;
    assert.deepEqual(riders(world, 0), [pages[1]!.uid, pages[1]!.uid, pages[1]!.uid]);
    assert.deepEqual(
      mounts.map((each) => each.view(0).mine),
      [false, true, false],
    );
    assert.equal(mounts[2]!.view(0).riderName, "Player 1");
    assert.equal(mounts[1]!.riding(), 0);
    assert.deepEqual(
      sent(world, pages[1]!, "mount-a:ride").map((message) => message.data),
      [1],
    );
    assert.deepEqual(sent(world, pages[2]!, "mount-a:ride"), [], "only the rider's own graph seats anyone");
    assert.deepEqual([...blocked.get(pages[1]!.uid)!].sort(), STEER_BLOCKS);
  });

  it("is granted to a world wired without bodies or resendSeconds, which hears no rider leave the seat", async () => {
    const timing: MountTiming = { ...TIMING };
    const world = await mounted(2, 1, { bodies: undefined, timing });
    const { pages, mounts } = world;
    assert.deepEqual(riders(world, 0), [pages[1]!.uid, pages[1]!.uid]);
    await act(pages[1]!, () => world.bodies.get(pages[1]!.uid)![0]!.say("mount-a:left"));
    assert.equal(mounts[1]!.riding(), 0);
  });

  it("goes to one of two players asking at once, and the other is turned down and stops asking", async () => {
    const world = await stable(3);
    const { pages, mounts } = world;
    const from = elapsed();
    await act(pages[1]!, () => mounts[1]!.ride(0));
    await act(pages[2]!, () => mounts[2]!.ride(0));
    await advance(8000);
    const rider = mounts[0]!.view(0).rider;
    assert.ok(rider === pages[1]!.uid || rider === pages[2]!.uid);
    assert.deepEqual(riders(world, 0), [rider, rider, rider]);
    const loser = rider === pages[1]!.uid ? 2 : 1;
    assert.equal(mounts[loser]!.riding(), null);
    assert.equal(mounts[loser]!.view(0).asking, false);
    assert.equal(sent(world, pages[loser]!, "mount-a:ride").length, 0);
    assert.equal(linesSince(from, "Mount 0: the host turned down").length, 1, "turned down once, never asked again");
  });

  it("goes to a rider who gets off one mount and onto another before the room shows the first one free", async () => {
    const world = await mounted(2, 1);
    const { pages, mounts } = world;
    // the queue rechecks its presses twice a second, so switches this far apart meet every moment of that beat
    for (let onto = 1; onto <= 20; onto++) {
      await act(pages[1]!, () => {
        mounts[1]!.dismount();
        mounts[1]!.ride(onto % 2);
      });
      await advance(1025);
      assert.equal(mounts[1]!.riding(), onto % 2, `switch ${onto}`);
      assert.deepEqual(riders(world, (onto + 1) % 2), [null, null]);
    }
  });

  it("holds no mount for a player who clicks a second one before the first answers", async () => {
    const world = await stable(2);
    const { pages, mounts } = world;
    await act(pages[1]!, () => {
      mounts[1]!.ride(0);
      mounts[1]!.ride(1);
    });
    await advance(3000);
    assert.equal(mounts[1]!.riding(), 1);
    assert.deepEqual(
      [riders(world, 0), riders(world, 1)],
      [
        [null, null],
        [pages[1]!.uid, pages[1]!.uid],
      ],
    );
  });

  it("seats the host at once while the app has yet to say who owns the world", async () => {
    const network = await arcadeRoom(1);
    const host = network.page(playerOf(0).uid);
    host.scene.GetRoomInfo = () => new Promise(() => {});
    const world = await wiredOn(network, [host]);
    await act(host, () => world.mounts[0]!.ride(1));
    await advance(500);
    assert.equal(world.mounts[0]!.riding(), 1);
    assert.equal(world.mounts[0]!.view(1).rider, host.uid);
  });

  it("doesn't ask for a mount the page sees ridden, nor a second mount for a rider", async () => {
    const world = await mounted(3, 1);
    const { network, pages, mounts } = world;
    const asks = network.oneShots.filter((shot) => shot.tag === "stable:ask").length;
    const from = elapsed();
    await act(pages[2]!, () => mounts[2]!.ride(0));
    await act(pages[1]!, () => mounts[1]!.ride(1));
    await advance(3000);
    assert.equal(network.oneShots.filter((shot) => shot.tag === "stable:ask").length, asks);
    assert.equal(linesSince(from, "Player 1 is riding it").length, 1);
    assert.equal(linesSince(from, "already rides mount 0").length, 1);
    assert.equal(mounts[0]!.view(1).rider, null);
  });

  it("frees the mount when the rider gets off, stands them up and gives the controls back", async () => {
    const world = await mounted(3, 1);
    const { pages, mounts, blocked } = world;
    await act(pages[1]!, () => mounts[1]!.dismount());
    assert.equal(mounts[1]!.riding(), null, "off at once on the rider's own page");
    assert.deepEqual(
      sent(world, pages[1]!, "mount-a:ride").map((message) => message.data),
      [1, 0],
    );
    assert.deepEqual([...blocked.get(pages[1]!.uid)!], []);
    await advance(3000);
    assert.deepEqual(riders(world, 0), [null, null, null]);
    await act(pages[2]!, () => mounts[2]!.ride(0));
    await advance(3000);
    assert.deepEqual(riders(world, 0), [pages[2]!.uid, pages[2]!.uid, pages[2]!.uid], "the next player can ride");
  });

  it("tells the rider's page each time its player gets on or off, by dismount or by exit", async () => {
    const world = await stable(2);
    const { pages, mounts } = world;
    const heard: (number | null)[] = [];
    const stopHearing = mounts[1]!.onRidingChange((mount) => heard.push(mount));
    await act(pages[1]!, () => mounts[1]!.ride(0));
    await advance(3000);
    await act(pages[1]!, () => mounts[1]!.dismount());
    await advance(3000);
    await act(pages[1]!, () => mounts[1]!.ride(0));
    await advance(3000);
    await act(pages[1]!, () => mounts[1]!.steer({ ...NEUTRAL_INTENTS, exit: true }));
    stopHearing();
    await act(pages[1]!, () => mounts[1]!.ride(0));
    await advance(3000);
    assert.deepEqual(heard, [0, null, 0, null]);
  });

  it("gets the rider off when they press exit", async () => {
    const world = await mounted(2, 1);
    const { pages, mounts } = world;
    await act(pages[1]!, () => mounts[1]!.steer({ ...NEUTRAL_INTENTS, exit: true }));
    await advance(3000);
    assert.deepEqual(riders(world, 0), [null, null]);
  });

  it("frees the mount of a rider who leaves the world", async () => {
    const world = await mounted(3, 2);
    const { network, pages, mounts } = world;
    const from = elapsed();
    crash(network, pages[2]!.uid);
    await advance(3000);
    assert.deepEqual([mounts[0]!.view(0).rider, mounts[1]!.view(0).rider], [null, null]);
    assert.equal(linesSince(from, "Mount 0: the host frees it from").length, 1);
  });

  it("frees the mount of a rider whose page goes quiet, and that page gets them off when it wakes", async () => {
    const world = await mounted(2, 1);
    const { pages, mounts } = world;
    pages[1]!.stalled = true;
    await advance((TIMING.silentReleaseAfterSeconds - 2) * 1000);
    assert.equal(mounts[0]!.view(0).rider, pages[1]!.uid, "a short silence is not leaving");
    await advance(4000);
    assert.equal(mounts[0]!.view(0).rider, null);
    pages[1]!.stalled = false;
    await advance(4000);
    assert.equal(mounts[1]!.riding(), null);
    assert.deepEqual(
      sent(world, pages[1]!, "mount-a:ride").map((message) => message.data),
      [1, 0],
    );
  });

  it("keeps the rider through a host handover, and the new host frees them once they go quiet", async () => {
    const world = await mounted(3, 2);
    const { network, pages, mounts } = world;
    crash(network, pages[0]!.uid);
    await advance(12_000);
    assert.equal(pages[1]!.game.host, pages[1]!.uid, "the next in line hosts");
    assert.equal(mounts[1]!.view(0).rider, pages[2]!.uid, "the rider's beats kept the lock through the handover");
    assert.equal(mounts[2]!.riding(), 0);
    pages[2]!.stalled = true;
    await advance((TIMING.silentReleaseAfterSeconds + 2) * 1000);
    assert.equal(mounts[1]!.view(0).rider, null);
  });

  it("gets the rider off when a teleport just after getting on lands away from the seat", async () => {
    const world = await stable(2);
    const { pages, mounts } = world;
    const at = (eastMetres: number) => ({
      position: { x: eastMetres, y: 0, z: 0 },
      rotation: { x: 0, y: 0, z: 0 },
      isSpawn: false,
    });
    await act(pages[1]!, () => mounts[1]!.ride(0));
    await advance(600);
    assert.equal(mounts[1]!.riding(), 0);
    await act(pages[1]!, () => pages[1]!.scene.emit("player-teleported", at(0)));
    await act(pages[1]!, () => pages[1]!.scene.emit("player-teleported", at(1)));
    assert.equal(mounts[1]!.riding(), 0, "a teleport near the seat while settling is the seat's own");
    await advance(300);
    await act(pages[1]!, () => pages[1]!.scene.emit("player-teleported", at(10)));
    assert.equal(mounts[1]!.riding(), null, "a teleport 10 m off the seat moves the rider off");
    assert.deepEqual([...world.blocked.get(pages[1]!.uid)!], [], "every control the ride blocked is released");
    await advance(3000);
    assert.deepEqual(riders(world, 0), [null, null]);
  });

  it("gets the rider off when a teleport moves them, but not for the seat's own on getting on", async () => {
    const world = await stable(2);
    const { pages, mounts } = world;
    const teleport = { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, isSpawn: false };
    await act(pages[1]!, () => mounts[1]!.ride(0));
    await advance(600);
    await act(pages[1]!, () => pages[1]!.scene.emit("player-teleported", teleport));
    assert.equal(mounts[1]!.riding(), 0, "a teleport just after getting on is the seat's own");
    await advance(3000);
    await act(pages[1]!, () => pages[1]!.scene.emit("player-teleported", teleport));
    await advance(3000);
    assert.deepEqual(riders(world, 0), [null, null]);
  });
});

describe("a mount only some may ride", () => {
  // mount 0 is the third player's own, as a world that lets only a mount's spawner ride it would say
  const spawnerOnly = (world: () => Stable) => (mount: number, uid: string) => mount !== 0 || uid === world().pages[2]!.uid;

  it("goes to the player the world names, and another's page doesn't ask for it", async () => {
    let world: Stable | null = null;
    world = await stable(3, { mayRide: spawnerOnly(() => world!) });
    const from = elapsed();
    await act(world.pages[1]!, () => world!.mounts[1]!.ride(0));
    await advance(3000);
    assert.deepEqual(riders(world, 0), [null, null, null]);
    assert.equal(world.mounts[1]!.view(0).asking, false);
    assert.equal(linesSince(from, "Mount 0: the world lets only certain players ride it").length, 1);
    await act(world.pages[2]!, () => world!.mounts[2]!.ride(0));
    await advance(3000);
    assert.equal(riders(world, 0)[0], world.pages[2]!.uid);
  });

  it("is turned down by the host for a page that asks anyway", async () => {
    let world: Stable | null = null;
    world = await stable(3, { mayRide: spawnerOnly(() => world!) });
    const asker = world.pages[1]!;
    await act(asker, () => world!.mounts[1]!.dispose());
    world.mounts[1] = await wire(world, asker);
    const from = elapsed();
    await act(asker, () => world!.mounts[1]!.ride(0));
    await advance(3000);
    assert.deepEqual(riders(world, 0), [null, null, null]);
    assert.ok(linesSince(from, "the host turned down Player 1's ride, as the world's mayRide").length >= 1);
  });

  it("clears a refused ask within the request timeout and tells the player once", async () => {
    let world: Stable | null = null;
    world = await stable(3, { mayRide: spawnerOnly(() => world!) });
    const asker = world.pages[1]!;
    await act(asker, () => world!.mounts[1]!.dispose());
    world.mounts[1] = await wire(world, asker);
    const from = elapsed();
    await act(asker, () => world!.mounts[1]!.ride(0));
    await advance(1000);
    assert.equal(world.mounts[1]!.view(0).asking, true);
    await advance(PRESS_KEPT_MS + 1000);
    assert.equal(world.mounts[1]!.view(0).asking, false);
    assert.equal(linesSince(from, "Mount 0: the host never let this player on").length, 1);
  });
});

describe("a rider who leaves the seat on their own", () => {
  it("is got off with the controls given back when the mount's graph says so, and the mount is freed", async () => {
    const world = await mounted(3, 1);
    const { pages, mounts, blocked, bodies } = world;
    const from = elapsed();
    await act(pages[1]!, () => bodies.get(pages[1]!.uid)![0]!.say("mount-a:left"));
    assert.equal(mounts[1]!.riding(), null);
    assert.deepEqual([...blocked.get(pages[1]!.uid)!], []);
    assert.equal(linesSince(from, "its graph says the rider left the seat").length, 1);
    await advance(3000);
    assert.deepEqual(riders(world, 0), [null, null, null]);
  });

  it("isn't taken from another mount's graph, another message or a page that doesn't ride", async () => {
    const world = await mounted(3, 1);
    const { pages, mounts, bodies } = world;
    await act(pages[1]!, () => bodies.get(pages[1]!.uid)![1]!.say("mount-b:left"));
    await act(pages[1]!, () => bodies.get(pages[1]!.uid)![0]!.say("mount-a:ride"));
    await act(pages[2]!, () => bodies.get(pages[2]!.uid)![0]!.say("mount-a:left"));
    await advance(3000);
    assert.equal(mounts[1]!.riding(), 0);
    assert.deepEqual(riders(world, 0), [pages[1]!.uid, pages[1]!.uid, pages[1]!.uid]);
  });

  it("is heard no more once the page disposes its mounts", async () => {
    const world = await stable(2);
    const { pages, mounts, bodies } = world;
    await act(pages[1]!, () => mounts[1]!.dispose());
    const from = elapsed();
    await act(pages[1]!, () => bodies.get(pages[1]!.uid)![0]!.say("mount-a:left"));
    assert.equal(linesSince(from, "left the seat").length, 0);
  });
});

describe("a mount nobody rides", () => {
  it("goes home once, through the host's graph, after the idle time since its rider got off", async () => {
    const world = await mounted(2, 1);
    const { pages, mounts } = world;
    await act(pages[1]!, () => mounts[1]!.dismount());
    const freedAt = elapsed();
    await advance((TIMING.homeAfterSeconds - 3) * 1000);
    assert.deepEqual(sent(world, pages[0]!, "mount-a:home"), [], "not before the idle time");
    await advance(5000);
    const homes = sent(world, pages[0]!, "mount-a:home");
    assert.equal(homes.length, 1);
    assert.ok(homes[0]!.at - freedAt >= TIMING.homeAfterSeconds * 1000);
    await advance(TIMING.homeAfterSeconds * 2000);
    assert.equal(sent(world, pages[0]!, "mount-a:home").length, 1, "one idle stretch sends it once");
    assert.deepEqual(sent(world, pages[0]!, "mount-b:home"), [], "a mount nobody rode stays where the scene put it");
    assert.deepEqual(sent(world, pages[1]!, "mount-a:home"), [], "only the host sends it");
  });

  it("isn't sent home while ridden, and is again after its next ride", async () => {
    const world = await mounted(2, 1);
    const { pages, mounts } = world;
    await advance(TIMING.homeAfterSeconds * 2000);
    assert.deepEqual(sent(world, pages[0]!, "mount-a:home"), []);
    await act(pages[1]!, () => mounts[1]!.dismount());
    await advance((TIMING.homeAfterSeconds + 2) * 1000);
    await act(pages[1]!, () => mounts[1]!.ride(0));
    await advance(3000);
    await act(pages[1]!, () => mounts[1]!.dismount());
    await advance((TIMING.homeAfterSeconds + 2) * 1000);
    assert.equal(sent(world, pages[0]!, "mount-a:home").length, 2);
  });
});

describe("intents to the ridden mount's graph", () => {
  it("are sent on change only, at most ten a second each, the last value landing", async () => {
    const world = await mounted(2, 1);
    const { pages, mounts } = world;
    const before = world.graph.get(pages[1]!.uid)!.length;
    let frame = 0;
    // a stick swept back and forth at a headset's frame rate, a new value every frame
    const sweep = (await act(pages[1]!, () =>
      setInterval(() => {
        frame += 1;
        mounts[1]!.steer({ ...NEUTRAL_INTENTS, moveY: ((frame % 21) - 10) / 10 });
      }, 1000 / 90),
    )) as ReturnType<typeof setInterval>;
    await advance(2000);
    clearInterval(sweep);
    const last = ((frame % 21) - 10) / 10;
    await advance(500);
    const moves = steered(world, pages[1]!, "mount-a:moveY");
    assert.ok(frame > 170, "the stick changed every frame");
    assert.ok(moves.length <= 21, `${moves.length} sends in two seconds`);
    assert.equal(moves.at(-1)!.data, last);
    for (let index = 1; index < moves.length; index++) assert.ok(moves[index]!.at - moves[index - 1]!.at >= 100);
    const others = world.graph
      .get(pages[1]!.uid)!
      .slice(before)
      .filter((message) => message.id !== "mount-a:moveY" && message.id !== "mount-a:claim");
    assert.deepEqual(others, [], "intents that never changed are never sent");
  });

  it("are all zeroed as the rider gets on and again as they get off, so no last ride's stick drives the next", async () => {
    const world = await stable(2);
    const rider = world.pages[1]!;
    const zeroes = DRIVE.map((intent) => [`mount-a:${intent}`, 0]);
    await act(rider, () => world.mounts[1]!.ride(0));
    await advance(3000);
    await act(rider, () => world.mounts[1]!.steer({ ...NEUTRAL_INTENTS, turn: 1 }));
    await act(rider, () => world.mounts[1]!.dismount());
    assert.deepEqual(
      world.graph
        .get(rider.uid)!
        .filter((message) => message.id !== "mount-a:claim")
        .map((message) => [message.id, message.data]),
      [...zeroes, ["mount-a:ride", 1], ["mount-a:turn", 1], ["mount-a:ride", 0], ...zeroes],
    );
  });

  it("has the rider's graph claim the body every second while riding, and nobody else's", async () => {
    const world = await stable(2);
    const [host, rider] = world.pages as [FakePage, FakePage];
    await act(rider, () => world.mounts[1]!.ride(0));
    await advance(3000);
    const claims = sent(world, rider, "mount-a:claim");
    assert.ok(claims.length >= 2, `${claims.length} claims in three seconds`);
    for (let index = 1; index < claims.length; index++) assert.equal(claims[index]!.at - claims[index - 1]!.at, 1000);
    await act(rider, () => world.mounts[1]!.dismount());
    await advance(3000);
    assert.equal(sent(world, rider, "mount-a:claim").length, claims.length, "no claim once off");
    assert.deepEqual(sent(world, host, "mount-a:claim"), []);
  });

  it("sends a change after a quiet spell at once, and nothing at all from a page that doesn't ride", async () => {
    const world = await mounted(2, 1);
    const { pages, mounts } = world;
    const at = elapsed();
    await act(pages[1]!, () => mounts[1]!.steer({ ...NEUTRAL_INTENTS, turn: -0.5, jump: true }));
    await act(pages[0]!, () => mounts[0]!.steer({ ...NEUTRAL_INTENTS, turn: 1 }));
    await act(pages[1]!, () => mounts[1]!.steer({ ...NEUTRAL_INTENTS, turn: -0.5, jump: true }));
    assert.deepEqual(
      steered(world, pages[1]!, "mount-a:turn").map((message) => [message.data, message.at]),
      [[-0.5, at]],
    );
    assert.deepEqual(
      steered(world, pages[1]!, "mount-a:jump").map((message) => message.data),
      [1],
    );
    assert.deepEqual(
      world.graph.get(pages[0]!.uid)!.filter((message) => message.id.startsWith("mount-a:turn")),
      [],
    );
    await act(pages[1]!, () => mounts[1]!.dismount());
    await act(pages[1]!, () => mounts[1]!.steer({ ...NEUTRAL_INTENTS, turn: 1 }));
    await advance(1000);
    assert.equal(steered(world, pages[1]!, "mount-a:turn").length, 1, "nothing goes once the rider is off");
  });
});

describe("a mount's rider lock through trouble", () => {
  const record = (world: Stable, page: FakePage, value: unknown): Promise<unknown> =>
    act(page, () => world.network.apply("stable.mounts.0", value, page));

  it("stands up a player whose page reloads mid-ride, zeroes the mount's intents and frees it", async () => {
    const world = await mounted(2, 1);
    await reload(world, 1);
    const { pages, mounts } = world;
    assert.equal(mounts[1]!.riding(), null);
    assert.deepEqual(
      world.graph.get(pages[1]!.uid)!.map((message) => [message.id, message.data]),
      [["mount-a:ride", 0], ...["moveX", "moveY", "turn", "jump", "action"].map((intent) => [`mount-a:${intent}`, 0])],
    );
    assert.deepEqual(
      world.blockCalls.get(pages[1]!.uid),
      STEER_BLOCKS.map((setter) => [setter, false]),
      "the blocks a page before it left are lifted once",
    );
    await advance(3000);
    assert.deepEqual(riders(world, 0), [null, null]);
  });

  it("gets the rider off and frees the mount when the page disposes its mounts", async () => {
    const world = await mounted(2, 1);
    const { pages, mounts } = world;
    await act(pages[1]!, () => mounts[1]!.dispose());
    assert.deepEqual(
      sent(world, pages[1]!, "mount-a:ride").map((message) => message.data),
      [1, 0],
    );
    assert.deepEqual([...world.blocked.get(pages[1]!.uid)!], []);
    await advance(3000);
    assert.equal(mounts[0]!.view(0).rider, null);
  });

  it("serves no request and tends nothing once the host's page disposes its mounts", async () => {
    const world = await stable(2);
    const { pages, mounts } = world;
    await act(pages[0]!, () => mounts[0]!.dispose());
    await act(pages[1]!, () => mounts[1]!.ride(0));
    await advance(8000);
    assert.equal(mounts[1]!.riding(), null);
    assert.equal(mounts[0]!.view(0).rider, null);
  });

  it("puts back no record once the host's page disposes its mounts", async () => {
    const world = await stable(2);
    const { network, pages, mounts } = world;
    await advance(5000);
    await act(pages[0]!, () => mounts[0]!.dispose());
    const written = { ride: 7, rider: pages[1]!.uid };
    await act(pages[1]!, () => pages[1]!.scene.SpaceStateSet("stable.mounts.0", written));
    await advance(1000);
    assert.deepEqual(network.valueAt("stable.mounts.0"), written);
  });

  it("keeps the rider on through a free record any player writes, once the host puts its own back", async () => {
    const world = await mounted(3, 1);
    const { pages, mounts } = world;
    const from = elapsed();
    await record(world, pages[2]!, { ride: 1 });
    await advance(6000);
    assert.equal(mounts[1]!.riding(), 0);
    assert.deepEqual(riders(world, 0), [pages[1]!.uid, pages[1]!.uid, pages[1]!.uid]);
    assert.deepEqual(
      sent(world, pages[1]!, "mount-a:ride").map((message) => message.data),
      [1],
      "never stood up",
    );
    assert.equal(linesSince(from, "the host turned down").length, 0);
  });

  it("gets the rider back on when the host's record comes back only after they got off", async () => {
    const world = await mounted(3, 1);
    const { network, pages, mounts } = world;
    network.writeDelay = (page, path) => (page === pages[0] && path.startsWith("stable.mounts") ? 4000 : 0);
    await record(world, pages[2]!, { ride: 1 });
    await advance(3500);
    assert.equal(mounts[1]!.riding(), null, "a record that stays free gets the rider off");
    await advance(3000);
    assert.equal(mounts[1]!.riding(), 0);
    assert.deepEqual(
      sent(world, pages[1]!, "mount-a:ride").map((message) => message.data),
      [1, 0, 1],
    );
    assert.deepEqual(riders(world, 0), [pages[1]!.uid, pages[1]!.uid, pages[1]!.uid]);
  });

  for (const [waitMs, after] of [
    [0, ""],
    [18_700, ", after the new host's resend had come due"],
  ] as const) {
    it(`keeps a ride the old host granted as it handed over${after}`, async () => {
      const world = await stable(3);
      const { pages, mounts } = world;
      await advance(waitMs);
      await handOverAfter(world, () => mounts[2]!.ride(0));
      assert.equal(mounts[2]!.riding(), 0);
      assert.deepEqual([mounts[1]!.view(0).rider, mounts[2]!.view(0).rider], [pages[2]!.uid, pages[2]!.uid]);
    });
  }

  it("gives the host the mount of a rider who just left while the app has yet to say who owns the world", async () => {
    const network = await arcadeRoom(2);
    const pages = [0, 1].map((index) => network.page(playerOf(index).uid));
    const host = pages[0]!;
    let answerOwner: (info: { ok: true; world: { isOwner: boolean } }) => void = () => {};
    host.scene.GetRoomInfo = () => new Promise((resolve) => (answerOwner = resolve));
    const world = await wiredOn(network, pages);
    await act(pages[1]!, () => world.mounts[1]!.ride(0));
    await advance(3000);
    crash(network, pages[1]!.uid);
    await advance(50);
    await act(host, () => world.mounts[0]!.ride(0));
    answerOwner({ ok: true, world: { isOwner: false } });
    await advance(50);
    assert.equal(world.mounts[0]!.view(0).asking, true, "a seat the leaver still holds is no reason to stop asking");
    await advance(3000);
    assert.equal(world.mounts[0]!.riding(), 0);
    assert.equal(world.mounts[0]!.view(0).rider, host.uid);
  });

  it("gives the mount to a player who clicks it just after its rider left the world", async () => {
    const world = await mounted(3, 1);
    const { network, pages, mounts } = world;
    crash(network, pages[1]!.uid);
    await advance(50);
    await act(pages[2]!, () => mounts[2]!.ride(0));
    assert.equal(mounts[2]!.view(0).asking, true);
    await advance(8000);
    assert.equal(mounts[2]!.riding(), 0);
    assert.equal(mounts[2]!.view(0).asking, false);
    assert.deepEqual([mounts[0]!.view(0).rider, mounts[2]!.view(0).rider], [pages[2]!.uid, pages[2]!.uid]);
  });
});

describe("the app's controls while riding", () => {
  it("blocks what the rider's scheme takes over (the right stick for twin-stick) but never a trigger it reads", async () => {
    const twin = await mounted(2, 1, { scheme: "twin-stick" });
    assert.deepEqual([...twin.blocked.get(twin.pages[1]!.uid)!].sort(), [...STEER_BLOCKS, "SetBlockRightThumbstick"].sort());
    closeRooms();
    const throttle = await mounted(2, 1, { scheme: "throttle" });
    assert.deepEqual([...throttle.blocked.get(throttle.pages[1]!.uid)!].sort(), STEER_BLOCKS);
    assert.ok(
      throttle.blockCalls.get(throttle.pages[1]!.uid)!.every(([setter]) => !setter.endsWith("Trigger")),
      "the throttle's trigger is never blocked",
    );
  });

  it("blocks what an older app can, and warns once about the rest", async () => {
    const world = await stable(2);
    const { pages } = world;
    const from = elapsed();
    await act(pages[1]!, () => world.mounts[1]!.dispose());
    world.mounts[1] = await wire(world, pages[1]!, {}, ["SetBlockRightPrimary"]);
    for (let ride = 0; ride < 2; ride++) {
      await act(pages[1]!, () => world.mounts[1]!.ride(0));
      await advance(3000);
      await act(pages[1]!, () => world.mounts[1]!.dismount());
      await advance(3000);
    }
    assert.ok(world.blockCalls.get(pages[1]!.uid)!.some(([setter, on]) => setter === "SetBlockLeftThumbstick" && on));
    assert.equal(linesSince(from, "WARN", "inputBlocking", "SetBlockRightPrimary").length, 1);
  });

  it("turns down a send rate that isn't a positive number, saying which", async () => {
    const network = await arcadeRoom(1);
    const page = network.page(playerOf(0).uid);
    const bodies = GRAPHS.map(() => new FakeBody() as unknown as BS.GameObject);
    for (const sendsPerSecond of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
      const options = { path: "stable.mounts", tag: "stable", graphs: GRAPHS, bodies, sendsPerSecond };
      await assert.rejects(
        runAs(page, () => wireMounts(page.scene as unknown as BS.Scene, page.store, page.game, options)),
        /sendsPerSecond/,
      );
    }
  });
});

describe("one wiring's options", () => {
  const wireWith = async (options: Partial<MountOptions>): Promise<Mounts> => {
    const network = await arcadeRoom(1);
    const page = network.page(playerOf(0).uid);
    const bodies = GRAPHS.map(() => new FakeBody() as unknown as BS.GameObject);
    const all = { path: "stable.mounts", tag: "stable", graphs: GRAPHS, bodies, ...options };
    return runAs(page, () => wireMounts(page.scene as unknown as BS.Scene, page.store, page.game, all));
  };

  it("turns down two control schemes, as one wiring blocks and reads one", async () => {
    const two = ["steer", "twin-stick"] as unknown as MountOptions["scheme"];
    await assert.rejects(wireWith({ scheme: two }), /scheme is a list of 2, and one wireMounts takes one control scheme/);
  });

  it("turns down bodies that don't match the graphs one for one", async () => {
    const bodies = [new FakeBody() as unknown as BS.GameObject];
    await assert.rejects(wireWith({ bodies }), /bodies holds 1 objects for 2 graphs/);
  });
});

describe("the rider's desktop keys", () => {
  it("pass the scheme's desktop keys to the graph and leave the controller to it", async () => {
    const world = await mounted(2, 1);
    const rider = world.pages[1]!;
    await act(rider, () => rider.scene.emit("key-press", { key: KEY_CODES.UpArrow }));
    await act(rider, () => rider.scene.emit("controller-axis-update", { hand: 0, x: 1, y: 0 }));
    await act(rider, () => rider.scene.emit("button-pressed", { button: 2, side: 1 }));
    await advance(500);
    assert.deepEqual(
      steered(world, rider, "mount-a:moveY").map((message) => message.data),
      [1],
    );
    assert.deepEqual(steered(world, rider, "mount-a:turn"), [], "the stick is the graph's to read");
    assert.deepEqual(steered(world, rider, "mount-a:jump"), [], "so is the A button");
    await act(rider, () => rider.scene.emit("key-press", { key: KEY_CODES.Backspace }));
    assert.equal(world.mounts[1]!.riding(), null, "the exit key still gets the rider off");
  });

  it("merge with a held wheel's turn into one send, the keys' turn back once it is let go", async () => {
    const world = await mounted(2, 1);
    const rider = world.pages[1]!;
    const mounts = world.mounts[1]!;
    await act(rider, () => rider.scene.emit("key-press", { key: KEY_CODES.UpArrow }));
    await act(rider, () => rider.scene.emit("key-press", { key: KEY_CODES.LeftArrow }));
    await advance(500);
    await act(rider, () => mounts.holdTurn(0.5));
    await advance(500);
    await act(rider, () => rider.scene.emit("key-release", { key: KEY_CODES.UpArrow }));
    await advance(500);
    await act(rider, () => mounts.holdTurn(null));
    await advance(500);
    assert.deepEqual(
      steered(world, rider, "mount-a:turn").map((message) => message.data),
      [-1, 0.5, -1],
      "the wheel's turn stands in for the keys' while held, and the keys' own returns on release",
    );
    assert.deepEqual(
      steered(world, rider, "mount-a:moveY").map((message) => message.data),
      [1, 0],
      "the keys' throttle carries on beside the wheel",
    );
  });

  it("turn down a scheme on the app's own keys and leave nothing running", async () => {
    const world = await mounted(2, 1);
    const [host, rider] = world.pages as [FakePage, FakePage];
    await act(rider, () => world.mounts[1]!.dismount());
    await act(host, () => world.mounts[0]!.dispose());
    const scheme = rebindControls(CONTROL_SCHEMES.steer, { keyButtons: { jump: ["Space"] } });
    await assert.rejects(wire(world, host, { scheme }), /"Space" \(bound to jump\) is the app's own desktop key/);
    await advance((TIMING.homeAfterSeconds + 5) * 1000);
    assert.deepEqual(world.graph.get(host.uid), [], "the host's page sends its graphs nothing, home included");
  });

  it("are read no more once the page disposes its mounts", async () => {
    const world = await mounted(2, 1);
    const rider = world.pages[1]!;
    await act(rider, () => world.mounts[1]!.dispose());
    await act(rider, () => rider.scene.emit("key-press", { key: KEY_CODES.UpArrow }));
    await advance(500);
    assert.deepEqual(steered(world, rider, "mount-a:moveY"), []);
  });
});

describe("a mount's record kept current by the host", () => {
  it("is freed on every page when the old host freed it as it handed over", async () => {
    const world = await mounted(3, 2);
    const { mounts } = world;
    await handOverAfter(world, () => mounts[2]!.dismount());
    assert.deepEqual([mounts[1]!.view(0).rider, mounts[2]!.view(0).rider], [null, null]);
  });

  it("reaches the room on the host's next resend when the app gave up on its write", async () => {
    const world = await stable(2, { timing: { ...TIMING, resendSeconds: 4 } });
    const { network, pages, mounts } = world;
    let refused = false;
    network.stateError = (page, path) => {
      if (refused || page !== pages[0] || path !== "stable.mounts.0") return null;
      refused = true;
      return "server_error";
    };
    await act(pages[1]!, () => mounts[1]!.ride(0));
    await advance(3000);
    assert.equal(mounts[1]!.riding(), null, "the grant never reached the room");
    await advance(4000);
    assert.equal(mounts[1]!.riding(), 0);
    assert.equal(network.valueAt("stable.mounts.0.rider"), pages[1]!.uid);
  });
});

describe("a new visit", () => {
  it("sends every mount home through this page's graph and frees any record left ridden", async () => {
    const world = await mounted(2, 1);
    const { pages, mounts } = world;
    crash(world.network, pages[1]!.uid);
    await act(pages[0]!, () => mounts[0]!.newVisit());
    assert.deepEqual(
      GRAPHS.map((graph) => sent(world, pages[0]!, `${graph}:home`).map((message) => message.data)),
      [[1], [1]],
    );
    await advance(1000);
    assert.equal(mounts[0]!.view(0).rider, null);
  });

  it("sends a mount home again on the host's later tend, as a graph whose seat was still taken ignores the first", async () => {
    const world = await mounted(2, 1);
    const { pages, mounts } = world;
    crash(world.network, pages[1]!.uid);
    await act(pages[0]!, () => mounts[0]!.newVisit());
    const freedAt = elapsed();
    await advance((TIMING.homeAfterSeconds + 3) * 1000);
    const homes = sent(world, pages[0]!, "mount-a:home");
    assert.equal(homes.length, 2);
    assert.ok(homes[1]!.at - freedAt >= TIMING.homeAfterSeconds * 1000, "the retry waits out the idle time");
    await advance(TIMING.homeAfterSeconds * 2000);
    assert.equal(sent(world, pages[0]!, "mount-a:home").length, 2, "the retry is sent once for the ride");
    assert.equal(sent(world, pages[0]!, "mount-b:home").length, 1, "a mount nobody rode gets only the visit's home");
  });

  it("gets this page's own rider off first, so the graph's home finds the seat empty", async () => {
    const world = await mounted(2, 0);
    const { pages, mounts } = world;
    await act(pages[0]!, () => mounts[0]!.newVisit());
    assert.equal(mounts[0]!.riding(), null);
    const order = world.graph.get(pages[0]!.uid)!.map((message) => [message.id, message.data]);
    assert.ok(
      order.findIndex(([id, data]) => id === "mount-a:ride" && data === 0) < order.findIndex(([id]) => id === "mount-a:home"),
    );
  });

  it("sends home only once its rider's unseating has landed, and settles after both", async () => {
    const world = await hostRiding();
    delayRideMessages(world);
    assert.deepEqual(await resetSettles(world, 0, 500, 1000), [false, true]);
    assertUnseatedBeforeHome(world);
  });

  it("waits on an unseating a dismount just before it started, and settles after both", async () => {
    const world = await hostRiding();
    delayRideMessages(world);
    await act(world.pages[0]!, () => world.mounts[0]!.dismount());
    assert.deepEqual(await resetSettles(world, 0, 500, 1000), [false, true]);
    assertUnseatedBeforeHome(world);
  });

  it("waits on the unseating a page loaded mid-ride sends, and settles after both", async () => {
    const world = await mounted(2, 1);
    await reload(world, 1, slowRides);
    assert.deepEqual(await resetSettles(world, 0, 500, 1000, 1), [false, true]);
    assertUnseatedBeforeHome(world, 1);
  });

  it("settles only once the host's freed record has landed, so resetGame can keep a leaving page alive for it", async () => {
    const world = await mounted(2, 1);
    crash(world.network, world.pages[1]!.uid);
    assert.deepEqual(await resetSettles(world, 1000, 500, 1000), [false, true]);
    assert.equal(world.network.valueAt("stable.mounts.0.rider"), null);
  });

  it("settles only once a riding host's own release has landed", async () => {
    const world = await hostRiding();
    assert.deepEqual(await resetSettles(world, 1000, 500, 2500), [false, true]);
    assert.equal(world.network.valueAt("stable.mounts.0.rider"), null);
  });

  it("settles only once a release already on its way when the reset starts has landed", async () => {
    const world = await hostRiding();
    world.network.writeDelay = (page, path) => (page === world.pages[0] && path.startsWith("stable.mounts") ? 1000 : 0);
    await act(world.pages[0]!, () => world.mounts[0]!.dismount());
    assert.deepEqual(await resetSettles(world, 1000, 200, 3000), [false, true]);
    assert.equal(world.network.valueAt("stable.mounts.0.rider"), null);
  });

  it("settles a riding host's reset only once its release lands, even across a resend", async () => {
    const world = await hostRiding();
    assert.deepEqual(await resetSettles(world, 15_000, 12_000, 30_000), [false, true]);
    assert.equal(world.network.valueAt("stable.mounts.0.rider"), null);
  });

  it("drops a ride asked for before it, so the host's late grant leaves the player standing and the mount free", async () => {
    await assertLateGrantDropped([0]);
  });

  it("keeps a ride an earlier reset dropped across a later one, so its late grant still leaves the mount free", async () => {
    await assertLateGrantDropped([0, null]);
  });

  it("keeps each ride two resets dropped on different mounts, so both late grants leave their mounts free", async () => {
    await assertLateGrantDropped([0, 1]);
  });

  it("turns down a ride asked for while it settles, so no grant lands on the mount it reports free", async () => {
    const world = await stable(2);
    const { pages, mounts } = world;
    delayHostWrites(world, 1000);
    let landed: unknown;
    const reset = act(pages[0]!, async () => {
      landed = await mounts[0]!.newVisit();
    });
    await advance(100);
    await act(pages[1]!, () => mounts[1]!.ride(0));
    // a grant written during the reset lands a write delay after it settles, before the ask's resend could be served
    await advance(2400);
    await reset;
    assert.equal(landed, true);
    assert.equal(mounts[1]!.riding(), null);
    assert.deepEqual(riders(world, 0), [null, null]);
  });

  it("shares one reset between calls that overlap, so neither settles before the rider is freed", async () => {
    const world = await mounted(2, 1, { timing: { ...TIMING, resendSeconds: 4 } });
    const { network, pages, mounts } = world;
    network.writeDelay = (page, path) => (page === pages[0] && path.startsWith("stable.mounts") ? 15_000 : 0);
    // a resend goes out meanwhile, so each reset's free record waits behind it in the app's write queue
    await advance(4000);
    const settled = [false, false];
    for (const call of [0, 1]) {
      void act(pages[0]!, () => mounts[0]!.newVisit()).then(() => {
        settled[call] = true;
      });
      await advance(100);
    }
    while (network.valueAt("stable.mounts.0.rider") !== null) {
      assert.deepEqual(settled, [false, false]);
      await advance(100);
    }
    await advance(30_000);
    assert.deepEqual(settled, [true, true]);
  });

  it("waits in an abandoned room for this page's claim to land, then frees the record its last rider left", async () => {
    const world = await mounted(2, 1);
    const { network, pages } = world;
    crash(network, pages[1]!.uid);
    crash(network, pages[0]!.uid);
    const joiner = await join(network, playerOf(2), BUILD);
    const mounts = await wire(world, joiner);
    assert.equal(joiner.game.host, pages[0]!.uid);
    let settled: [unknown, unknown] | null = null;
    void act(joiner, () => mounts.newVisit()).then((landed) => {
      settled = [landed, network.valueAt("stable.mounts.0.rider")];
    });
    await advance(10_000);
    assert.equal(joiner.game.host, joiner.uid);
    assert.deepEqual(settled, [true, null]);
  });

  it("tries a release the app refuses once more, then warns once and settles false", async () => {
    const world = await mounted(2, 1);
    const { network, pages, mounts } = world;
    crash(network, pages[1]!.uid);
    network.stateError = (page, path) => (page === pages[0] && path === "stable.mounts.0" ? "server_error" : null);
    const from = elapsed();
    let landed: unknown;
    await act(pages[0]!, async () => {
      landed = await mounts[0]!.newVisit();
    });
    assert.equal(landed, false);
    assert.equal(linesSince(from, "turned down the free record of mount 0 twice").length, 1);
    assert.equal(network.valueAt("stable.mounts.0.rider"), pages[1]!.uid);
  });
});

function delayHostWrites(world: Stable, delayMs: number): void {
  world.network.writeDelay = (page, path) => (page === world.pages[0] && path.startsWith("stable.mounts") ? delayMs : 0);
}

// a player asks for each mount given (none for null), resetting their visit after each before the host's slowed grant lands, and is left standing with every mount free
async function assertLateGrantDropped(asks: (number | null)[]): Promise<void> {
  const world = await stable(2);
  const { pages, mounts } = world;
  delayHostWrites(world, 1000);
  for (const mount of asks) {
    if (mount !== null) await act(pages[1]!, () => mounts[1]!.ride(mount));
    await advance(200);
    await act(pages[1]!, () => mounts[1]!.newVisit());
  }
  assert.deepEqual(
    [...GRAPHS.keys()].map((mount) => mounts[1]!.view(mount).asking),
    [false, false],
  );
  await advance(5000);
  assert.equal(mounts[1]!.riding(), null);
  for (const [mount, graph] of GRAPHS.entries()) {
    assert.deepEqual(riders(world, mount), [null, null]);
    assert.deepEqual(sent(world, pages[1]!, `${graph}:ride`), []);
  }
}

// resets the host's visit with its mount writes delayed, and says whether the reset settled before and after they land
async function resetSettles(
  world: Stable,
  delayMs: number,
  beforeMs: number,
  afterMs: number,
  index = 0,
): Promise<[boolean, boolean]> {
  const { network, pages, mounts } = world;
  network.writeDelay = (page, path) => (page === pages[0] && path.startsWith("stable.mounts") ? delayMs : 0);
  let settled = false;
  void act(pages[index]!, () => mounts[index]!.newVisit()).then(() => {
    settled = true;
  });
  await advance(beforeMs);
  const early = settled;
  await advance(afterMs);
  return [early, settled];
}

// holds every ride message to a graph back a second, as a busy app might
const slowRides =
  (send: SendToGraph): SendToGraph =>
  (id, data) =>
    id.endsWith(":ride") ? new Promise((resolve) => setTimeout(() => resolve(send(id, data)), 1000)) : send(id, data);

function delayRideMessages(world: Stable): void {
  Object.assign(world.pages[0]!.scene, {
    SendToVisualScripting: slowRides(recordGraphMessages(world.graph.get(world.pages[0]!.uid)!)),
  });
}

function assertUnseatedBeforeHome(world: Stable, index = 0): void {
  const order = world.graph.get(world.pages[index]!.uid)!.map((message) => [message.id, message.data]);
  const unseated = order.findIndex(([id, data]) => id === "mount-a:ride" && data === 0);
  assert.ok(unseated >= 0 && unseated < order.findIndex(([id]) => id === "mount-a:home"));
}

async function hostRiding(): Promise<Stable> {
  const world = await stable(2);
  await act(world.pages[0]!, () => world.mounts[0]!.ride(0));
  await advance(600);
  assert.equal(world.mounts[0]!.riding(), 0);
  return world;
}
