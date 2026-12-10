import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { type Mounts, NEUTRAL_INTENTS, wireMounts } from "../src/features/index.ts";
import { arcadeRoom, playerOf } from "./support/arcadeRoom.ts";
import { advance, closeRooms, crash, elapsed, type FakePage, linesSince, type Network, runAs } from "./support/fakeRoom.ts";

const TIMING = { beatSeconds: 2, silentReleaseAfterSeconds: 8, homeAfterSeconds: 30 };
const GRAPHS = ["mount-a", "mount-b"];

afterEach(closeRooms);

interface GraphMessage {
  id: string;
  data: unknown;
  at: number;
}

interface Stable {
  network: Network;
  pages: FakePage[];
  mounts: Mounts[];
  // what each page's scene graphs were sent, and whether its controls are blocked from the app
  graph: Map<string, GraphMessage[]>;
  blocked: Map<string, boolean>;
}

async function stable(count: number): Promise<Stable> {
  const network = await arcadeRoom(count);
  const pages = [...Array(count).keys()].map((index) => network.page(playerOf(index).uid));
  const graph = new Map<string, GraphMessage[]>();
  const blocked = new Map<string, boolean>();
  const mounts: Mounts[] = [];
  for (const page of pages) {
    graph.set(page.uid, []);
    const block = (on: boolean): Promise<void> => {
      blocked.set(page.uid, on);
      return Promise.resolve();
    };
    Object.assign(page.scene, {
      SendToVisualScripting: (id: string, data: unknown) => {
        graph.get(page.uid)!.push({ id, data, at: elapsed() });
        return Promise.resolve();
      },
      SetBlockLeftThumbstick: block,
      SetBlockRightPrimary: block,
      SetBlockRightSecondary: block,
    });
    const options = { path: "stable.mounts", tag: "stable", graphs: GRAPHS, timing: TIMING };
    mounts.push(await runAs(page, () => wireMounts(page.scene as unknown as BS.Scene, page.store, page.game, options)));
  }
  await advance(1000);
  return { network, pages, mounts, graph, blocked };
}

const act = (page: FakePage, work: () => unknown): Promise<unknown> => runAs(page, work);
const sent = (stable: Stable, page: FakePage, id: string): GraphMessage[] =>
  stable.graph.get(page.uid)!.filter((message) => message.id === id);
const riders = ({ mounts }: Stable, mount: number): (string | null)[] => mounts.map((each) => each.view(mount).rider);

async function mounted(count: number, riderIndex: number): Promise<Stable> {
  const world = await stable(count);
  await act(world.pages[riderIndex]!, () => world.mounts[riderIndex]!.ride(0));
  await advance(3000);
  return world;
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
    assert.equal(blocked.get(pages[1]!.uid), true);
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
    assert.equal(blocked.get(pages[1]!.uid), false);
    await advance(3000);
    assert.deepEqual(riders(world, 0), [null, null, null]);
    await act(pages[2]!, () => mounts[2]!.ride(0));
    await advance(3000);
    assert.deepEqual(riders(world, 0), [pages[2]!.uid, pages[2]!.uid, pages[2]!.uid], "the next player can ride");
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
    await advance(2000);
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
    const moves = sent(world, pages[1]!, "mount-a:moveY");
    assert.ok(frame > 170, "the stick changed every frame");
    assert.ok(moves.length <= 21, `${moves.length} sends in two seconds`);
    assert.equal(moves.at(-1)!.data, last);
    for (let index = 1; index < moves.length; index++) assert.ok(moves[index]!.at - moves[index - 1]!.at >= 100);
    const others = world.graph
      .get(pages[1]!.uid)!
      .slice(before)
      .filter((message) => message.id !== "mount-a:moveY");
    assert.deepEqual(others, [], "intents that never changed are never sent");
  });

  it("sends a change after a quiet spell at once, and nothing at all from a page that doesn't ride", async () => {
    const world = await mounted(2, 1);
    const { pages, mounts } = world;
    const at = elapsed();
    await act(pages[1]!, () => mounts[1]!.steer({ ...NEUTRAL_INTENTS, turn: -0.5, jump: true }));
    await act(pages[0]!, () => mounts[0]!.steer({ ...NEUTRAL_INTENTS, turn: 1 }));
    await act(pages[1]!, () => mounts[1]!.steer({ ...NEUTRAL_INTENTS, turn: -0.5, jump: true }));
    assert.deepEqual(
      sent(world, pages[1]!, "mount-a:turn").map((message) => [message.data, message.at]),
      [[-0.5, at]],
    );
    assert.deepEqual(
      sent(world, pages[1]!, "mount-a:jump").map((message) => message.data),
      [1],
    );
    assert.deepEqual(
      world.graph.get(pages[0]!.uid)!.filter((message) => message.id.startsWith("mount-a:turn")),
      [],
    );
    await act(pages[1]!, () => mounts[1]!.dismount());
    await act(pages[1]!, () => mounts[1]!.steer({ ...NEUTRAL_INTENTS, turn: 1 }));
    await advance(1000);
    assert.equal(sent(world, pages[1]!, "mount-a:turn").length, 1, "nothing goes once the rider is off");
  });
});
