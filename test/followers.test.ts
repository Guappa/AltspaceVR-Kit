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

  it("tell the host once what they reached, whoever's copy walks them", async () => {
    const park = await parkOf(3);
    const [host, , walker] = park.walkers as [Walker, Walker, Walker];
    await runAs(host.page, () => host.followers.order("guide", { place: 0 }));
    await advance(500);
    await walker.graphSays("guide", "reached:place 0");
    await advance(12_000);
    assert.deepEqual(park.reached, [[host.page.uid, "guide", { place: 0 }]]);
    await runAs(host.page, () => host.followers.order("guide", { except: [] }));
    await advance(500);
    await walker.graphSays("guide", "reached:ann");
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
    await walker.graphSays("dog", "reached:ann");
    await advance(3000);
    assert.deepEqual(park.reached, []);
  });

  it("answer to the next host when the first one leaves", async () => {
    const park = await parkOf(3);
    const [host, , walker] = park.walkers as [Walker, Walker, Walker];
    await runAs(host.page, () => host.followers.order("dog", { except: ["ann"] }));
    await advance(500);
    crash(park.network, host.page.uid);
    await advance(12_000);
    await walker.graphSays("dog", "reached:bo");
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
      reached: "ReachedMessage",
    };
    for (const [word, name] of Object.entries(constants))
      assert.ok(
        graphSide.includes(`${name} = "${FOLLOWER_WORDS[word as keyof typeof FOLLOWER_WORDS]}"`),
        `${name} in Followers.cs`,
      );
  });
});
