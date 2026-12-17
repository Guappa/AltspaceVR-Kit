import { TEXT } from "../text.ts";
import { hasCapability, readCapabilities } from "./capabilities.ts";

export type AudioDeckState = "playing" | "stopped" | "loading" | "failed";

export interface AudioDeck {
  start(url: string): Promise<void>;
  stop(): Promise<void>;
  state(): Promise<AudioDeckState>;
  failure(): Promise<string>;
  fade(gain: number, seconds: number): Promise<void>;
  volume(value: number): Promise<void>;
  dispose(): Promise<void>;
}

export interface AudioStreamOptions {
  graph: string;
  acknowledgementMs?: number;
}

export async function audioStreamDeck(
  scene: Pick<BS.Scene, "SendToVisualScripting">,
  holder: BS.GameObject,
  { graph, acknowledgementMs = 5000 }: AudioStreamOptions,
): Promise<AudioDeck> {
  const capabilities = readCapabilities();
  if (!hasCapability(capabilities, "audioStreams") || !hasCapability(capabilities, "componentLookup"))
    throw new Error(TEXT.music.unavailable);
  const stream = await holder.GetComponentAsync(BS.Unity.AudioStream);
  if (!stream) throw new Error(TEXT.music.missing(holder.name ?? graph));
  await stream.SetPlayOnEnable(false);
  await stream.SetLoop(false);
  let sequence = 0;
  let disposed = false;
  const pending = new Map<number, { resolve(): void; reject(error: Error): void; timer: ReturnType<typeof setTimeout> }>();
  const hear = (event: CustomEvent<string>): void => {
    const prefix = `${graph}:faded:`;
    if (typeof event.detail !== "string" || !event.detail.startsWith(prefix)) return;
    const serial = Number(event.detail.slice(prefix.length));
    const waiting = pending.get(serial);
    if (!waiting) return;
    pending.delete(serial);
    clearTimeout(waiting.timer);
    waiting.resolve();
  };
  holder.On("browser-message", hear);
  const fade = (gain: number, seconds: number): Promise<void> => {
    if (disposed) return Promise.reject(new Error(TEXT.music.disposed));
    const serial = ++sequence;
    return new Promise((resolve, reject) => {
      const fail = (error: Error): void => {
        const waiting = pending.get(serial);
        if (!waiting) return;
        clearTimeout(waiting.timer);
        pending.delete(serial);
        reject(error);
      };
      const timer = setTimeout(() => fail(new Error(TEXT.music.noEnvelope(graph))), seconds * 1000 + acknowledgementMs);
      pending.set(serial, { resolve, reject, timer });
      void scene
        .SendToVisualScripting(`${graph}:fade`, `${serial}|${gain}|${seconds}`)
        .catch(() => fail(new Error(TEXT.music.noEnvelope(graph))));
    });
  };
  return {
    async start(url) {
      if (disposed) throw new Error(TEXT.music.disposed);
      await stream.Stop();
      await stream.SetUrl(url);
      if (!disposed) await stream.Play();
    },
    stop: () => stream.Stop(),
    async state() {
      const state = await stream.GetState();
      const states = BS.Unity.BSAudioStreamState;
      return state === states.Playing
        ? "playing"
        : state === states.Stopped
          ? "stopped"
          : state === states.Failed
            ? "failed"
            : "loading";
    },
    failure: () => stream.GetFailureReason(),
    fade,
    volume: (value) => (disposed ? Promise.resolve() : scene.SendToVisualScripting(`${graph}:volume`, value)),
    async dispose() {
      if (disposed) return;
      disposed = true;
      holder.Off("browser-message", hear);
      for (const waiting of pending.values()) {
        clearTimeout(waiting.timer);
        waiting.reject(new Error(TEXT.music.disposed));
      }
      pending.clear();
      await stream.Stop();
    },
  };
}
