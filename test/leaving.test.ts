import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { waitUntilGone } from "../src/net/room.ts";

describe("a player leaving", () => {
  it("elects only once the world's room no longer lists the leaver", (context) => {
    context.mock.timers.enable({ apis: ["setTimeout"] });
    const room = new Set(["host", "guest"]);
    let elected = 0;
    waitUntilGone(
      "host",
      () => room,
      () => elected++,
    );
    context.mock.timers.tick(300);
    assert.equal(elected, 0);
    room.delete("host");
    context.mock.timers.tick(100);
    assert.equal(elected, 1);
  });

  it("elects at once when the leaver is already gone or unnamed", () => {
    let elected = 0;
    waitUntilGone(
      "host",
      () => new Set(["guest"]),
      () => elected++,
    );
    waitUntilGone(
      null,
      () => new Set(["host"]),
      () => elected++,
    );
    assert.equal(elected, 2);
  });

  it("stops waiting after two seconds and lets silence take over", (context) => {
    context.mock.timers.enable({ apis: ["setTimeout"] });
    let elected = 0;
    waitUntilGone(
      "host",
      () => new Set(["host"]),
      () => elected++,
    );
    for (let step = 0; step < 19; step++) context.mock.timers.tick(100);
    assert.equal(elected, 0);
    context.mock.timers.tick(100);
    assert.equal(elected, 1);
  });
});
