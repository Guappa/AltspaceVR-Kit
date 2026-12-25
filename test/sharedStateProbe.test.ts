import assert from "node:assert/strict";
import { describe, it, type TestContext } from "node:test";
import { sharedStateAvailable, type StateScene } from "../src/sdk/index.ts";

async function probe(context: TestContext, code: string, refusals: number) {
  context.mock.timers.enable({ apis: ["setTimeout", "Date"], now: 0 });
  const warned = context.mock.method(console, "warn", () => {});
  let asked = 0;
  const scene: StateScene = {
    On() {},
    async SpaceStateGet() {
      asked += 1;
      if (asked <= refusals) throw { code };
    },
    SpaceStateSet: async () => {},
  };
  let answer: boolean | null = null;
  void sharedStateAvailable(scene, "game.host", "the score").then((available) => {
    answer = available;
  });
  for (let second = 0; second < 30 && answer === null; second++) {
    await new Promise<void>((resolve) => setImmediate(resolve));
    if (answer === null) context.mock.timers.tick(1000);
  }
  return { answer, asked, warnings: warned.mock.callCount() };
}

describe("asking whether the room shares state", () => {
  it("asks again while the page is still joining, so a slow join never starts a second game beside the room's", async (context) => {
    assert.deepEqual(await probe(context, "not_connected", 4), { answer: true, asked: 5, warnings: 0 });
  });

  it("answers no at once where nothing holds shared state, as in Play mode alone", async (context) => {
    assert.deepEqual(await probe(context, "app_unavailable", 100), { answer: false, asked: 1, warnings: 1 });
  });

  it("gives up with one warning when the room never answers", async (context) => {
    const { answer, warnings } = await probe(context, "timeout", 100);
    assert.deepEqual([answer, warnings], [false, 1]);
  });
});
