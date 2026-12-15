import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  type AnnouncedBuild,
  type BuildStamp,
  buildBanner,
  type HostedRoom,
  hostLine,
  type RoomBuilds,
  type UpdateNotice,
  watchForUpdates,
} from "../src/net/index.ts";

const MINE: BuildStamp = { id: "mine", builtAt: 1, compatibility: 2, version: "0.1.0" };
const FORGED: BuildStamp = { id: "forged", builtAt: 2, compatibility: 999, version: "9.9.9" };
const UPLOADED: BuildStamp = { id: "uploaded", builtAt: 3, compatibility: 3, version: "0.2.0" };

// the live script serves whichever build was uploaded last
function serveLive(stamp: BuildStamp): void {
  globalThis.fetch = (async () => new Response(`${buildBanner(stamp)}\nrest of the script`)) as typeof fetch;
}

const settle = (): Promise<void> => new Promise((resolve) => setImmediate(resolve));

function watchingPage(): { game: HostedRoom; notices: UpdateNotice[]; announce(stamp: BuildStamp): void } {
  const game = { host: "host", watchOnly: false, me: () => "me", isHost: () => false, room: () => new Set(["me", "host"]) };
  let newest: BuildStamp | null = null;
  const listeners: (() => void)[] = [];
  const builds = {
    mine: MINE,
    announceWatchOnly: async () => {},
    storedCompatibility: () => null,
    newestInRoom: () => newest,
    onChange: (listener: () => void) => listeners.push(listener),
    confirmLive: () => {},
  } as unknown as RoomBuilds;
  const notices: UpdateNotice[] = [];
  watchForUpdates(game as unknown as HostedRoom, builds, {
    scriptUrl: "https://example.test/script.js",
    onUpdate: (notice) => notices.push(notice),
  });
  return {
    game: game as unknown as HostedRoom,
    notices,
    announce(stamp) {
      newest = stamp;
      for (const listener of listeners) listener();
    },
  };
}

describe("a build announced in the room", () => {
  it("leaves the page playing when the live script doesn't confirm it", async (context) => {
    context.mock.timers.enable({ apis: ["setInterval"] });
    serveLive(MINE);
    const page = watchingPage();
    page.announce(FORGED);
    await settle();
    assert.equal(page.game.watchOnly, false);
    assert.deepEqual(page.notices, []);
  });

  it("sets the page watch-only once the live script carries it", async (context) => {
    context.mock.timers.enable({ apis: ["setInterval"] });
    serveLive(MINE);
    const page = watchingPage();
    await settle();
    serveLive(UPLOADED);
    page.announce(UPLOADED);
    await settle();
    assert.equal(page.game.watchOnly, true);
    assert.equal(page.notices[0]?.kind, "incompatible");
  });
});

describe("the live script's banner", () => {
  it("is read even when the rest of the stream fails to cancel, with no rejection left unhandled", async (context) => {
    context.mock.timers.enable({ apis: ["setInterval"] });
    const unhandled: unknown[] = [];
    const note = (reason: unknown): void => void unhandled.push(reason);
    process.on("unhandledRejection", note);
    context.after(() => process.off("unhandledRejection", note));
    const banner = new TextEncoder().encode(`${buildBanner(UPLOADED)}\n`);
    globalThis.fetch = (async () =>
      ({
        ok: true,
        body: {
          getReader: () => ({
            read: async () => ({ value: banner, done: false }),
            cancel: async () => {
              throw new Error("the stream already failed");
            },
          }),
        },
      }) as unknown as Response) as typeof fetch;
    const page = watchingPage();
    await settle();
    await settle();
    assert.equal(page.notices[0]?.kind, "incompatible");
    assert.deepEqual(unhandled, []);
  });
});

describe("the line of hosts", () => {
  const announced = (stamp: BuildStamp): AnnouncedBuild => ({ ...stamp, watchOnly: false });

  it("passes over an announcement above every compatibility this page can vouch for", () => {
    const builds = new Map([
      ["honest", announced(MINE)],
      ["forger", announced(FORGED)],
    ]);
    assert.deepEqual(hostLine(builds, new Set(["honest", "forger"]), null, MINE), ["honest"]);
  });

  it("puts an announcement newer than the vouched build last, whatever it claims", () => {
    const builds = new Map([
      ["a-forger", announced({ ...MINE, builtAt: 9e15 })],
      ["honest", announced(MINE)],
    ]);
    assert.deepEqual(hostLine(builds, new Set(["a-forger", "honest"]), null, MINE), ["honest", "a-forger"]);
    const uploaded = { ...MINE, id: "uploaded", builtAt: 9e15 };
    assert.deepEqual(hostLine(builds, new Set(["a-forger", "honest"]), null, uploaded), ["a-forger", "honest"]);
  });
});
