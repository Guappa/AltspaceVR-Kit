import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  type AnnouncedBuild,
  type BuildStamp,
  buildBanner,
  type HostedRoom,
  hostLine,
  newerBuild,
  readAliveStamp,
  readBuildBanner,
  readBuildStamp,
  roomBuilds,
  roomWasEmpty,
  staleAfterSeconds,
  updateFor,
  wireBuilds,
} from "../src/net/index.ts";
import type { Store } from "../src/sdk/store.ts";

const OLD: BuildStamp = { id: "a1b2c3d", builtAt: 1000, compatibility: 1, version: "1.0.0" };
const LATER: BuildStamp = { ...OLD, id: "e4f5a6b", builtAt: 2000, version: "1.1.0" };
const BREAKING: BuildStamp = { ...OLD, id: "c7d8e9f", builtAt: 500, compatibility: 2, version: "2.0.0" };

const announced = (stamp: BuildStamp, watchOnly = false): AnnouncedBuild => ({ ...stamp, watchOnly });

describe("which build is newer", () => {
  it("is decided by compatibility first, then build time, then id", () => {
    assert.equal(newerBuild(BREAKING, LATER), true);
    assert.equal(newerBuild(LATER, OLD), true);
    assert.equal(newerBuild(OLD, LATER), false);
    assert.equal(newerBuild({ ...OLD, id: "b" }, { ...OLD, id: "a" }), true);
    assert.equal(newerBuild(OLD, OLD), false);
  });

  it("names an update compatible only where the compatibility number is the same", () => {
    assert.deepEqual(updateFor(OLD, LATER), { kind: "compatible", buildId: LATER.id, version: "1.1.0" });
    assert.deepEqual(updateFor(OLD, BREAKING), { kind: "incompatible", buildId: BREAKING.id, version: "2.0.0" });
    assert.equal(updateFor(OLD, { ...OLD }), null);
    assert.deepEqual(updateFor(LATER, OLD)?.kind, "compatible");
  });
});

describe("a build's banner", () => {
  it("reads back the stamp its bundle's first line carries", () => {
    assert.deepEqual(readBuildBanner(`${buildBanner(LATER)}\n(function () {})();`), LATER);
  });

  it("is nothing on a script without one, or with a broken one", () => {
    assert.equal(readBuildBanner("(function () {})();"), null);
    assert.equal(readBuildBanner("// build {not json"), null);
  });

  it("takes only a stamp whose fields all check, the version optional", () => {
    assert.deepEqual(readBuildStamp({ id: "x", builtAt: 1, compatibility: 0 }), {
      id: "x",
      builtAt: 1,
      compatibility: 0,
      version: "",
    });
    for (const spoiled of [
      { id: "" },
      { id: "x".repeat(65) },
      { builtAt: Number.NaN },
      { compatibility: -1 },
      { compatibility: 1.5 },
    ]) {
      assert.equal(readBuildStamp({ ...OLD, ...spoiled }), null);
    }
  });
});

describe("the line of hosts", () => {
  const room = new Set(["uid-a", "uid-b", "uid-c"]);

  it("puts the newest build first and leaves out older compatibilities and watchers", () => {
    const builds = new Map([
      ["uid-a", announced(OLD)],
      ["uid-b", announced(LATER)],
      ["uid-c", announced(LATER, true)],
    ]);
    assert.deepEqual(hostLine(builds, room), ["uid-b", "uid-a"]);
    builds.set("uid-c", announced(BREAKING));
    assert.deepEqual(hostLine(builds, room), ["uid-c"]);
  });

  it("leaves out everyone below the stored game's compatibility", () => {
    assert.deepEqual(hostLine(new Map([["uid-a", announced(OLD)]]), room, 2), []);
  });

  it("still elects someone in a room whose pages announce no builds", () => {
    assert.deepEqual(hostLine(new Map(), room), ["uid-a", "uid-b", "uid-c"]);
  });

  it("reads only the entries that check as announcements", () => {
    const read = roomBuilds({ "uid-a": { ...OLD, watchOnly: true }, "uid-b": { id: 3 }, "uid-c": "nonsense" });
    assert.deepEqual([...read.keys()], ["uid-a"]);
    assert.equal(read.get("uid-a")?.watchOnly, true);
  });
});

describe("an empty room", () => {
  const NOW = 1_000_000;

  it("starts fresh for someone else arriving alone once the host's stamp is older than the resume window", () => {
    assert.equal(roomWasEmpty({ uid: "uid-a", at: NOW - 121_000 }, "uid-b", false, NOW), true);
    assert.equal(roomWasEmpty({ uid: "uid-a", at: NOW - 119_000 }, "uid-b", false, NOW), false);
  });

  it("keeps the game for a player arriving alone while the host reloads for a new version", () => {
    assert.equal(roomWasEmpty({ uid: "uid-a", at: NOW - 30_000 }, "uid-b", false, NOW), false);
  });

  it("gives a slow-beating stamp at least the resume window and two and a half missed beats", () => {
    assert.equal(staleAfterSeconds(2), 120);
    assert.equal(staleAfterSeconds(60), 150);
  });

  it("lets a solo player whose own connection dropped carry on for two minutes", () => {
    assert.equal(roomWasEmpty({ uid: "uid-a", at: NOW - 6000 }, "uid-a", false, NOW), false);
    assert.equal(roomWasEmpty({ uid: "uid-a", at: NOW - 121_000 }, "uid-a", false, NOW), true);
  });

  it("carries an unstamped room on while others are present, and starts fresh where nobody ever stamped it", () => {
    assert.equal(roomWasEmpty(null, "uid-b", true, NOW), false);
    assert.equal(roomWasEmpty(null, "uid-b", false, NOW), true);
  });

  it("never wipes a game while anyone else is present, however long its host has been quiet", () => {
    assert.equal(roomWasEmpty({ uid: "uid-a", at: NOW - 600_000 }, "uid-b", true, NOW), false);
    assert.equal(roomWasEmpty({ uid: "uid-a", at: NOW - 2000 }, "uid-b", true, NOW), false);
  });

  it("reads a stamp only with a uid and a finite time", () => {
    assert.deepEqual(readAliveStamp({ uid: "uid-a", at: 5 }), { uid: "uid-a", at: 5 });
    for (const spoiled of [null, "x", { uid: 1, at: 5 }, { uid: "uid-a", at: Number.POSITIVE_INFINITY }]) {
      assert.equal(readAliveStamp(spoiled), null);
    }
  });
});

// a store that writes down every path it is handed and says whether the write landed
function recordingStore(writes: string[], lands: boolean): Store {
  return {
    shared: true,
    watch() {},
    read: async () => undefined,
    share: async (path: string) => {
      writes.push(path);
      return lands;
    },
  } as unknown as Store;
}

describe("a build announcement", () => {
  it("goes out once the page knows its player, when it didn't yet at first", async (context) => {
    context.mock.timers.enable({ apis: ["setTimeout"] });
    const writes: string[] = [];
    let me: string | undefined;
    const game = { me: () => me, room: () => new Set<string>() } as unknown as HostedRoom;
    const builds = await wireBuilds(recordingStore(writes, true), game, { buildsPath: "builds", build: OLD });
    await builds.announce();
    me = "uid-anna";
    context.mock.timers.tick(5000);
    assert.deepEqual(writes, ["builds.uid-anna"]);
  });

  it("goes again after a write that failed, but not after one the store refuses for its key", async (context) => {
    context.mock.timers.enable({ apis: ["setTimeout"] });
    const announced = async (me: string): Promise<number> => {
      const writes: string[] = [];
      const game = { me: () => me, room: () => new Set<string>() } as unknown as HostedRoom;
      await (await wireBuilds(recordingStore(writes, false), game, { buildsPath: "builds", build: OLD })).announce();
      for (let tick = 0; tick < 3; tick++) {
        context.mock.timers.tick(5000);
        await Promise.resolve();
      }
      return writes.length;
    };
    assert.equal(await announced("uid-anna"), 4);
    assert.equal(await announced("a".repeat(65)), 1);
  });
});
