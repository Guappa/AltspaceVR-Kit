import { TEXT } from "../text.ts";

export interface AmbienceChannel {
  name: string;
  graph: string;
  gain: number;
}

export interface Ambience {
  set(name: string, gain: number, muted?: boolean): Promise<void>;
  restore(): Promise<void>;
  dispose(): Promise<void>;
}

export async function wireAmbience(
  scene: Pick<BS.Scene, "SendToVisualScripting">,
  channels: readonly AmbienceChannel[],
): Promise<Ambience> {
  const gains = new Map(channels.map((channel) => [channel.name, { ...channel }]));
  if (gains.size !== channels.length || channels.some((channel) => !channel.name || !channel.graph || !validGain(channel.gain)))
    throw new Error(TEXT.ambience.badChannels);
  let disposed = false;
  let work = Promise.resolve();
  const send = (graph: string, gain: number): Promise<void> => {
    const sent = work.then(() => scene.SendToVisualScripting(`${graph}:level`, gain));
    work = sent.catch(() => {});
    return sent;
  };
  const restore = async (): Promise<void> => {
    if (disposed) return;
    await Promise.all([...gains.values()].map(({ graph, gain }) => send(graph, gain)));
  };
  await restore();
  return {
    async set(name, gain, muted = false) {
      if (disposed) return;
      const channel = gains.get(name);
      if (!channel || !validGain(gain)) throw new Error(TEXT.ambience.badChannel(name));
      channel.gain = muted ? 0 : gain;
      await send(channel.graph, channel.gain);
    },
    restore,
    async dispose() {
      if (disposed) return;
      disposed = true;
      await Promise.all([...gains.values()].map(({ graph }) => send(graph, 0)));
    },
  };
}

function validGain(value: number): boolean {
  return Number.isFinite(value) && value >= 0 && value <= 1;
}
