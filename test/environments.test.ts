import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, it } from "node:test";
import {
  blendLook,
  compileLooks,
  type Environment,
  type EnvironmentOptions,
  type EnvironmentSchedule,
  type EnvironmentState,
  LOOK_CHANNEL_KINDS,
  LOOK_PAYLOAD,
  type Look,
  lookPayload,
  scheduledEntry,
  scheduleProblems,
  wireEnvironment,
} from "../src/features/index.ts";
import { arcadeRoom, BUILD, playerOf } from "./support/arcadeRoom.ts";
import { advance, closeRooms, elapsed, type FakePage, join, leave, linesSince, type Network, runAs } from "./support/fakeRoom.ts";
import { type GraphMessage, recordGraphMessages } from "./support/graphMessages.ts";

afterEach(closeRooms);

const kitRoot = path.resolve(import.meta.dirname, "..");
const GRAPH = "sky";
const SCENE = { skies: ["clear", "stars"], particles: ["snowfall"] };
const BASE: Look = {
  fog: { colour: "#808080", density: 0.01 },
  ambient: { colour: "#ffffff", intensity: 1 },
  sun: { colour: "#ffffff", intensity: 1, rotation: [50, 0, 0] },
  sky: "clear",
  shaderFloats: { _Frost: 0 },
  particles: { snowfall: false },
};
const PRESETS = {
  day: { season: "warm", weather: "clear" },
  night: {
    season: "warm",
    weather: "clear",
    fog: { colour: "#000010", density: 0.03 },
    sun: { intensity: 0.1, rotation: [-10, 0, 0] },
    sky: "stars",
    fadeSeconds: 10,
  },
  winter: { season: "cold", weather: "snow", shaderFloats: { _Frost: 1 }, particles: { snowfall: true }, fadeSeconds: 10 },
} as const satisfies EnvironmentOptions["presets"];

interface Channel {
  kind: string;
  name: string;
  from: number[];
  to: number[];
}

interface Payload {
  format: number;
  seconds: number;
  stepAt: number;
  channels: Channel[];
}

function decode(payload: string): Payload {
  const tokens = payload.split(LOOK_PAYLOAD.separator);
  const [format, seconds, stepAt] = tokens.slice(0, LOOK_PAYLOAD.headerTokens).map(Number) as [number, number, number];
  const channels: Channel[] = [];
  for (let at = LOOK_PAYLOAD.headerTokens; at < tokens.length; at += LOOK_PAYLOAD.channelTokens)
    channels.push({
      kind: LOOK_CHANNEL_KINDS[Number(tokens[at])]!,
      name: tokens[at + 1]!,
      from: tokens.slice(at + 2, at + 6).map(Number),
      to: tokens.slice(at + 6, at + 10).map(Number),
    });
  return { format, seconds, stepAt, channels };
}

const channelOf = (payload: Payload, kind: string, name = ""): Channel =>
  payload.channels.find((channel) => channel.kind === kind && channel.name === name)!;

const near = (actual: number, expected: number, tolerance: number, message?: string): void =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${message ?? ""} ${actual} is not within ${tolerance} of ${expected}`);

describe("looks", () => {
  const book = compileLooks(BASE, PRESETS, SCENE, 4);
  const row = (preset: string): readonly number[] => book.values.get(preset)!;

  it("fills every preset from the base, one channel per thing the world changes", () => {
    assert.deepEqual(
      book.channels.map((channel) => `${channel.kind}:${channel.name}`),
      [
        "fogColour:",
        "fogDensity:",
        "ambientColour:",
        "ambientIntensity:",
        "sunColour:",
        "sunIntensity:",
        "sunRotation:",
        "shaderFloat:_Frost",
        "sky:",
        "particles:snowfall",
      ],
    );
    assert.equal(book.fadeSeconds.get("day"), 4);
    assert.equal(book.fadeSeconds.get("night"), 10);
    const winter = decode(lookPayload(book.channels, row("winter"), row("winter"), 0, 1));
    assert.deepEqual(channelOf(winter, "fogDensity").to, [0.01, 0, 0, 0], "a channel the preset leaves keeps the base");
    assert.deepEqual(channelOf(winter, "particles").to, [0, 1, 0, 0]);
  });

  it("names every problem at once, so a world fixes its options in one pass", () => {
    assert.throws(
      () =>
        compileLooks(
          BASE,
          { day: {}, odd: { fog: { colour: "grey", start: 2 }, sky: "aurora", shaderFloats: { "2x": 1 }, fadeSeconds: -1 } },
          SCENE,
          4,
        ),
      (error: Error) =>
        ['"grey"', "fogStart:, which the base look doesn't", 'no sky named "aurora"', '"2x"', "fadeSeconds is -1"].every((part) =>
          error.message.includes(part),
        ),
    );
  });

  it("keeps world-defined season and weather labels outside the graph payload and rejects empty labels", () => {
    assert.deepEqual(book.states.get("winter"), { preset: "winter", season: "cold", weather: "snow" });
    const plain = compileLooks(BASE, { plain: {} }, SCENE, 4);
    assert.deepEqual(plain.states.get("plain"), { preset: "plain", season: null, weather: null });
    assert.deepEqual(plain.channels, book.channels);
    assert.throws(() => compileLooks(BASE, { bad: { season: "", weather: "  " } }, SCENE, 4), /season.*weather/);
  });

  it("blends a fade, swinging the sun the short way and switching skies and particles at the midpoint", () => {
    const from = [...row("day")];
    from[book.channels.findIndex((channel) => channel.kind === "sunRotation") * 4] = 340;
    const to = [...row("night")];
    const quarter = decode(lookPayload(book.channels, blendLook(book.channels, from, to, 0.25), to, 7.5, 0.25));
    near(channelOf(quarter, "fogDensity").from[0]!, 0.015, 1e-9);
    near(channelOf(quarter, "sunRotation").from[0]!, 342.5, 1e-6, "340 to -10 turns 10 degrees, not 350 back");
    assert.equal(channelOf(quarter, "sunRotation").to[0], 350, "the graph is sent the same turn");
    assert.deepEqual(channelOf(quarter, "sky").from, [0, 0, 0, 0], "still the first sky before the midpoint");
    near(quarter.stepAt, (0.5 - 0.25) / 0.75, 1e-4, "the switch lands at the fade's own midpoint");
    const late = blendLook(book.channels, from, to, 0.75);
    assert.equal(late[book.channels.findIndex((channel) => channel.kind === "sky") * 4], 1);
  });
});

describe("schedules", () => {
  const presets = new Set(["day", "night", "winter", "festival"]);
  const at = (iso: string): number => Date.parse(iso);
  const schedule: EnvironmentSchedule = {
    entries: [
      { preset: "festival", days: ["12-31", "01-01"], hours: ["20:00", "02:00"] },
      { preset: "winter", days: ["12-01", "02-28"] },
      { preset: "night", hours: ["20:00", "06:00"] },
    ],
    otherwise: "day",
  };

  it("takes the first entry that holds, wrapping past midnight and the new year", () => {
    assert.equal(scheduledEntry(schedule, at("2027-06-10T12:00:00Z")), -1);
    assert.equal(scheduledEntry(schedule, at("2027-06-10T21:00:00Z")), 2);
    assert.equal(scheduledEntry(schedule, at("2027-06-11T03:00:00Z")), 2, "past midnight");
    assert.equal(scheduledEntry(schedule, at("2027-01-10T12:00:00Z")), 1, "after the new year");
    assert.equal(scheduledEntry(schedule, at("2027-12-31T23:00:00Z")), 0);
    assert.equal(scheduledEntry(schedule, at("2028-01-01T01:30:00Z")), 0);
  });

  it("starts an entry on its first minute and ends it on its last, and counts both days of a range", () => {
    assert.equal(scheduledEntry(schedule, at("2027-06-10T19:59:59Z")), -1);
    assert.equal(scheduledEntry(schedule, at("2027-06-10T20:00:00Z")), 2);
    assert.equal(scheduledEntry(schedule, at("2027-06-11T05:59:59Z")), 2);
    assert.equal(scheduledEntry(schedule, at("2027-06-11T06:00:00Z")), -1);
    assert.equal(scheduledEntry(schedule, at("2027-12-01T00:00:00Z")), 1);
    assert.equal(scheduledEntry(schedule, at("2027-02-28T23:59:59Z")), 1);
    assert.equal(scheduledEntry(schedule, at("2027-03-01T12:00:00Z")), -1);
  });

  it("reads the hours on the schedule's own clock", () => {
    const ahead = { ...schedule, utcOffsetMinutes: 120 };
    assert.equal(scheduledEntry(ahead, at("2027-06-10T18:30:00Z")), 2, "20:30 two hours ahead of UTC");
    assert.equal(scheduledEntry(ahead, at("2027-06-10T04:30:00Z")), -1);
  });

  it("names entries that can't hold or name no preset", () => {
    const problems = scheduleProblems(
      {
        entries: [{ preset: "dusk", hours: ["18:00", "18:00"] }, { preset: "day", days: ["02-30", "03-01"] }, { preset: "day" }],
        otherwise: "day",
      },
      presets,
    );
    assert.equal(problems.length, 4);
  });
});

describe("the payload the environment graph reads", () => {
  const unitySide = fs.readFileSync(path.join(kitRoot, "unity/Editor/EnvironmentGraph.cs"), "utf8");
  const constant = (name: string): string | undefined => new RegExp(`${name} = "?([^";]*)"?;`).exec(unitySide)?.[1];

  it("has the same channel kinds, in the same order, as the graph's Channel enum", () => {
    const names = /enum Channel \{([^}]*)\}/
      .exec(unitySide)?.[1]
      ?.split(",")
      .map((name) => name.trim())
      .filter((name) => name.length > 0)
      .map((name) => name[0]!.toLowerCase() + name.slice(1));
    assert.deepEqual(names, [...LOOK_CHANNEL_KINDS]);
  });

  it("has the same format, layout and messages as the graph", () => {
    assert.equal(Number(constant("PayloadFormat")), LOOK_PAYLOAD.format);
    assert.equal(Number(constant("HeaderTokens")), LOOK_PAYLOAD.headerTokens);
    assert.equal(Number(constant("ChannelTokens")), LOOK_PAYLOAD.channelTokens);
    assert.equal(constant("Separator"), LOOK_PAYLOAD.separator);
    assert.equal(constant("LookMessage"), LOOK_PAYLOAD.lookMessage);
    assert.equal(constant("EffectMessage"), LOOK_PAYLOAD.effectMessage);
    const book = compileLooks(BASE, PRESETS, SCENE, 4);
    const tokens = lookPayload(book.channels, book.values.get("day")!, book.values.get("night")!, 10, 0).split(",");
    assert.equal(tokens.length, LOOK_PAYLOAD.headerTokens + book.channels.length * LOOK_PAYLOAD.channelTokens);
    assert.ok(
      tokens.every((token) => !/[\s"e]/i.test(token) || token.startsWith("_")),
      "no spaces, quotes or exponents for the graph's parse",
    );
  });
});

interface Plaza {
  network: Network;
  pages: FakePage[];
  looks: Environment[];
  graph: Map<string, GraphMessage[]>;
  effectsHeard: Map<string, string[]>;
}

const OWNER = 1;
const NAMED = 2;
const options = (extra: Partial<EnvironmentOptions> = {}): EnvironmentOptions => ({
  path: "plaza.look",
  tag: "plaza-look",
  graph: GRAPH,
  base: BASE,
  presets: PRESETS,
  initial: "day",
  ...SCENE,
  effects: ["fireworks", "confetti"],
  switchers: { uids: [playerOf(NAMED).uid] },
  ...extra,
});

async function wire(world: Plaza, page: FakePage, extra: Partial<EnvironmentOptions>): Promise<Environment> {
  world.graph.set(page.uid, []);
  world.effectsHeard.set(page.uid, []);
  Object.assign(page.scene, { SendToVisualScripting: recordGraphMessages(world.graph.get(page.uid)!) });
  const all = options({ onEffect: (effect) => world.effectsHeard.get(page.uid)!.push(effect), ...extra });
  return runAs(page, () => wireEnvironment(page.scene as unknown as BS.Scene, page.store, page.game, all));
}

async function plaza(count: number, extra: Partial<EnvironmentOptions> = {}, owner = OWNER): Promise<Plaza> {
  const network = await arcadeRoom(count);
  network.owner = playerOf(owner).uid;
  const pages = [...Array(count).keys()].map((index) => network.page(playerOf(index).uid));
  const world: Plaza = { network, pages, looks: [], graph: new Map(), effectsHeard: new Map() };
  for (const page of pages) world.looks.push(await wire(world, page, extra));
  await advance(1000);
  return world;
}

async function arrive(world: Plaza, index: number, extra: Partial<EnvironmentOptions> = {}): Promise<void> {
  const page = await join(world.network, playerOf(index), BUILD);
  world.pages[index] = page;
  world.looks[index] = await wire(world, page, extra);
}

const act = <Result>(page: FakePage, work: () => Result): Promise<Result> => runAs(page, work);
const lastLook = (world: Plaza, page: FakePage): Payload => {
  const looks = world.graph.get(page.uid)!.filter((message) => message.id === `${GRAPH}:look`);
  return decode(looks.at(-1)!.data as string);
};
const effectsSent = (world: Plaza, page: FakePage): unknown[] =>
  world.graph
    .get(page.uid)!
    .filter((message) => message.id === `${GRAPH}:effect`)
    .map((message) => message.data);
const presets = (world: Plaza): string[] => world.looks.map((look) => look.view().preset);

describe("season and weather subscriptions", () => {
  it("delivers the current state immediately and only changes to the chosen field afterwards", async () => {
    const world = await plaza(3, { switchers: { ownerGrants: true } });
    const events = world.looks.map(() => [] as string[]);
    const seasons: Array<[string | null, string | null]> = [];
    const weather: Array<string | null> = [];
    for (const [index, look] of world.looks.entries()) look.subscribe((current) => events[index]!.push(current.preset));
    world.looks[0]!.subscribe((current, previous) => seasons.push([current.season, previous?.season ?? null]), "season");
    world.looks[0]!.subscribe((current) => weather.push(current.weather), "weather");
    await act(world.pages[OWNER]!, () => world.looks[OWNER]!.switchTo("night"));
    await advance(500);
    assert.deepEqual(seasons, [["warm", null]], "a time-of-day change is not a season change");
    await act(world.pages[OWNER]!, () => world.looks[OWNER]!.switchTo("winter"));
    await advance(500);
    await act(world.pages[OWNER]!, () => {
      world.looks[OWNER]!.fire("confetti");
      world.looks[OWNER]!.grant(world.pages[2]!.uid);
    });
    await advance(12_000);
    assert.deepEqual(
      events,
      world.looks.map(() => ["day", "night", "winter"]),
      "echoes, grants, effects and fade ticks stay quiet",
    );
    assert.deepEqual(seasons, [
      ["warm", null],
      ["cold", "warm"],
    ]);
    assert.deepEqual(weather, ["clear", "snow"]);
  });

  it("restores a late joiner's current season and weather without replaying changes", async () => {
    const world = await plaza(2);
    await act(world.pages[OWNER]!, () => world.looks[OWNER]!.switchTo("winter"));
    await advance(3000);
    await arrive(world, 2);
    const events: Array<{ current: EnvironmentState; previous: EnvironmentState | null }> = [];
    world.looks[2]!.subscribe((current, previous) => events.push({ current, previous }), "weather");
    assert.deepEqual(events, [{ current: { preset: "winter", season: "cold", weather: "snow" }, previous: null }]);
    assert.equal(world.looks[2]!.view().season, "cold");
    assert.ok(world.looks[2]!.view().progress < 1, "the graph is still fading while the target state is available");
    await advance(12_000);
    assert.equal(events.length, 1);
  });

  it("reports weather-only changes and clearing labels without retaining the previous season", async () => {
    const world = await plaza(2, { presets: { ...PRESETS, rain: { season: "warm", weather: "rain" }, plain: {} } });
    const seasons: Array<string | null> = [];
    const weather: Array<string | null> = [];
    world.looks[0]!.subscribe((current) => seasons.push(current.season), "season");
    world.looks[0]!.subscribe((current) => weather.push(current.weather), "weather");
    for (const preset of ["rain", "plain"]) {
      await act(world.pages[OWNER]!, () => world.looks[OWNER]!.switchTo(preset));
      await advance(500);
    }
    assert.deepEqual(seasons, ["warm", null]);
    assert.deepEqual(weather, ["clear", "rain", null]);
  });

  it("unsubscribes independently, clears subscriptions on disposal and ignores later subscriptions", async () => {
    const world = await plaza(3);
    const heard: string[] = [];
    const listener = (current: EnvironmentState): void => {
      heard.push(current.preset);
    };
    const stop = world.looks[2]!.subscribe(listener);
    world.looks[2]!.subscribe(listener);
    stop();
    stop();
    await act(world.pages[OWNER]!, () => world.looks[OWNER]!.switchTo("winter"));
    await advance(500);
    assert.deepEqual(heard, ["day", "day", "winter"]);
    world.looks[2]!.dispose();
    world.looks[2]!.subscribe(listener)();
    await act(world.pages[OWNER]!, () => world.looks[OWNER]!.switchTo("night"));
    await advance(500);
    assert.deepEqual(heard, ["day", "day", "winter"]);
  });

  it("isolates failing subscribers and delivers reentrant switches in order to every listener", async () => {
    const world = await plaza(2, {}, 0);
    const look = world.looks[0]!;
    const heard: string[] = [];
    const from = elapsed();
    look.subscribe(() => {
      throw new Error("subscriber broke");
    });
    look.subscribe((current) => {
      assert.equal(Object.isFrozen(current), true);
      if (current.preset === "winter") look.switchTo("night");
    });
    look.subscribe((current) => heard.push(current.preset));
    await act(world.pages[0]!, () => look.switchTo("winter"));
    await advance(1000);
    assert.deepEqual(heard, ["day", "winter", "night"]);
    assert.deepEqual(presets(world), ["night", "night"]);
    assert.equal(linesSince(from, "subscriber could not apply").length, 3);
  });

  it("continues subscriptions across a host handover without repeating the current state", async () => {
    const world = await plaza(3);
    const heard: string[] = [];
    world.looks[OWNER]!.subscribe((current) => heard.push(current.preset));
    await act(world.pages[OWNER]!, () => world.looks[OWNER]!.switchTo("winter"));
    await advance(500);
    await leave(world.network, world.pages[0]!.uid);
    await advance(3000);
    await act(world.pages[OWNER]!, () => world.looks[OWNER]!.switchTo("day"));
    await advance(500);
    assert.deepEqual(heard, ["day", "winter", "day"]);
  });
});

describe("the room's look", () => {
  it("shows every page the resting look on loading, with nothing left to fade", async () => {
    const world = await plaza(2);
    const payload = lastLook(world, world.pages[1]!);
    assert.equal(payload.seconds, 0);
    assert.deepEqual(channelOf(payload, "fogDensity").from, channelOf(payload, "fogDensity").to);
    assert.deepEqual(presets(world), ["day", "day"]);
  });

  it("switches through the host when the owner asks, and every page's graph fades to it", async () => {
    const world = await plaza(3);
    const answer = await act(world.pages[OWNER]!, () => world.looks[OWNER]!.switchTo("night"));
    assert.deepEqual(answer, { sent: true });
    await advance(500);
    assert.deepEqual(presets(world), ["night", "night", "night"]);
    for (const page of world.pages) {
      const payload = lastLook(world, page);
      near(payload.seconds, 10, 0.2);
      near(channelOf(payload, "fogDensity").from[0]!, 0.01, 1e-6);
      near(channelOf(payload, "fogDensity").to[0]!, 0.03, 1e-6);
      assert.deepEqual(channelOf(payload, "sky").to, [1, 0, 0, 0]);
    }
    assert.equal(world.looks[0]!.view().previous, "day");
  });

  it("lets a named player switch, and turns down anyone else on their page and again at the host", async () => {
    const world = await plaza(4);
    const named = await act(world.pages[NAMED]!, () => world.looks[NAMED]!.switchTo("winter"));
    assert.deepEqual(named, { sent: true });
    await advance(1000);
    assert.deepEqual(presets(world), ["winter", "winter", "winter", "winter"]);
    const from = elapsed();
    const refused = await act(world.pages[3]!, () => world.looks[3]!.switchTo("night"));
    assert.equal(refused.sent, false);
    assert.equal(refused.sent === false && refused.refusal, "notAllowed");
    // a page changed to skip its own check reaches the host, which checks again
    await act(world.pages[3]!, () =>
      world.pages[3]!.scene.OneShot({ tag: "plaza-look:ask", want: "switch", preset: "night", change: 2, pressId: "forged" }),
    );
    await advance(1000);
    assert.deepEqual(presets(world), ["winter", "winter", "winter", "winter"]);
    assert.equal(linesSince(from, "turned down Player 3's switch", "isn't the world's owner").length, 1);
  });

  it("takes the app's word for the owner on the host's own page too", async () => {
    const world = await plaza(2, {}, 0);
    await act(world.pages[0]!, () => world.looks[0]!.switchTo("night"));
    await advance(500);
    assert.deepEqual(presets(world), ["night", "night"]);
  });

  // a two-page room whose host answers its first `prompt` ownership asks at once and holds the rest until `answer`
  const ownershipHeldPlaza = async (
    owner: number,
    prompt: number,
    extra: Partial<EnvironmentOptions> = {},
  ): Promise<Plaza & { answer: () => void }> => {
    const network = await arcadeRoom(2);
    network.owner = playerOf(owner).uid;
    const pages = [0, 1].map((index) => network.page(playerOf(index).uid));
    const world: Plaza = { network, pages, looks: [], graph: new Map(), effectsHeard: new Map() };
    const host = pages[0]!.scene as unknown as { GetRoomInfo(): Promise<unknown> };
    const answered = host.GetRoomInfo();
    let asks = 0;
    const held: Array<() => void> = [];
    host.GetRoomInfo = () => {
      asks += 1;
      return asks <= prompt ? answered : new Promise((resolve) => held.push(() => resolve(answered)));
    };
    for (const page of pages) world.looks.push(await wire(world, page, extra));
    const answer = (): void => {
      for (const release of held) release();
    };
    return { ...world, answer };
  };

  it("serves the host owner's own switch on the one ownership answer the feature and its queue share", async () => {
    const world = await ownershipHeldPlaza(0, 1);
    const sent = await act(world.pages[0]!, () => world.looks[0]!.switchTo("night"));
    assert.deepEqual(sent, { sent: true });
    setTimeout(world.answer, 8000);
    await advance(9000);
    assert.deepEqual(presets(world), ["night", "night"]);
  });

  it("keeps a named host's switch asked while ownership takes 8 s, then applies it once confirmed", async () => {
    const world = await ownershipHeldPlaza(1, 0, { switchers: { uids: [playerOf(0).uid] } });
    const sent = await act(world.pages[0]!, () => world.looks[0]!.switchTo("night"));
    assert.deepEqual(sent, { sent: true });
    setTimeout(world.answer, 8000);
    await advance(7500);
    assert.deepEqual(presets(world), ["day", "day"]);
    await advance(1000);
    assert.deepEqual(presets(world), ["night", "night"]);
  });

  it("frees a named host's switch the queue drops after a suspension, so the next one applies while ownership still hangs", async () => {
    const world = await ownershipHeldPlaza(1, 0, { switchers: { uids: [playerOf(0).uid] } });
    await act(world.pages[0]!, () => world.looks[0]!.switchTo("night"));
    // the whole room sleeps through it, so the host stays the host on waking
    for (const page of world.pages) page.stalled = true;
    await advance(31_000);
    for (const page of world.pages) page.stalled = false;
    await advance(1000);
    assert.equal(world.pages[0]!.game.isHost(), true);
    const sent = await act(world.pages[0]!, () => world.looks[0]!.switchTo("winter"));
    assert.deepEqual(sent, { sent: true });
    await advance(2000);
    assert.deepEqual(presets(world), ["winter", "winter"]);
  });

  it("lands a late joiner on the blend everyone else sees and fades them on from there", async () => {
    const world = await plaza(2);
    await act(world.pages[OWNER]!, () => world.looks[OWNER]!.switchTo("night"));
    await advance(4000);
    const joinedAt = elapsed();
    await arrive(world, 2);
    const payload = lastLook(world, world.pages[2]!);
    const into = (elapsed() - joinedAt) / 1000 + 4;
    near(payload.seconds, 10 - into, 0.3, "only the rest of the fade is left");
    near(channelOf(payload, "fogDensity").from[0]!, 0.01 + 0.02 * (into / 10), 0.001);
    near(payload.stepAt, (0.5 - into / 10) / (1 - into / 10), 0.05, "the sky switches when it does for everyone");
    assert.equal(world.looks[2]!.view().preset, "night");
  });

  it("turns a quick second switch round from the blend players see, not from the first switch's target", async () => {
    const world = await plaza(2);
    await act(world.pages[OWNER]!, () => world.looks[OWNER]!.switchTo("night"));
    await advance(3000);
    await act(world.pages[OWNER]!, () => world.looks[OWNER]!.switchTo("winter"));
    await advance(500);
    for (const page of world.pages) {
      const payload = lastLook(world, page);
      const density = channelOf(payload, "fogDensity");
      near(density.from[0]!, 0.016, 0.001, "30% of the way from day to night");
      near(density.to[0]!, 0.01, 1e-6, "winter keeps the base fog");
      near(payload.seconds, 10, 0.6);
    }
    assert.equal(world.looks[0]!.view().previous, "night");
  });

  it("keeps the last of several presses made before the host answered", async () => {
    const world = await plaza(2);
    await act(world.pages[OWNER]!, () => {
      world.looks[OWNER]!.switchTo("night");
      world.looks[OWNER]!.switchTo("day");
      world.looks[OWNER]!.switchTo("winter");
    });
    await advance(2000);
    assert.deepEqual(presets(world), ["winter", "winter"]);
  });

  it("fires an effect once on every page that hears it, and never for a player who arrives after", async () => {
    const world = await plaza(3);
    await act(world.pages[NAMED]!, () => world.looks[NAMED]!.fire("confetti"));
    await advance(5000);
    for (const page of world.pages) {
      assert.deepEqual(effectsSent(world, page), [1]);
      assert.deepEqual(world.effectsHeard.get(page.uid), ["confetti"]);
    }
    await act(world.pages[OWNER]!, () => world.looks[OWNER]!.switchTo("night"));
    await advance(2000);
    await arrive(world, 3);
    await advance(2000);
    for (const page of world.pages.slice(0, 3))
      assert.deepEqual(effectsSent(world, page), [1], "a later record fires nothing again");
    assert.deepEqual(effectsSent(world, world.pages[3]!), []);
  });

  it("tells the room and serves later presses when the world's own effect callback throws", async () => {
    const broken = (): void => {
      throw new Error("no speaker");
    };
    const world = await plaza(2, { onEffect: broken }, 0);
    const from = elapsed();
    assert.deepEqual(await act(world.pages[0]!, () => world.looks[0]!.fire("confetti")), { sent: true });
    await act(world.pages[0]!, () => world.looks[0]!.switchTo("night"));
    await advance(2000);
    for (const page of world.pages) assert.deepEqual(effectsSent(world, page), [1]);
    assert.deepEqual(presets(world), ["night", "night"]);
    assert.equal(linesSince(from, "onEffect", "no speaker").length, 2);
  });

  it("applies the schedule at each boundary on the host, and a switch by hand holds until the next one", async () => {
    const minute = 60_000;
    const startsAt = Math.ceil((Date.now() + 2 * minute) / minute) * minute;
    const clockTime = (milliseconds: number): string => new Date(milliseconds).toISOString().slice(11, 16);
    const schedule: EnvironmentSchedule = {
      entries: [{ preset: "winter", hours: [clockTime(startsAt), clockTime(startsAt + 3 * minute)] }],
      otherwise: "day",
    };
    const world = await plaza(2, { schedule });
    const heardSeasons: Array<string | null> = [];
    world.looks[1]!.subscribe((current) => heardSeasons.push(current.season), "season");
    assert.deepEqual(presets(world), ["day", "day"]);
    const from = elapsed();
    await advance(startsAt - Date.now() + 1500);
    assert.deepEqual(presets(world), ["winter", "winter"]);
    assert.equal(linesSince(from, "the schedule has reached winter").length, 1);
    await act(world.pages[OWNER]!, () => world.looks[OWNER]!.switchTo("night"));
    await advance(minute);
    assert.deepEqual(presets(world), ["night", "night"], "a switch by hand holds inside the entry");
    await advance(startsAt + 3 * minute - Date.now() + 1500);
    assert.deepEqual(presets(world), ["day", "day"]);
    assert.deepEqual(heardSeasons, ["warm", "cold", "warm"], "scheduled and manual switches use the same subscriptions");
  });

  it("lets only the owner grant switching, where the world allows it", async () => {
    const world = await plaza(3, { switchers: { ownerGrants: true } });
    const refused = await act(world.pages[2]!, () => world.looks[2]!.grant(world.pages[2]!.uid));
    assert.equal(refused.sent === false && refused.refusal, "ownerOnly");
    await act(world.pages[OWNER]!, () => world.looks[OWNER]!.grant(world.pages[2]!.uid));
    await advance(1000);
    assert.deepEqual(world.looks[0]!.view().switchers, [world.pages[2]!.uid]);
    assert.equal(world.looks[2]!.view().mayAsk, true);
    await act(world.pages[2]!, () => world.looks[2]!.switchTo("night"));
    await advance(1000);
    assert.deepEqual(presets(world), ["night", "night", "night"]);
  });

  it("sends a grant and a revoke made at once in turn, so the revoke holds", async () => {
    const world = await plaza(3, { switchers: { ownerGrants: true } });
    const uid = world.pages[2]!.uid;
    const answers = await act(world.pages[OWNER]!, () => [world.looks[OWNER]!.grant(uid), world.looks[OWNER]!.revoke(uid)]);
    assert.deepEqual(answers, [{ sent: true }, { sent: true }]);
    await advance(3000);
    for (const look of world.looks) assert.deepEqual(look.view().switchers, []);
  });

  it("fires every effect pressed before the host answered the first", async () => {
    const world = await plaza(3);
    await act(world.pages[OWNER]!, () => {
      world.looks[OWNER]!.fire("fireworks");
      world.looks[OWNER]!.fire("confetti");
    });
    await advance(3000);
    for (const page of world.pages) assert.deepEqual(world.effectsHeard.get(page.uid), ["fireworks", "confetti"]);
  });

  it("publishes the newest switch when a page that becomes host serves its own waiting presses", async () => {
    const world = await plaza(3);
    const [host, owner] = [world.pages[0]!, world.pages[OWNER]!];
    world.network.drops = ({ from, to }) => from === owner && to === host;
    await act(owner, () => {
      world.looks[OWNER]!.switchTo("night");
      world.looks[OWNER]!.switchTo("winter");
    });
    await advance(500);
    await leave(world.network, host.uid);
    world.network.drops = () => false;
    await advance(3000);
    assert.equal(owner.game.isHost(), true);
    assert.equal((world.network.valueAt("plaza.look") as { preset: string }).preset, "winter");
    assert.deepEqual(
      world.looks.slice(1).map((look) => look.view().preset),
      ["winter", "winter"],
    );
  });

  it("never lets a record written in the new host's first moments grant anyone switching", async () => {
    const world = await plaza(4, { switchers: { ownerGrants: true } });
    const granted = world.pages[3]!.uid;
    await act(world.pages[OWNER]!, () => world.looks[OWNER]!.grant(granted));
    await advance(1000);
    await leave(world.network, world.pages[0]!.uid);
    await advance(300);
    assert.equal(world.pages[OWNER]!.game.isHost(), true);
    const forger = world.pages[2]!;
    const stored = world.network.valueAt("plaza.look") as { serial: number };
    await act(forger, () =>
      forger.scene.SpaceStateSet("plaza.look", {
        ...stored,
        serial: stored.serial + 5,
        switchers: [granted, forger.uid],
      }),
    );
    await advance(200);
    await act(forger, () =>
      forger.scene.OneShot({ tag: "plaza-look:ask", want: "switch", preset: "night", change: 1, pressId: "forged" }),
    );
    await advance(2000);
    assert.deepEqual(
      world.looks.slice(1).map((look) => look.view().preset),
      ["day", "day", "day"],
    );
    assert.deepEqual(world.looks[OWNER]!.view().switchers, [granted], "the grant the old host announced carries over");
    await act(world.pages[3]!, () => world.looks[3]!.switchTo("night"));
    await advance(1000);
    assert.deepEqual(
      world.looks.slice(1).map((look) => look.view().preset),
      ["night", "night", "night"],
    );
  });

  it("fires both of two effects players press at once, and counts each answered only once it is served", async () => {
    const world = await plaza(3);
    await act(world.pages[OWNER]!, () => world.looks[OWNER]!.fire("fireworks"));
    await act(world.pages[NAMED]!, () => world.looks[NAMED]!.fire("confetti"));
    await advance(5000);
    for (const page of world.pages) assert.deepEqual([...world.effectsHeard.get(page.uid)!].sort(), ["confetti", "fireworks"]);
  });

  it("hosts with no granted switchers when the page taking over missed the latest change to them", async () => {
    const world = await plaza(4, { switchers: { ownerGrants: true } });
    const [successor, revoked] = [world.pages[2]!, world.pages[3]!];
    await act(world.pages[OWNER]!, () => world.looks[OWNER]!.grant(revoked.uid));
    await advance(1000);
    world.network.drops = ({ to, message }) => to === successor && message.tag === "plaza-look:host";
    await act(world.pages[OWNER]!, () => world.looks[OWNER]!.revoke(revoked.uid));
    await advance(1000);
    world.network.drops = () => false;
    await leave(world.network, world.pages[0]!.uid);
    await advance(3000);
    await leave(world.network, world.pages[OWNER]!.uid);
    await advance(3000);
    assert.equal(successor.game.isHost(), true);
    assert.deepEqual((world.network.valueAt("plaza.look") as { switchers?: string[] }).switchers ?? [], []);
    const answer = await act(revoked, () => world.looks[3]!.switchTo("night"));
    assert.equal(answer.sent === false && answer.refusal, "notAllowed");
    await act(revoked, () =>
      revoked.scene.OneShot({ tag: "plaza-look:ask", want: "switch", preset: "night", change: 1, pressId: "kept" }),
    );
    await advance(2000);
    assert.deepEqual([world.looks[2]!.view().preset, world.looks[3]!.view().preset], ["day", "day"]);
  });

  it("runs an effect only when the host announces it, never from a record or a message anyone else sends", async () => {
    const world = await plaza(3);
    await act(world.pages[OWNER]!, () => world.looks[OWNER]!.switchTo("night"));
    await advance(1000);
    const forger = world.pages[2]!;
    const stored = world.network.valueAt("plaza.look") as { serial: number; effect: number };
    const event = { id: stored.effect + 1, effect: "fireworks", at: Date.now() };
    await act(forger, () =>
      forger.scene.SpaceStateSet("plaza.look", { ...stored, serial: stored.serial + 1, effect: event.id, effects: [event] }),
    );
    await act(forger, () => forger.scene.OneShot({ tag: "plaza-look:host", ...event }));
    await advance(2000);
    for (const page of world.pages) assert.deepEqual(effectsSent(world, page), []);
  });

  it("leaves nothing guarding the record once the host's page disposes it and wires the room's look again", async () => {
    const world = await plaza(2);
    await advance(5000);
    const host = world.pages[0]!;
    await act(host, () => world.looks[0]!.dispose());
    world.looks[0] = await wire(world, host, {});
    const from = elapsed();
    await act(world.pages[OWNER]!, () => world.looks[OWNER]!.switchTo("night"));
    await advance(3000);
    assert.deepEqual(presets(world), ["night", "night"]);
    assert.equal((world.network.valueAt("plaza.look") as { preset: string }).preset, "night");
    assert.equal(linesSince(from, "changed by someone other").length, 0);
  });

  it("converges every page on the host's resting look when the room has no record and their clocks disagree", async () => {
    const minute = 60_000;
    const startsAt = Math.ceil((Date.now() + 5 * minute) / minute) * minute;
    const clockTime = (milliseconds: number): string => new Date(milliseconds).toISOString().slice(11, 16);
    const schedule: EnvironmentSchedule = {
      entries: [{ preset: "winter", hours: [clockTime(startsAt), clockTime(startsAt + 30 * minute)] }],
      otherwise: "day",
    };
    const network = await arcadeRoom(2);
    network.owner = playerOf(OWNER).uid;
    const pages = [0, 1].map((index) => network.page(playerOf(index).uid));
    pages[1]!.skew = 10 * minute;
    const world: Plaza = { network, pages, looks: [], graph: new Map(), effectsHeard: new Map() };
    for (const page of pages) world.looks.push(await wire(world, page, { schedule }));
    assert.deepEqual(presets(world), ["day", "winter"], "each page starts from its own clock");
    await advance(2000);
    assert.deepEqual(presets(world), ["day", "day"]);
    assert.equal((network.valueAt("plaza.look") as { preset: string }).preset, "day");
    assert.deepEqual(channelOf(lastLook(world, pages[1]!), "particles").to, [0, 0, 0, 0]);
  });

  it("plays two effects in the order pressed when the page holding them becomes host", async () => {
    const world = await plaza(3);
    const [host, owner] = [world.pages[0]!, world.pages[OWNER]!];
    world.network.drops = ({ from, to }) => from === owner && to === host;
    await act(owner, () => {
      world.looks[OWNER]!.fire("fireworks");
      world.looks[OWNER]!.fire("confetti");
    });
    await advance(500);
    await leave(world.network, host.uid);
    world.network.drops = () => false;
    await advance(5000);
    assert.equal(owner.game.isHost(), true);
    for (const page of world.pages.slice(1)) assert.deepEqual(world.effectsHeard.get(page.uid), ["fireworks", "confetti"]);
  });
});
