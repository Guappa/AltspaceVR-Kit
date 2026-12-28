import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { type SharedProgress, wireSharedProgress } from "../src/net/index.ts";
import {
  advance,
  asScene,
  closeRooms,
  comeBack,
  crash,
  dropOut,
  type FakePage,
  join,
  Network,
  runAs,
} from "./support/fakeRoom.ts";

const BUILD = { id: "first", builtAt: 1, compatibility: 1, version: "1.0.0" };
const RULES = { cleaned: "highest", sand: "lowest", shells: "total" } as const;
type Beach = SharedProgress<typeof RULES>;

interface Digger {
  page: FakePage;
  beach: Beach;
  changes: number;
}

async function wire(page: FakePage): Promise<Digger> {
  const digger = { page, changes: 0 } as Digger;
  await runAs(page, () => {
    const options = { path: "beach", feature: "The beach", rules: RULES, onChange: () => void digger.changes++ };
    void wireSharedProgress(asScene(page.scene), page.store, options).then((beach) => {
      digger.beach = beach;
    });
  });
  return digger;
}

const enter = async (network: Network, uid: string, skew = 0): Promise<Digger> =>
  wire(await join(network, { uid, name: uid, skew }, BUILD));

const does = (digger: Digger, work: (beach: Beach) => void): Promise<void> => runAs(digger.page, () => work(digger.beach));
const seenBy = ({ beach }: Digger): unknown[] => [
  beach.round(),
  beach.at("cleaned", "pier"),
  beach.at("sand", "a1"),
  beach.total("shells"),
];
const inRoom = (network: Network, key: string): unknown => network.leaves.get(`beach.${key}`);

async function twoDiggers(skews: [number, number] = [0, 0]) {
  const network = new Network(BUILD);
  const ada = await enter(network, "ada", skews[0]);
  await advance(1500);
  const bo = await enter(network, "bo", skews[1]);
  await advance(1500);
  return { network, ada, bo };
}

afterEach(closeRooms);

describe("shared progress nobody runs", () => {
  it("moves each value one way only and adds up every player's own total", async () => {
    const { ada, bo } = await twoDiggers();
    await does(ada, (beach) => {
      beach.reach("cleaned", "pier", 60);
      beach.reach("cleaned", "pier", 20);
      beach.reach("sand", "a1", 8);
      beach.add("shells", 3);
    });
    await does(bo, (beach) => {
      beach.add("shells", 4);
      beach.reach("sand", "a1", 9);
    });
    await advance(2500);
    for (const digger of [ada, bo]) assert.deepEqual(seenBy(digger), [0, 60, 8, 7]);
    assert.equal(bo.beach.at("shells", "ada"), 3);
  });

  it("two players writing at once end on the better value, in the room too, whichever landed last", async () => {
    for (const slow of ["ada", "bo"]) {
      const { network, ada, bo } = await twoDiggers();
      network.writeDelay = (page) => (page.uid === slow ? 300 : 0);
      await does(ada, (beach) => beach.reach("sand", "a1", 5));
      await does(bo, (beach) => beach.reach("sand", "a1", 2));
      await advance(3000);
      assert.deepEqual(
        [ada, bo].map(({ beach }) => beach.at("sand", "a1")),
        [2, 2],
      );
      assert.deepEqual(inRoom(network, "values.sand.a1"), [0, 2]);
      closeRooms();
    }
  });

  it("settles on one state however the room delays and reorders what each page hears", async () => {
    for (let run = 0; run < 20; run += 1) {
      const { network, ada, bo } = await twoDiggers();
      const cy = await enter(network, "cy");
      const diggers = [ada, bo, cy];
      await advance(1500);
      network.stateDelays = () => Math.random() * 900;
      network.writeDelay = () => Math.random() * 900;
      let gathered = 0;
      for (let step = 0; step < 40; step += 1) {
        const digger = diggers[Math.floor(Math.random() * 3)]!;
        await does(digger, (beach) => {
          beach.reach("cleaned", "pier", Math.floor(Math.random() * 100));
          beach.reach("sand", "a1", Math.floor(Math.random() * 100));
          beach.add("shells", 1);
        });
        gathered += 1;
        await advance(Math.random() * 200);
      }
      await advance(8000);
      for (const digger of diggers) assert.deepEqual(seenBy(digger), seenBy(ada));
      assert.equal(ada.beach.total("shells"), gathered);
      assert.deepEqual(inRoom(network, "values.cleaned.pier"), [0, ada.beach.at("cleaned", "pier")]);
      closeRooms();
    }
  });

  it("puts back a value someone wiped, broke or set behind", async () => {
    const { network, ada } = await twoDiggers();
    await does(ada, (beach) => beach.reach("cleaned", "pier", 60));
    await advance(500);
    for (const wrong of [undefined, "60", [0, 10], [0, null], [-1, 99]]) {
      network.apply("beach.values.cleaned.pier", wrong, null);
      await advance(1500);
      assert.deepEqual(inRoom(network, "values.cleaned.pier"), [0, 60]);
    }
  });

  it("says once per change that something changed, and leaves a settled room alone", async () => {
    const { network, ada, bo } = await twoDiggers();
    await does(ada, (beach) => beach.reach("cleaned", "pier", 60));
    await advance(2000);
    const writes = network.writes.length;
    await does(bo, (beach) => beach.reach("cleaned", "pier", 60));
    await advance(5000);
    assert.deepEqual([ada.changes, bo.changes], [1, 1]);
    assert.equal(network.writes.slice(writes).filter(({ path }) => path.startsWith("beach")).length, 0);
  });
});

describe("who joins or drops out changes nothing", () => {
  it("a late joiner finds the room as it stands, also after everyone who made it has left", async () => {
    const { network, ada, bo } = await twoDiggers();
    await does(ada, (beach) => {
      beach.reach("cleaned", "pier", 60);
      beach.add("shells", 3);
    });
    await does(bo, (beach) => beach.startOver());
    await does(bo, (beach) => beach.add("shells", 2));
    await advance(1500);
    crash(network, "ada");
    crash(network, "bo");
    await advance(500);
    assert.deepEqual(seenBy(await enter(network, "cy")), [1, undefined, undefined, 2]);
  });

  it("a page that starts before its player is in the room waits, and adds to the total it had", async () => {
    const { network, ada, bo } = await twoDiggers();
    await does(bo, (beach) => beach.add("shells", 5));
    await does(ada, (beach) => beach.add("shells", 1));
    await advance(500);
    crash(network, "bo");
    network.joining = true;
    network.pagesStartLate = true;
    const page = await join(network, { uid: "bo", name: "bo" }, BUILD);
    const { view } = page;
    page.view = new Map();
    const again = await wire(page);
    await advance(6000);
    assert.equal(again.beach, undefined);
    network.joining = false;
    page.view = view;
    network.fullSnapshot(page);
    await advance(500);
    await does(again, (beach) => beach.add("shells", 2));
    await advance(1500);
    assert.deepEqual(
      [again, ada].map(({ beach }) => beach.total("shells")),
      [8, 8],
    );
  });

  it("a page whose player isn't named yet waits, so two newcomers never share one total", async () => {
    const { network, ada } = await twoDiggers();
    await does(ada, (beach) => beach.add("shells", 1));
    await advance(500);
    const page = await join(network, { uid: "cy", name: "cy" }, BUILD);
    const { view } = page;
    page.view = new Map();
    const cy = await wire(page);
    await advance(3000);
    assert.equal(cy.beach, undefined);
    page.view = view;
    await advance(1000);
    await does(cy, (beach) => beach.add("shells", 3));
    await advance(1000);
    assert.equal(ada.beach.at("shells", "cy"), 3);
  });

  it("what a cut-off page did meanwhile counts once it is back, and it takes on what the room did", async () => {
    for (const writesWait of [false, true]) {
      const { network, ada, bo } = await twoDiggers();
      await dropOut(network, bo.page, { writesWait });
      await does(bo, (beach) => {
        beach.reach("cleaned", "pier", 70);
        beach.reach("sand", "a1", 6);
        beach.add("shells", 2);
      });
      await does(ada, (beach) => {
        beach.reach("cleaned", "pier", 40);
        beach.reach("sand", "a1", 3);
        beach.add("shells", 1);
      });
      await advance(8000);
      await comeBack(network, bo.page);
      await advance(3000);
      for (const digger of [ada, bo]) assert.deepEqual(seenBy(digger), [0, 70, 3, 3]);
      closeRooms();
    }
  });
});

describe("starting over", () => {
  it("clears every page, and two players pressing at once start one round", async () => {
    const { ada, bo } = await twoDiggers();
    await does(ada, (beach) => {
      beach.reach("cleaned", "pier", 60);
      beach.add("shells", 3);
    });
    await advance(500);
    await does(ada, (beach) => beach.startOver());
    await does(bo, (beach) => beach.startOver());
    await advance(1500);
    for (const digger of [ada, bo]) assert.deepEqual(seenBy(digger), [1, undefined, undefined, 0]);
  });

  it("a page that missed it can't bring the old round back", async () => {
    const { network, ada, bo } = await twoDiggers();
    await does(bo, (beach) => beach.reach("cleaned", "pier", 60));
    await advance(500);
    await dropOut(network, bo.page);
    await does(ada, (beach) => {
      beach.startOver();
      beach.reach("cleaned", "pier", 5);
    });
    await does(bo, (beach) => beach.reach("cleaned", "pier", 95));
    await advance(3000);
    await comeBack(network, bo.page);
    await advance(3000);
    for (const digger of [ada, bo]) assert.deepEqual(seenBy(digger), [1, 5, undefined, 0]);
    assert.deepEqual(inRoom(network, "values.cleaned.pier"), [1, 5]);
  });

  it("a mistaken new start from a page that never saw the room loses", async () => {
    const { network, ada, bo } = await twoDiggers();
    for (let start = 0; start < 3; start += 1) await does(ada, (beach) => beach.startOver());
    await does(ada, (beach) => beach.reach("sand", "a1", 4));
    await advance(1500);
    network.apply("beach.round", [1, 0], null);
    network.apply("beach.values.sand.a1", [1, 0], null);
    await advance(1500);
    for (const digger of [ada, bo]) assert.deepEqual(seenBy(digger), [3, undefined, 4, 0]);
    assert.deepEqual(
      [inRoom(network, "round"), inRoom(network, "values.sand.a1")],
      [
        [3, 0],
        [3, 4],
      ],
    );
  });

  it("clocks hours apart change nothing", async () => {
    const hours = 3_600_000;
    const { ada, bo } = await twoDiggers([-5 * hours, 7 * hours]);
    await does(bo, (beach) => beach.startOver());
    await advance(500);
    await does(ada, (beach) => beach.reach("sand", "a1", 4));
    await does(ada, (beach) => beach.startOver());
    await advance(500);
    await does(bo, (beach) => beach.reach("sand", "a1", 7));
    await advance(1500);
    for (const digger of [ada, bo]) assert.deepEqual(seenBy(digger), [2, undefined, 7, 0]);
  });
});

describe("what a page can't take", () => {
  it("a value that is no number changes nothing and is never sent", async () => {
    const { network, ada } = await twoDiggers();
    const writes = network.writes.length;
    await does(ada, (beach) => {
      beach.reach("cleaned", "pier", Number.NaN);
      beach.add("shells", Number.POSITIVE_INFINITY);
    });
    await advance(3000);
    assert.deepEqual(seenBy(ada), [0, undefined, undefined, 0]);
    assert.equal(network.writes.slice(writes).filter(({ path }) => path.startsWith("beach")).length, 0);
    await does(ada, (beach) => beach.reach("cleaned", "pier", 60));
    assert.equal(ada.beach.at("cleaned", "pier"), 60);
  });

  it("a false round at the last countable number leaves every page in that round, none alone past it", async () => {
    const { network, ada, bo } = await twoDiggers();
    network.apply("beach.round", [Number.MAX_SAFE_INTEGER, 0], null);
    await advance(500);
    await does(ada, (beach) => {
      beach.startOver();
      beach.add("shells", 2);
    });
    await advance(1500);
    for (const digger of [ada, bo]) assert.deepEqual(seenBy(digger), [Number.MAX_SAFE_INTEGER, undefined, undefined, 2]);
  });
});

it("a name with a dot in it reaches the others", async () => {
  const network = new Network(BUILD);
  const pages = [await join(network, { uid: "ada", name: "ada" }, BUILD), await join(network, { uid: "bo", name: "bo" }, BUILD)];
  const wired: SharedProgress<{ "sand.wet": "lowest" }>[] = [];
  for (const page of pages) {
    const options = { path: "beach", feature: "The beach", rules: { "sand.wet": "lowest" }, onChange: () => {} } as const;
    await runAs(page, () => void wireSharedProgress(asScene(page.scene), page.store, options).then((made) => wired.push(made)));
  }
  await advance(1500);
  await runAs(pages[0]!, () => wired[0]!.reach("sand.wet", "a1", 4));
  await advance(500);
  assert.equal(wired[1]!.at("sand.wet", "a1"), 4);
});

it("runs on this page alone where nothing is shared", async () => {
  const network = new Network(BUILD);
  const page = await join(network, { uid: "ada", name: "ada" }, BUILD);
  page.store.shared = false;
  const ada = await wire(page);
  await does(ada, (beach) => {
    beach.reach("sand", "a1", 4);
    beach.add("shells", 2);
  });
  await advance(1500);
  assert.deepEqual(seenBy(ada), [0, undefined, 4, 2]);
  assert.equal(inRoom(network, "values.sand.a1"), undefined);
});
