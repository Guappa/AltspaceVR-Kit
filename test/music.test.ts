import assert from "node:assert/strict";
import { it } from "node:test";
import { musicPlayer, type MusicOptions } from "../src/features/music/music.ts";
import type { AudioDeck, AudioDeckState } from "../src/sdk/audioStream.ts";

class Deck implements AudioDeck {
  calls: (string | number)[][] = [];
  status: AudioDeckState = "stopped";
  rejectStart = false;
  async start(url: string): Promise<void> {
    this.calls.push(["start", url]);
    if (this.rejectStart) throw new Error("offline");
    this.status = "loading";
  }
  async stop(): Promise<void> {
    this.calls.push(["stop"]);
    this.status = "stopped";
  }
  async state(): Promise<AudioDeckState> {
    return this.status;
  }
  async failure(): Promise<string> {
    return "unsupported format";
  }
  async fade(gain: number, seconds: number): Promise<void> {
    this.calls.push(["fade", gain, seconds]);
  }
  async volume(value: number): Promise<void> {
    this.calls.push(["volume", value]);
  }
  async dispose(): Promise<void> {
    await this.stop();
  }
}

const configuration = (): MusicOptions => ({
  tracks: [
    { id: "first", url: "https://example.com/first.mp3", seconds: 10 },
    { id: "second", url: "https://example.com/second.mp3", seconds: 10 },
  ],
  order: "in-order",
  fadeSeconds: 2,
  loadTimeoutMs: 1000,
  volume: 0.4,
});

it("single-deck transport fades out before replacing a stream, wraps and restarts on resume", async () => {
  const deck = new Deck();
  const player = musicPlayer([deck], configuration());
  await player.update(0);
  assert.equal(deck.calls.filter(([name]) => name === "start").length, 0);
  player.play();
  await player.update(0);
  deck.status = "playing";
  await player.update(100);
  assert.equal(player.view().playing, true);
  player.next();
  await player.update(200);
  const starts = deck.calls.filter(([name]) => name === "start");
  assert.equal(starts.length, 2);
  assert.deepEqual(deck.calls.slice(-4), [["fade", 0, 2], ["stop"], ["fade", 0, 0], ["start", "https://example.com/second.mp3"]]);
  deck.status = "playing";
  await player.update(300);
  deck.status = "stopped";
  await player.update(400);
  assert.equal(player.view().track?.id, "first");
  deck.status = "playing";
  await player.update(500);
  player.pause();
  await player.update(600);
  assert.equal(player.view().playing, false);
  player.play();
  await player.update(700);
  assert.deepEqual(deck.calls.at(-1), ["start", "https://example.com/first.mp3"]);
  await player.dispose();
});

it("two decks keep the outgoing track until the incoming stream starts, then crossfade natively", async () => {
  const first = new Deck();
  const second = new Deck();
  const player = musicPlayer([first, second], configuration());
  player.play();
  await player.update(0);
  first.status = "playing";
  await player.update(100);
  const outgoingBefore = [...first.calls];
  await player.update(8100);
  assert.equal(first.status, "playing");
  assert.equal(second.status, "loading");
  assert.deepEqual(first.calls, outgoingBefore);
  second.status = "playing";
  await player.update(8200);
  assert.deepEqual(first.calls.slice(-2), [["fade", 0, 2], ["stop"]]);
  assert.deepEqual(second.calls.at(-1), ["fade", 1, 2]);
  player.volume(0.7);
  await player.update(8300);
  assert.deepEqual(first.calls.at(-1), ["volume", 0.7]);
  assert.deepEqual(second.calls.at(-1), ["volume", 0.7]);
  await player.dispose();
});

it("stops after the playlist fails, reports a remedy, and lets Play retry", async () => {
  const deck = new Deck();
  const warnings: string[] = [];
  const player = musicPlayer([deck], { ...configuration(), warn: (message) => warnings.push(message) });
  player.play();
  await player.update(0);
  deck.status = "failed";
  await player.update(100);
  await player.update(1200);
  assert.equal(player.view().wanted, false);
  assert.ok(warnings.some((message) => message.includes("unsupported format")));
  assert.ok(warnings.some((message) => message.includes("load timeout")));
  assert.match(warnings.at(-1)!, /press Play/);
  player.play();
  await player.update(1300);
  assert.equal(player.view().wanted, true);
  await player.dispose();
});

it("two decks keep playing past a broken track, tried once each time the playlist reaches it", async () => {
  const first = new Deck();
  const second = new Deck();
  const warnings: string[] = [];
  const player = musicPlayer([first, second], { ...configuration(), warn: (message) => warnings.push(message) });
  const starts = (deck: Deck): number => deck.calls.filter(([name]) => name === "start").length;
  player.play();
  await player.update(0);
  first.status = "playing";
  await player.update(100);
  for (let now = 8200; now < 10_000; now += 300) {
    await player.update(now);
    if (second.status === "loading") second.status = "failed";
  }
  assert.deepEqual([player.view().playing, player.view().track?.id, starts(second), warnings.length], [true, "first", 1, 1]);
  first.status = "stopped";
  await player.update(10_100);
  const retried = [first, second].find((deck) => deck.status === "loading")!;
  retried.status = "failed";
  await player.update(10_200);
  const replaying = [first, second].find((deck) => deck.status === "loading")!;
  replaying.status = "playing";
  await player.update(10_300);
  assert.deepEqual([player.view().playing, player.view().track?.id, warnings.length], [true, "first", 2]);
  await player.dispose();
});

it("coalesces overlapping updates, handles rejected bridge calls and makes disposal terminal", async () => {
  const deck = new Deck();
  deck.rejectStart = true;
  const warnings: string[] = [];
  const player = musicPlayer([deck], { ...configuration(), warn: (message) => warnings.push(message) });
  player.play();
  const first = player.update(0);
  assert.equal(player.update(1), first);
  await first;
  assert.equal(player.view().wanted, false);
  assert.match(warnings[0]!, /connection/);
  await player.dispose();
  const before = deck.calls.length;
  player.play();
  await player.update(100);
  assert.equal(deck.calls.length, before);
});

it("shuffles each track once, supports history and validates playlist boundaries", () => {
  const player = musicPlayer([new Deck()], { ...configuration(), order: "shuffled", below: () => 0 });
  const first = player.view().track?.id;
  player.next();
  assert.notEqual(player.view().track?.id, first);
  player.previous();
  assert.equal(player.view().track?.id, first);
  assert.equal(player.choose("missing"), false);
  assert.equal(player.choose("second"), true);
  assert.throws(() => musicPlayer([new Deck()], { ...configuration(), tracks: [] }), /playlist/);
});
