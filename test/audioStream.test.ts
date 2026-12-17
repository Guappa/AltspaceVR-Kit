import assert from "node:assert/strict";
import { it } from "node:test";
import { audioStreamDeck } from "../src/sdk/audioStream.ts";

it("binds a native stream, maps its status and waits for the matching graph acknowledgement", async (context) => {
  const original = Object.getOwnPropertyDescriptor(globalThis, "BS");
  context.after(() => {
    if (original) Object.defineProperty(globalThis, "BS", original);
    else Reflect.deleteProperty(globalThis, "BS");
  });
  const calls: unknown[][] = [];
  class Stream {
    async SetUrl(url: string): Promise<void> {
      calls.push(["url", url]);
    }
    async SetLoop(loop: boolean): Promise<void> {
      calls.push(["loop", loop]);
    }
    async SetPlayOnEnable(enabled: boolean): Promise<void> {
      calls.push(["automatic", enabled]);
    }
    async Play(): Promise<void> {
      calls.push(["play"]);
    }
    async Stop(): Promise<void> {
      calls.push(["stop"]);
    }
    async GetState(): Promise<number> {
      return 1;
    }
    async GetFailureReason(): Promise<string> {
      return "decode failed";
    }
  }
  const events = new EventTarget();
  class Holder {
    name = "Music";
    async GetComponentAsync(): Promise<Stream> {
      return new Stream();
    }
    async GetComponentsInChildrenAsync(): Promise<Stream[]> {
      return [];
    }
    On = events.addEventListener.bind(events);
    Off = events.removeEventListener.bind(events);
  }
  Object.defineProperty(globalThis, "BS", {
    configurable: true,
    value: { GameObject: Holder, Unity: { AudioStream: Stream, BSAudioStreamState: { Playing: 1, Stopped: 2, Failed: 3 } } },
  });
  const sent: [string, unknown][] = [];
  const deck = await audioStreamDeck(
    {
      async SendToVisualScripting(id, data) {
        sent.push([id, data]);
      },
    },
    new Holder() as unknown as BS.GameObject,
    { graph: "music", acknowledgementMs: 2 },
  );
  await deck.start("https://example.com/audio.mp3");
  assert.deepEqual(calls, [["automatic", false], ["loop", false], ["stop"], ["url", "https://example.com/audio.mp3"], ["play"]]);
  assert.equal(await deck.state(), "playing");
  assert.equal(await deck.failure(), "decode failed");
  const fade = deck.fade(0.5, 0);
  events.dispatchEvent(new CustomEvent("browser-message", { detail: "music:faded:99" }));
  events.dispatchEvent(new CustomEvent("browser-message", { detail: "music:faded:1" }));
  await fade;
  assert.deepEqual(sent[0], ["music:fade", "1|0.5|0"]);
  await deck.volume(0.4);
  assert.deepEqual(sent.at(-1), ["music:volume", 0.4]);
  await assert.rejects(deck.fade(1, 0), /did not confirm/);
  const pending = deck.fade(0, 10);
  const rejected = assert.rejects(pending, /disposed/);
  await deck.dispose();
  await rejected;
  await assert.rejects(deck.start("https://example.com/audio.mp3"), /disposed/);
});
