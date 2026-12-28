import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import {
  type DelayedSwitches,
  type DelayedSwitchRule,
  type GivesWayOptions,
  type GivesWayRule,
  type GivingWay,
  wireDelayedSwitches,
  wireGivingWay,
} from "../src/features/index.ts";
import { arcadeRoom, BUILD, playerOf } from "./support/arcadeRoom.ts";
import {
  advance,
  asScene,
  closeRooms,
  crash,
  type FakePage,
  join,
  type Network,
  runAs,
  startLoading,
} from "./support/fakeRoom.ts";

afterEach(closeRooms);

interface Yard<Feature> {
  network: Network;
  pages: FakePage[];
  features: Feature[];
}

async function yardOf<Feature>(count: number, wire: (page: FakePage) => Promise<Feature>): Promise<Yard<Feature>> {
  const network = await arcadeRoom(count);
  const pages = [...Array(count).keys()].map((index) => network.page(playerOf(index).uid));
  const features: Feature[] = [];
  for (const page of pages) features.push(await runAs(page, () => wire(page)));
  await advance(1000);
  return { network, pages, features };
}

const act = <Feature, Result>(
  { pages, features }: Yard<Feature>,
  index: number,
  work: (feature: Feature) => Result,
): Promise<Result> => runAs(pages[index]!, () => work(features[index]!));

const THINGS = {
  wall: { tries: 3, pauseSeconds: 1.5, forgetSeconds: 10, mendSeconds: 20 },
  safe: { tries: 1, waitSeconds: 8, closesAfterSeconds: 30 },
  hatch: { tries: 2, restSeconds: 3, startsOpen: true },
} satisfies Record<string, GivesWayRule>;
type Thing = keyof typeof THINGS;

const wireThings = (page: FakePage, extra: Partial<GivesWayOptions<Thing>> = {}): Promise<GivingWay<Thing>> =>
  wireGivingWay<Thing>(asScene(page.scene), page.store, page.game, {
    path: "yard.things",
    tag: "yard-things",
    things: THINGS,
    ...extra,
  });

describe("things that give way after several tries", () => {
  it("count everyone's tries with a pause between them, then open for everyone", async () => {
    const yard = await yardOf(3, wireThings);
    assert.deepEqual(await act(yard, 1, (things) => things.attempt("wall")), { sent: true });
    await advance(500);
    const early = await act(yard, 2, (things) => things.attempt("wall"));
    assert.equal(!early.sent && early.refusal, "tooSoon");
    for (const index of [2, 1]) {
      await advance(2000);
      await act(yard, index, (things) => things.attempt("wall"));
    }
    await advance(500);
    assert.deepEqual(
      yard.features.map((things) => things.state("wall").standing),
      ["open", "open", "open"],
    );
    const mending = await act(yard, 2, (things) => things.close("wall"));
    assert.equal(!mending.sent && mending.refusal, "resting");
    await advance(20_000);
    await act(yard, 2, (things) => things.close("wall"));
    await advance(500);
    assert.equal(yard.features[0]!.state("wall").standing, "closed");
  });

  it("count one of two tries made in the same moment", async () => {
    const yard = await yardOf(3, wireThings);
    await act(yard, 1, (things) => things.attempt("wall"));
    await act(yard, 2, (things) => things.attempt("wall"));
    await advance(7000);
    assert.equal(yard.features[0]!.state("wall").tries, 1);
  });

  it("forget tries nobody follows up", async () => {
    const yard = await yardOf(2, wireThings);
    await act(yard, 1, (things) => things.attempt("wall"));
    await advance(5000);
    assert.equal(yard.features[1]!.state("wall").tries, 1);
    await advance(6000);
    assert.equal(yard.features[1]!.state("wall").tries, 0);
  });

  it("take their time to give way and close by themselves, also after the host leaves", async () => {
    const yard = await yardOf(3, wireThings);
    await act(yard, 1, (things) => things.attempt("safe"));
    await advance(1000);
    assert.equal(yard.features[2]!.state("safe").standing, "giving");
    crash(yard.network, yard.pages[0]!.uid);
    await advance(12_000);
    assert.equal(yard.features[2]!.state("safe").standing, "open");
    await advance(30_000);
    assert.equal(yard.features[2]!.state("safe").standing, "closed");
  });

  it("open at once only for those the world allows, and start as the world says", async () => {
    let hasKey = false;
    const yard = await yardOf(2, (page) => wireThings(page, { allowed: (_name, want) => want !== "open" || hasKey }));
    assert.equal(yard.features[1]!.state("hatch").standing, "open");
    await act(yard, 1, (things) => things.close("hatch"));
    await advance(500);
    const refused = await act(yard, 1, (things) => things.open("hatch"));
    assert.equal(!refused.sent && refused.refusal, "notAllowed");
    hasKey = true;
    await act(yard, 1, (things) => things.open("hatch"));
    await advance(500);
    assert.equal(yard.features[0]!.state("hatch").standing, "open");
    const flicked = await act(yard, 1, (things) => things.close("hatch"));
    assert.equal(!flicked.sent && flicked.refusal, "resting");
    await advance(3000);
    await act(yard, 1, (things) => things.close("hatch"));
    await advance(500);
    assert.equal(await act(yard, 1, (things) => things.reset()), false);
    assert.equal(await act(yard, 0, (things) => things.reset()), true);
    await advance(500);
    assert.equal(yard.features[1]!.state("hatch").standing, "open");
  });

  it("refuse a number of tries that can't be counted", async () => {
    await assert.rejects(
      yardOf(1, (page) => wireThings(page, { things: { ...THINGS, wall: { tries: 0 } } })),
      /wall/,
    );
  });
});

const SWITCHES = {
  flood: { onDelaySeconds: 15, offDelaySeconds: 5, offRestSeconds: 4 },
  alarm: { returns: { to: "off", afterSeconds: 20 } },
  lamps: { startsOn: true, offDelaySeconds: 10 },
} satisfies Record<string, DelayedSwitchRule>;
type Area = keyof typeof SWITCHES;

const wireSwitches = (page: FakePage): Promise<DelayedSwitches<Area>> =>
  wireDelayedSwitches<Area>(asScene(page.scene), page.store, page.game, {
    path: "yard.areas",
    tag: "yard-areas",
    switches: SWITCHES,
  });

describe("delayed switches for a whole area", () => {
  it("change it for everyone some time after the press, and back after another", async () => {
    const yard = await yardOf(3, wireSwitches);
    await act(yard, 1, (switches) => switches.turn("flood", "on"));
    await advance(5000);
    const { isOn, changesIn } = await act(yard, 2, (switches) => switches.view("flood"));
    assert.equal(isOn, false);
    assert.ok(Math.abs(changesIn! - 10) < 1, `${changesIn}`);
    await advance(11_000);
    assert.equal(yard.features[2]!.view("flood").isOn, true);
    const resting = await act(yard, 2, (switches) => switches.turn("flood", "off"));
    assert.equal(!resting.sent && resting.refusal, "resting");
    await advance(4000);
    await act(yard, 2, (switches) => switches.turn("flood", "off"));
    await advance(6000);
    assert.equal(yard.features[0]!.view("flood").isOn, false);
  });

  it("rest in the one direction the world names, and not in the other", async () => {
    const yard = await yardOf(2, wireSwitches);
    await act(yard, 0, (switches) => switches.turn("flood", "on"));
    await advance(20_000);
    await act(yard, 1, (switches) => switches.turn("flood", "off"));
    await advance(6000);
    assert.equal(yard.features[0]!.view("flood").isOn, false);
    assert.deepEqual(await act(yard, 1, (switches) => switches.turn("flood", "on")), { sent: true });
  });

  it("call a change off when switched back before it comes", async () => {
    const yard = await yardOf(2, wireSwitches);
    await act(yard, 1, (switches) => switches.turn("lamps", "off"));
    await advance(5000);
    await act(yard, 0, (switches) => switches.turn("lamps", "on"));
    await advance(10_000);
    assert.deepEqual(yard.features[1]!.view("lamps"), { isOn: true, changesIn: null });
  });

  it("go back by themselves where the world says so", async () => {
    const yard = await yardOf(2, wireSwitches);
    const heard: boolean[] = [];
    yard.features[1]!.subscribe((name, { isOn }) => {
      if (name === "alarm") heard.push(isOn);
    });
    await act(yard, 1, (switches) => switches.turn("alarm", "on"));
    await advance(10_000);
    assert.equal(yard.features[0]!.view("alarm").isOn, true);
    await advance(12_000);
    assert.deepEqual(heard, [false, true, false]);
  });

  it("show a late player the state it is in, as nothing that just happened", async () => {
    const yard = await yardOf(1, wireSwitches);
    await act(yard, 0, (switches) => switches.turn("lamps", "off"));
    await advance(12_000);
    const page = await join(yard.network, playerOf(1), BUILD);
    const late = await runAs(page, () => wireSwitches(page));
    const heard: string[] = [];
    late.subscribe((name, { isOn }, live) => heard.push(`${name} ${isOn} ${live}`));
    assert.ok(heard.includes("lamps false false"));
    assert.equal(heard.length, 3);
  });

  it("keep the room's state when a page wires them in the loading screen", async () => {
    const yard = await yardOf(1, wireSwitches);
    await act(yard, 0, (switches) => switches.turn("lamps", "off"));
    await advance(12_000);
    const page = await startLoading(yard.network, playerOf(1), BUILD, { loadsMs: 8000, valuesAfterMs: 500 });
    const early = await runAs(page, () => wireSwitches(page));
    await advance(20_000);
    assert.equal(early.view("lamps").isOn, false);
    assert.equal(yard.features[0]!.view("lamps").isOn, false);
    await act(yard, 0, (switches) => switches.turn("lamps", "on"));
    await advance(1000);
    assert.equal(early.view("lamps").isOn, true);
  });
});
