import assert from "node:assert/strict";
import fs from "node:fs";
import { afterEach, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
  BOT_WORDS,
  type Bot,
  type BotOptions,
  type Bots,
  botsToFill,
  type FollowOrder,
  FOLLOWER_WORDS,
  type Surroundings,
  wireBots,
} from "../src/features/index.ts";
import type { Vec3 } from "../src/math/index.ts";
import { arcadeRoom, playerOf } from "./support/arcadeRoom.ts";
import { advance, asScene, closeRooms, crash, type FakePage, logLines, type Network, runAs } from "./support/fakeRoom.ts";

afterEach(closeRooms);

type Name = "Ash" | "Birch";
type Memory = { turns: number };
type Options = BotOptions<Name, Memory>;
const NAMES: readonly Name[] = ["Ash", "Birch"];

interface Side {
  page: FakePage;
  bots: Bots<Name>;
  looks: string[];
  shown: string[];
  // the follower graph on this player's copy
  graphSays(name: Name, message: string): Promise<void>;
}

interface Arena {
  network: Network;
  sides: Side[];
  // where the scene has everyone, and whether it says anything
  players: Map<string, Vec3>;
  bodies: Map<string, Vec3>;
  isAnswering: boolean;
  answerMs: number;
  isBlocked: boolean;
  playing: Name[];
  turns: { by: string; bot: Bot<Name, Memory>; around: Surroundings<Name>; at: number }[];
  next: (bot: Bot<Name, Memory>, around: Surroundings<Name>) => FollowOrder | null;
}

const placed = (places: Map<string, Vec3>): string =>
  [...places]
    .map(([name, place]) => `(${[place.x, place.y, place.z].map((metres) => metres.toFixed(2)).join(", ")}) ${name}`)
    .join(";");
const at = (across: number, up = 0, along = 0): Vec3 => ({ x: across, y: up, z: along });

type Hear = (event: { detail: string }) => void;
const listener = (hears: Hear[]): BS.GameObject =>
  ({
    On: (_event: string, handler: Hear) => hears.push(handler),
    Off: (_event: string, handler: Hear) => hears.splice(hears.indexOf(handler), 1),
  }) as unknown as BS.GameObject;
const tellAll = (hears: readonly Hear[], detail: string): void => {
  for (const hear of [...hears]) hear({ detail });
};

async function arena(count: number, extra: Partial<Options> = {}): Promise<Arena> {
  const world: Arena = {
    network: await arcadeRoom(count),
    sides: [],
    players: new Map([...Array(count).keys()].map((index) => [playerOf(index).uid, at(5 + index, 1.6)])),
    bodies: new Map([
      ["Ash", at(0)],
      ["Birch", at(200)],
    ]),
    isAnswering: true,
    answerMs: 30,
    isBlocked: false,
    playing: [...NAMES],
    turns: [],
    next: ({ order }) => order,
  };
  for (const index of Array(count).keys()) {
    const page = world.network.page(playerOf(index).uid);
    const hears: Hear[] = [];
    const [looks, shown]: [string[], string[]] = [[], []];
    const answer = (id: string, text: string): Promise<void> => {
      assert.equal(id, BOT_WORDS.look);
      looks.push(text);
      const [number, ...lines] = text.split(BOT_WORDS.between);
      const clear = lines.map(() => (world.isBlocked ? "0" : "1")).join("");
      const reply = [number, clear, placed(world.players), placed(world.bodies)].join(BOT_WORDS.under);
      if (world.isAnswering) setTimeout(() => tellAll(hears, reply), world.answerMs);
      return Promise.resolve();
    };
    Object.assign(page.scene, { SendToVisualScripting: answer });
    const heardFrom: Record<Name, Hear[]> = { Ash: [], Birch: [] };
    const bots = await runAs(page, () =>
      wireBots<Name, Memory>(asScene(page.scene), page.store, page.game, {
        tag: "arena-bots",
        eyes: listener(hears),
        bodies: { Ash: listener(heardFrom.Ash), Birch: listener(heardFrom.Birch) },
        playing: () => world.playing,
        onPlaying: (name, isPlaying) => shown.push(`${name} ${isPlaying}`),
        begin: () => ({ turns: 0 }),
        think(bot, around) {
          bot.memory.turns += 1;
          world.turns.push({ by: page.uid, bot, around, at: Date.now() });
          return world.next(bot, around);
        },
        ...extra,
      }),
    );
    const graphSays = (name: Name, message: string): Promise<void> => runAs(page, () => tellAll(heardFrom[name], message));
    world.sides.push({ page, bots, looks, shown, graphSays });
  }
  return world;
}

const orderIn = ({ sides }: Arena, name: Name): Promise<unknown> => {
  const { page } = sides.at(-1)!;
  return runAs(page, () => page.store.read(`${FOLLOWER_WORDS.keyStart}${name}`, "Test"));
};
const turnsOf = ({ turns }: Arena, name: Name) => turns.filter(({ bot }) => bot.name === name);

describe("bots", () => {
  it("think on the host's page alone, and everyone gets the order", async () => {
    const world = await arena(3);
    world.next = ({ name }) => (name === "Ash" ? { spot: at(3, 0, -4.256) } : null);
    await advance(3000);
    assert.deepEqual(new Set(world.turns.map(({ by }) => by)), new Set([world.sides[0]!.page.uid]));
    assert.equal(await orderIn(world, "Ash"), "spot 3 0 -4.26");
    assert.deepEqual([world.sides[1]!.looks, world.sides[2]!.looks], [[], []], "the other pages ask their scene nothing");
  });

  it("think often near a player and seldom far from everyone", async () => {
    const world = await arena(1);
    await advance(2000);
    world.turns = [];
    await advance(10_000);
    const [near, far] = [turnsOf(world, "Ash").length, turnsOf(world, "Birch").length];
    assert.ok(near >= 38 && near <= 41, `${near} turns near a player`);
    assert.ok(far >= 9 && far <= 11, `${far} turns far from them`);
  });

  it("know who is near, nearest first, and whom they can see", async () => {
    const world = await arena(2);
    world.bodies.set("Birch", at(0, 0, 3));
    world.players.set(playerOf(0).uid, at(0, 1.5, 10));
    world.players.set(playerOf(1).uid, at(0, 1.5, 60));
    await advance(3000);
    const { around } = turnsOf(world, "Ash").at(-1)!;
    assert.deepEqual(
      around.players.map(({ name, metres, inSight }) => [name, metres, inSight]),
      [
        [playerOf(0).uid, 10, true],
        [playerOf(1).uid, 60, false],
      ],
    );
    assert.deepEqual(
      around.bots.map(({ name, metres, inSight }) => [name, metres, inSight]),
      [["Birch", 3, true]],
    );
    world.isBlocked = true;
    await advance(1000);
    const behindWall = turnsOf(world, "Ash").at(-1)!.around;
    assert.ok([...behindWall.players, ...behindWall.bots].every(({ inSight }) => !inSight));
  });

  it("never lose sight of someone in plain view between two turns", async () => {
    const world = await arena(1);
    await advance(20_000);
    assert.ok(turnsOf(world, "Ash").every(({ around }) => around.players[0]!.inSight));
  });

  it("pass over a player whose body isn't there yet", async () => {
    const world = await arena(1);
    world.players.set("uid-new", at(0, 0, 0));
    await advance(3000);
    assert.deepEqual(
      turnsOf(world, "Ash")
        .at(-1)!
        .around.players.map(({ name }) => name),
      [playerOf(0).uid],
    );
  });

  it("send an order only when it changes", async () => {
    const world = await arena(1);
    let step = 0;
    world.next = () => {
      step += 0.001;
      return { spot: at(8 + step) };
    };
    await advance(10_000);
    const written = world.network.writes.filter(({ path }) => path === `${FOLLOWER_WORDS.keyStart}Ash`);
    assert.equal(written.length, 1);
    assert.ok(turnsOf(world, "Ash").at(-1)!.bot.orderSeconds > 5);
  });

  it("take their next turn as soon as they get there, whoever's copy walks them", async () => {
    const world = await arena(2);
    world.next = ({ name }) => (name === "Birch" ? { spot: at(150) } : null);
    await advance(4000);
    const sent = Date.now();
    await world.sides[1]!.graphSays("Birch", "reached:spot 150 0 0|spot 150 0 0");
    await advance(900);
    const turn = turnsOf(world, "Birch").find(({ bot }) => bot.reached !== null)!;
    assert.deepEqual(turn.bot.reached, { spot: at(150) });
    assert.ok(turn.at - sent < 400, "though nobody is near");
    world.next = () => ({ spot: at(100) });
    await advance(3000);
    assert.equal(turnsOf(world, "Birch").at(-1)!.bot.reached, null, "a new order is on its way again");
  });

  it("are told of a player they got to once each time, as that player may walk off", async () => {
    const world = await arena(1);
    const chase = { only: [playerOf(0).uid] };
    world.next = () => chase;
    await advance(3000);
    for (const _time of ["first", "second"]) {
      world.turns = [];
      const [text, side] = [`only ${playerOf(0).uid}`, world.sides[0]!];
      await side.graphSays("Ash", `reached:${playerOf(0).uid}|${text}`);
      await advance(2000);
      const told = turnsOf(world, "Ash").filter(({ bot }) => bot.reached !== null);
      assert.deepEqual(
        told.map(({ bot }) => bot.reached),
        [{ uid: playerOf(0).uid }],
      );
    }
  });

  it("keep an order given as they come into play, and an arrival under one given twice", async () => {
    const world = await arena(1);
    world.playing = [];
    await advance(3000);
    world.playing = ["Ash"];
    const [side] = world.sides as [Side];
    const stand = (): Promise<boolean> => runAs(side.page, () => side.bots.order("Ash", { stand: at(1) }));
    await stand();
    await advance(200);
    await side.graphSays("Ash", "reached:stand 1 0 0|stand 1 0 0");
    await advance(3000);
    assert.equal(await orderIn(world, "Ash"), "stand 1 0 0");
    await stand();
    await advance(1000);
    assert.deepEqual(turnsOf(world, "Ash").at(-1)!.bot.reached, { stand: at(1) });
    const written = world.network.writes.filter(({ path }) => path === `${FOLLOWER_WORDS.keyStart}Ash`).map(({ value }) => value);
    assert.ok(!written.includes(""), "it was never told to rest");
  });

  it("go on thinking when the scene is slow to answer", async () => {
    const world = await arena(1);
    world.answerMs = 600;
    const before = logLines.length;
    await advance(10_000);
    assert.ok(turnsOf(world, "Ash").length >= 8);
    assert.ok(!logLines.slice(before).some(({ line }) => line.includes("hasn't answered")));
  });

  it("start anew under the next host when the first one leaves", async () => {
    const world = await arena(3);
    world.next = () => ({ spot: at(9) });
    await advance(3000);
    const [host, next] = world.sides;
    crash(world.network, host!.page.uid);
    world.turns = [];
    await advance(15_000);
    assert.deepEqual(new Set(world.turns.map(({ by }) => by)), new Set([next!.page.uid]));
    const first = turnsOf(world, "Ash")[0]!.bot;
    assert.deepEqual([first.order, first.memory.turns > 0], [null, true]);
    const written = world.network.writes.filter(({ path }) => path === `${FOLLOWER_WORDS.keyStart}Ash`).map(({ value }) => value);
    assert.deepEqual(written, ["spot 9 0 0", "", "spot 9 0 0"], "so the graph tells the new host when it gets there");
  });

  it("show and put away on every page, and rest while out of play", async () => {
    const world = await arena(2);
    world.next = () => ({ except: [] });
    await advance(3000);
    world.playing = ["Ash"];
    await advance(1000);
    for (const { shown } of world.sides) assert.deepEqual(shown, ["Ash true", "Birch true", "Birch false"]);
    assert.deepEqual([await orderIn(world, "Ash"), await orderIn(world, "Birch")], ["except ", ""]);
    world.turns = [];
    await advance(2000);
    assert.equal(turnsOf(world, "Birch").length, 0);
    world.playing = [];
    await advance(1000);
    const asked = world.sides[0]!.looks.length;
    await advance(5000);
    assert.equal(world.sides[0]!.looks.length, asked, "with no bots in play the scene is asked nothing");
  });

  it("go on when one bot's own rules fail, and say which", async () => {
    const world = await arena(1);
    world.next = ({ name }) => {
      if (name === "Ash") throw new Error("no such weapon");
      return { place: 1 };
    };
    await advance(4000);
    assert.equal(await orderIn(world, "Birch"), "place 1");
    assert.ok(logLines.some(({ line }) => line.includes('"Ash" (no such weapon)')));
  });

  it("say so when the scene doesn't answer, and carry on once it does", async () => {
    const world = await arena(1);
    world.isAnswering = false;
    const before = logLines.length;
    await advance(9000);
    assert.equal(logLines.slice(before).filter(({ line }) => line.includes("hasn't answered")).length, 1);
    world.isAnswering = true;
    world.turns = [];
    await advance(3000);
    assert.ok(world.turns.length > 0);
  });

  it("say so once when a body has another name in the scene", async () => {
    const world = await arena(1);
    world.bodies.delete("Birch");
    const before = logLines.length;
    await advance(5000);
    assert.equal(logLines.slice(before).filter(({ line }) => line.includes(`doesn't report "Birch"`)).length, 1);
    assert.ok(turnsOf(world, "Ash").length > 0);
  });

  it("take an order from the world's own events, on the host alone", async () => {
    const world = await arena(2);
    await advance(2000);
    const [host, guest] = world.sides as [Side, Side];
    assert.equal(await runAs(guest.page, () => guest.bots.order("Ash", { stand: at(1) })), false);
    assert.equal(await runAs(host.page, () => host.bots.order("Ash", { stand: at(1) })), true);
    await advance(500);
    assert.equal(await orderIn(world, "Ash"), "stand 1 0 0");
    assert.deepEqual(turnsOf(world, "Ash").at(-1)!.bot.order, { stand: at(1) });
  });

  it("fill the places people leave, the last ones giving way first", () => {
    const names = ["a", "b", "c", "d"];
    assert.deepEqual(botsToFill(names, 4, 1), ["a", "b", "c"]);
    assert.deepEqual(botsToFill(names, 4, 2), ["a", "b"]);
    assert.deepEqual(botsToFill(names, 4, 6), []);
    assert.deepEqual(botsToFill(names, 9, 1), names);
  });
});

describe("the words the bot graph shares", () => {
  const graphSide = fs.readFileSync(fileURLToPath(new URL("../unity/Editor/Bots.cs", import.meta.url)), "utf8");

  it("are the same on both sides", () => {
    const constants = { look: "LookMessage", between: "Between", under: "Under", clear: "Clear" };
    for (const [word, name] of Object.entries(constants))
      assert.ok(graphSide.includes(`${name} = "${BOT_WORDS[word as keyof typeof BOT_WORDS]}"`), `${name} in Bots.cs`);
    const pageSide = fs.readFileSync(fileURLToPath(new URL("../src/features/bots/bots.ts", import.meta.url)), "utf8");
    assert.equal(/SightMetres = (\d+)f/.exec(graphSide)?.[1], /SIGHT_METRES = (\d+);/.exec(pageSide)?.[1]);
  });
});
