import assert from "node:assert/strict";
import fs from "node:fs";
import { afterEach, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { FOLLOWER_WORDS, type FollowerReached, type Followers, wireFollowers } from "../src/features/index.ts";
import { arcadeRoom, playerOf } from "./support/arcadeRoom.ts";
import { advance, asScene, closeRooms, crash, type FakePage, type Network, runAs } from "./support/fakeRoom.ts";

afterEach(closeRooms);

type Name = "dog" | "guide";

interface Walker {
  page: FakePage;
  followers: Followers<Name>;
  // the graph on this player's copy, which walks only what this player owns
  graphSays(name: Name, message: string): Promise<void>;
}

interface Park {
  network: Network;
  walkers: Walker[];
  reached: [string, Name, FollowerReached][];
}

async function parkOf(count: number): Promise<Park> {
  const network = await arcadeRoom(count);
  const park: Park = { network, walkers: [], reached: [] };
  for (const index of Array(count).keys()) {
    const page = network.page(playerOf(index).uid);
    const hears: Partial<Record<Name, (event: { detail: string }) => void>> = {};
    const object = (name: Name): BS.GameObject =>
      ({
        On: (_event: string, handler: (event: { detail: string }) => void) => {
          hears[name] = handler;
        },
        Off: () => {
          delete hears[name];
        },
      }) as unknown as BS.GameObject;
    const followers = await runAs(page, () =>
      wireFollowers<Name>(asScene(page.scene), page.store, page.game, {
        tag: "park-reached",
        followers: { dog: object("dog"), guide: object("guide") },
        onReached: (name, reached) => park.reached.push([page.uid, name, reached]),
      }),
    );
    park.walkers.push({
      page,
      followers,
      graphSays: (name, message) => runAs(page, () => hears[name]?.({ detail: message })),
    });
  }
  await advance(1000);
  return park;
}

const orderOf = (park: Park, name: Name): Promise<unknown> => {
  const { page } = park.walkers.at(-1)!;
  return runAs(page, () => page.store.read(`${FOLLOWER_WORDS.keyStart}${name}`, "Test"));
};

describe("followers", () => {
  it("get the host's orders as text the graph reads, and nobody else's", async () => {
    const park = await parkOf(2);
    const [host, guest] = park.walkers as [Walker, Walker];
    assert.equal(await runAs(host.page, () => host.followers.order("dog", { only: ["ann", "bo"] })), true);
    assert.equal(await runAs(guest.page, () => guest.followers.order("dog", null)), false);
    await advance(500);
    assert.equal(await orderOf(park, "dog"), "only ann bo");
    await runAs(host.page, () => host.followers.order("dog", { except: [] }));
    await runAs(host.page, () => host.followers.order("guide", { place: 2 }));
    assert.equal(await runAs(host.page, () => host.followers.order("guide", { place: -1 })), false);
    await advance(500);
    assert.equal(await orderOf(park, "dog"), "except ");
    assert.equal(await orderOf(park, "guide"), "place 2");
    await runAs(host.page, () => host.followers.order("dog", null));
    await advance(500);
    assert.equal(await orderOf(park, "dog"), "");
  });

  it("go to a point or stand there at once, and every page can read the order back", async () => {
    const park = await parkOf(2);
    const [host, guest] = park.walkers as [Walker, Walker];
    for (const order of [
      { spot: { x: 1.25, y: 0, z: -3 } },
      { stand: { x: 0, y: 2, z: 7.5 } },
      { only: ["ann", "bo"] },
      { except: [] },
      { place: 3 },
      null,
    ]) {
      await runAs(host.page, () => host.followers.order("guide", order));
      await advance(500);
      assert.deepEqual(guest.followers.orderOf("guide"), order);
    }
    await runAs(host.page, () => host.followers.order("guide", { spot: { x: -0.001, y: 1e-9, z: 2.344 } }));
    await advance(500);
    assert.equal(await orderOf(park, "guide"), "spot 0 0 2.34");
    await guest.graphSays("guide", "reached:spot 0 0 2.34|spot 0 0 2.34");
    await advance(500);
    assert.deepEqual(park.reached.at(-1)![2], { spot: { x: 0, y: 0, z: 2.34 } });
    assert.equal(await runAs(host.page, () => host.followers.order("guide", { stand: { x: Number.NaN, y: 0, z: 0 } })), false);
  });

  it("tell the host once what they reached, whoever's copy walks them", async () => {
    const park = await parkOf(3);
    const [host, , walker] = park.walkers as [Walker, Walker, Walker];
    await runAs(host.page, () => host.followers.order("guide", { place: 0 }));
    await advance(500);
    await walker.graphSays("guide", "reached:place 0|place 0");
    await advance(12_000);
    assert.deepEqual(park.reached, [[host.page.uid, "guide", { place: 0 }]]);
    await runAs(host.page, () => host.followers.order("guide", { except: [] }));
    await advance(500);
    await walker.graphSays("guide", "reached:ann|except ");
    await host.graphSays("dog", "something else");
    await advance(500);
    assert.deepEqual(park.reached[1], [host.page.uid, "guide", { uid: "ann" }]);
    assert.equal(park.reached.length, 2);
  });

  it("drop what they reached under an order that has changed since", async () => {
    const park = await parkOf(2);
    const [host, walker] = park.walkers as [Walker, Walker];
    await runAs(host.page, () => host.followers.order("dog", { except: [] }));
    await advance(500);
    await runAs(host.page, () => host.followers.order("dog", null));
    await walker.graphSays("dog", "reached:ann|except ");
    await advance(3000);
    assert.deepEqual(park.reached, []);
  });

  it("count one who takes over walking as the same arrival, and a target that got away as a new one", async () => {
    const park = await parkOf(3);
    const [host, first, next] = park.walkers as [Walker, Walker, Walker];
    await runAs(host.page, () => host.followers.order("guide", { except: [] }));
    await advance(500);
    for (const [walker, count] of [
      [first, 1],
      [next, 1],
      [next, 2],
    ] as const) {
      await walker.graphSays("guide", "reached:ann|except ");
      await advance(500);
      assert.equal(park.reached.length, count);
    }
  });

  it("report at once under an order the walker's page hasn't read yet", async () => {
    const park = await parkOf(2);
    const [host, walker] = park.walkers as [Walker, Walker];
    await runAs(host.page, () => host.followers.order("dog", { except: ["ann"] }));
    await walker.graphSays("dog", "reached:bo|except ann");
    await advance(500);
    assert.equal(park.reached.length, 1);
  });

  it("keep the host's order when another page writes one", async () => {
    const park = await parkOf(2);
    const [host, stranger] = park.walkers as [Walker, Walker];
    // a new host first takes on what the one before it may still have sent
    await advance(4000);
    await runAs(host.page, () => host.followers.order("dog", { only: ["ann"] }));
    await advance(500);
    await runAs(stranger.page, () => stranger.page.store.write("followers.dog", "only bo", "Test"));
    await advance(3000);
    assert.equal(await orderOf(park, "dog"), "only ann");
  });

  it("tell of two arrivals at once, though the first notice is lost", async () => {
    const park = await parkOf(2);
    const [host, walker] = park.walkers as [Walker, Walker];
    await runAs(host.page, () => host.followers.order("dog", { place: 1 }));
    await runAs(host.page, () => host.followers.order("guide", { place: 2 }));
    await advance(500);
    const { OneShot } = walker.page.scene;
    let isFirst = true;
    walker.page.scene.OneShot = function (message) {
      const isLost = isFirst;
      isFirst = false;
      return isLost ? Promise.resolve() : OneShot.call(this, message);
    };
    await walker.graphSays("dog", "reached:place 1|place 1");
    await walker.graphSays("guide", "reached:place 2|place 2");
    await advance(6000);
    assert.deepEqual(park.reached.map(([, name]) => name).sort(), ["dog", "guide"]);
  });

  it("answer to the next host when the first one leaves", async () => {
    const park = await parkOf(3);
    const [host, , walker] = park.walkers as [Walker, Walker, Walker];
    await runAs(host.page, () => host.followers.order("dog", { except: ["ann"] }));
    await advance(500);
    crash(park.network, host.page.uid);
    await advance(12_000);
    await walker.graphSays("dog", "reached:bo|except ann");
    await advance(3000);
    assert.equal(park.reached.length, 1);
    assert.deepEqual(park.reached[0]!.slice(1), ["dog", { uid: "bo" }]);
  });
});

describe("the words the follower graph shares", () => {
  const graphSide = fs.readFileSync(fileURLToPath(new URL("../unity/Editor/Followers.cs", import.meta.url)), "utf8");

  it("are the same on both sides", () => {
    const constants = {
      keyStart: "KeyStart",
      only: "OnlyOrder",
      except: "ExceptOrder",
      place: "PlaceOrder",
      spot: "SpotOrder",
      stand: "StandOrder",
      reached: "ReachedMessage",
    };
    for (const [word, name] of Object.entries(constants))
      assert.ok(
        graphSide.includes(`${name} = "${FOLLOWER_WORDS[word as keyof typeof FOLLOWER_WORDS]}"`),
        `${name} in Followers.cs`,
      );
  });
});
