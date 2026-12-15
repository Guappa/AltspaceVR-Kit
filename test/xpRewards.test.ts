import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it, mock } from "node:test";
import { roundsHeldHere } from "../src/features/xpRewards/heldHere.ts";
import { MOST_XP_KEYS, XP_GRANT_GAP_MS, xpKeysProblem, xpRewards } from "../src/features/xpRewards/rewards.ts";
import { TEXT } from "../src/text.ts";

type Key = "round_won" | "game_finished";
const KEYS: readonly Key[] = ["round_won", "game_finished"];

const status = (canEarn: boolean, xpLimitReached = false) => ({
  signedIn: true,
  loaded: true,
  xpLimitReached,
  weeklyLimit: { reached: xpLimitReached, earned: 40, max: 1000, remaining: 960, resetsAt: "2026-12-14T00:00:00Z" },
  keys: { round_won: { state: canEarn ? "available" : "claimed", canEarn, xp: 5, claimed: 0, limit: 2 } },
});

function fakeWorld(watchOnly = false) {
  const calls: string[] = [];
  const granted: Key[] = [];
  let answer: (reply: BS.HostExtensionReply) => void = () => {};
  let listener: ((event: CustomEvent<BS.HostExtensionEvent>) => void) | null = null;
  const scene = {
    On(event: string, handler: (event: CustomEvent<BS.HostExtensionEvent>) => void): void {
      calls.push(`On ${event}`);
      listener = handler;
    },
    HostExtension(extension: string, command: string, data: object): Promise<BS.HostExtensionReply> {
      calls.push(`${extension} ${command} ${JSON.stringify(data)}`);
      return new Promise((resolve) => {
        answer = resolve;
      });
    },
  } as unknown as Pick<BS.Scene, "On" | "HostExtension">;
  const room = { watchOnly };
  let now = 0;
  let limits = 0;
  const rewards = xpRewards({
    scene,
    room,
    keys: KEYS,
    grantKey: async (key) => void granted.push(key),
    onWeeklyLimitReached: () => limits++,
    clock: () => now,
  });
  const push = (command: string, evt: string, data: unknown): void =>
    listener?.({ detail: { command, evt, data } } as CustomEvent<BS.HostExtensionEvent>);
  const reply = async (fields: object): Promise<void> => {
    answer({ ok: true, ...fields });
    await Promise.resolve();
  };
  return {
    rewards,
    room,
    calls,
    granted,
    push,
    reply,
    limits: () => limits,
    advance: (ms: number) => {
      now += ms;
    },
  };
}

describe("XP rewards", () => {
  let warned: string[];
  beforeEach(() => {
    warned = [];
    mock.method(console, "warn", (line: string) => warned.push(line));
  });
  afterEach(() => mock.restoreAll());

  it("listens before it names every key, and a status event outranks the first reply", async () => {
    const world = fakeWorld();
    assert.deepEqual(world.calls, ["On host-ext", `xp status ${JSON.stringify({ keys: KEYS })}`]);
    assert.equal(world.rewards.status().loaded, false);
    world.push("xp", "status", status(false));
    await world.reply(status(true));
    assert.equal(world.rewards.canEarn("round_won"), false, "the reply landed after a newer event");
    world.push("match", "changed", status(true));
    assert.equal(world.rewards.canEarn("round_won"), false, "another service's event is not a status");
    world.push("xp", "status", status(true));
    assert.equal(world.rewards.canEarn("round_won"), true);
    assert.equal(world.rewards.canEarn("game_finished"), false, "a key the app hasn't looked up can't be earned yet");
  });

  it("takes the first reply when no loaded status came before it, and later events over it", async () => {
    const world = fakeWorld();
    world.push("xp", "status", { loaded: false, signedIn: true, keys: {} });
    await world.reply(status(true));
    assert.equal(world.rewards.canEarn("round_won"), true);
    assert.equal(world.rewards.status().weeklyLimit?.remaining, 960);
    world.push("xp", "status", status(false));
    assert.equal(world.rewards.status().keys.round_won?.state, "claimed");
  });

  it("tells each watcher every status and the weekly limit's hook only once", async () => {
    const world = fakeWorld();
    const seen: boolean[] = [];
    const stop = world.rewards.onStatus((next) => seen.push(next.xpLimitReached));
    await world.reply(status(true, true));
    world.push("xp", "status", status(false, true));
    stop();
    world.push("xp", "status", status(true));
    assert.deepEqual(seen, [true, true]);
    assert.equal(world.limits(), 1);
  });

  it("says why when the app refuses the status ask", async () => {
    const world = fakeWorld();
    world.push("xp", "status", "not a status");
    assert.equal(world.rewards.status().loaded, false);
    await world.reply({ ok: false, error: "timeout" });
    assert.equal(world.rewards.status().loaded, false);
    assert.deepEqual(warned, [TEXT.xp.statusRefused("timeout")]);
  });

  it("sends nothing from a page that only watches", () => {
    const world = fakeWorld(true);
    assert.equal(world.rewards.grant("round_won"), "watching");
    assert.deepEqual(world.granted, []);
    world.room.watchOnly = false;
    assert.equal(world.rewards.grant("round_won"), "sent");
    assert.deepEqual(world.granted, ["round_won"]);
  });

  it("holds each key apart from its own last grant, never from another key's", () => {
    const world = fakeWorld();
    assert.equal(world.rewards.grant("round_won"), "sent");
    assert.equal(world.rewards.grant("game_finished"), "sent", "a game's last round can pay two keys at once");
    assert.equal(world.rewards.grant("round_won"), "too-soon");
    world.advance(XP_GRANT_GAP_MS);
    assert.equal(world.rewards.grant("round_won"), "sent");
    assert.deepEqual(world.granted, ["round_won", "game_finished", "round_won"]);
  });

  it("refuses a key the world didn't name, and warns when a grant fails", async () => {
    const world = fakeWorld();
    assert.equal(world.rewards.grant("found_secret" as Key), "unnamed");
    assert.deepEqual(world.granted, []);
    const failing = xpRewards({
      scene: { On: () => {} } as unknown as Pick<BS.Scene, "On" | "HostExtension">,
      room: { watchOnly: false },
      keys: ["round_won"],
      grantKey: () => Promise.reject(new Error("gone")),
    });
    assert.equal(failing.grant("round_won"), "sent");
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(warned.length, 2);
    assert.match(warned[1]!, /round_won.*gone/);
  });
});

describe("XP keys", () => {
  it("passes keys the app's key rule accepts, and names the first it would refuse", () => {
    assert.equal(xpKeysProblem(["round_won", "game.finished-2", "a".repeat(64)]), null);
    assert.equal(xpKeysProblem([]), TEXT.xp.noKeys);
    for (const bad of ["Round_Won", "round won", "", "a".repeat(65), "prize!"])
      assert.equal(xpKeysProblem(["round_won", bad]), TEXT.xp.badKey(bad));
  });

  it("allows as many distinct keys as the app names, and throws past them", () => {
    const keys = Array.from({ length: MOST_XP_KEYS }, (_unused, at) => `goal_${at}`);
    assert.equal(xpKeysProblem([...keys, keys[0]!]), null, "a repeat names no new key");
    const tooMany = [...keys, "one_more"];
    assert.equal(xpKeysProblem(tooMany), TEXT.xp.tooManyKeys(MOST_XP_KEYS + 1, MOST_XP_KEYS));
    assert.throws(
      () =>
        xpRewards({
          scene: { On: () => {} } as unknown as Pick<BS.Scene, "On" | "HostExtension">,
          room: { watchOnly: false },
          keys: tooMany,
          grantKey: async () => {},
        }),
      { message: TEXT.xp.tooManyKeys(MOST_XP_KEYS + 1, MOST_XP_KEYS) },
    );
  });
});

describe("rounds held here", () => {
  it("counts each round this page saw finish once, and starts over for a new game", () => {
    const held = roundsHeldHere();
    assert.equal(held.roundDone("game-1", 1), 1);
    assert.equal(held.roundDone("game-1", 2), 2);
    assert.equal(held.roundDone("game-1", 2), 2, "a round heard twice counts once");
    assert.equal(held.roundDone("game-2", 1), 1, "a new game's id starts over");
    held.roundDone("game-2", 2);
    held.roundDone("game-2", 3);
    assert.equal(held.roundDone("game-2", 1), 1, "a round below one seen means the game started again");
    assert.equal(held.count(), 1);
  });

  it("pays a whole game's reward only to a page present for its share of the rounds", () => {
    const rounds = 15;
    const share = 2 / 3;
    const whole = roundsHeldHere();
    for (let round = 1; round <= rounds; round++) whole.roundDone(1, round);
    assert.equal(whole.heldShare(rounds, share), true);
    const enough = roundsHeldHere();
    for (let round = 6; round <= rounds; round++) enough.roundDone(1, round);
    assert.equal(enough.count(), 10);
    assert.equal(enough.heldShare(rounds, share), true, "ten of fifteen is two thirds exactly");
    const late = roundsHeldHere();
    for (let round = 7; round <= rounds; round++) late.roundDone(1, round);
    assert.equal(late.heldShare(rounds, share), false, "a late joiner earns the rounds they saw, not the game");
  });
});
