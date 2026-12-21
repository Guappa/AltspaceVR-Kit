import { type RandomBelow, fairRandomInt } from "../../math/random.ts";
import { shuffleBag } from "../../math/shuffleBag.ts";
import type { AudioDeck } from "../../sdk/audioStream.ts";
import { errorCode } from "../../sdk/errors.ts";
import { TEXT } from "../../text.ts";

export interface MusicTrack {
  id: string;
  url: string;
  seconds?: number;
}

export interface MusicOptions {
  tracks: readonly MusicTrack[];
  order: "in-order" | "shuffled";
  fadeSeconds: number;
  loadTimeoutMs: number;
  volume: number;
  below?: RandomBelow;
  warn?(message: string): void;
}

export interface MusicPlayer {
  play(): void;
  pause(): void;
  next(): void;
  previous(): void;
  choose(id: string): boolean;
  volume(value: number): void;
  update(nowMs: number): Promise<void>;
  view(): { wanted: boolean; playing: boolean; track: MusicTrack | null; loading: boolean };
  dispose(): Promise<void>;
}

interface PlayingTrack {
  deck: AudioDeck;
  track: MusicTrack;
  requested: number;
  heard: boolean;
  playing: boolean;
  elapsed: number;
}

export function musicPlayer(decks: readonly [AudioDeck] | readonly [AudioDeck, AudioDeck], options: MusicOptions): MusicPlayer {
  if (
    !options.tracks.length ||
    new Set(options.tracks.map((track) => track.id)).size !== options.tracks.length ||
    !Number.isFinite(options.volume) ||
    !Number.isFinite(options.fadeSeconds) ||
    options.fadeSeconds < 0 ||
    !Number.isFinite(options.loadTimeoutMs) ||
    options.loadTimeoutMs <= 0 ||
    options.tracks.some(
      (track) =>
        !track.id ||
        !/^https?:\/\//.test(track.url) ||
        (track.seconds !== undefined && (!Number.isFinite(track.seconds) || track.seconds <= 0)),
    )
  )
    throw new Error(TEXT.music.badSetup);
  const tracks = options.tracks.map((track) => ({ ...track }));
  const bag = shuffleBag(tracks, options.below ?? fairRandomInt);
  let chosen = options.order === "shuffled" ? bag.next()! : tracks[0]!;
  let wanted = false;
  let disposed = false;
  let level = Math.max(0, Math.min(1, options.volume));
  let sentLevel: number | null = null;
  let current: PlayingTrack | null = null;
  let incoming: PlayingTrack | null = null;
  let lastAt: number | null = null;
  let work: Promise<void> | null = null;
  // tracks that failed since one last started, so a single broken track never counts as the whole playlist
  const failed = new Set<MusicTrack>();
  const history: MusicTrack[] = [];
  const warn = options.warn ?? console.warn;
  const advance = (): void => {
    history.push(chosen);
    if (history.length > tracks.length) history.shift();
    chosen = options.order === "shuffled" ? bag.next()! : tracks[(tracks.indexOf(chosen) + 1) % tracks.length]!;
  };
  const discard = async (item: PlayingTrack | null): Promise<void> => {
    if (item) await item.deck.stop();
  };
  const inspect = async (item: PlayingTrack, now: number, elapsed: number): Promise<boolean> => {
    const state = await item.deck.state();
    if (state === "failed" || (!item.heard && now - item.requested >= options.loadTimeoutMs)) {
      const reason = state === "failed" ? await item.deck.failure() : TEXT.music.loadingTimedOut;
      warn(TEXT.music.failed(item.track.id, reason));
      failed.add(item.track);
      if (failed.size === tracks.length) {
        wanted = false;
        warn(TEXT.music.exhausted);
      }
      return false;
    }
    if (item.playing && state === "playing") item.elapsed += elapsed;
    item.playing = state === "playing";
    if (item.playing) item.heard = true;
    return !(state === "stopped" && item.heard);
  };
  const step = async (now: number): Promise<void> => {
    const elapsed = lastAt === null ? 0 : Math.max(0, now - lastAt);
    lastAt = now;
    if (sentLevel !== level) {
      const sending = level;
      await Promise.all(decks.map((deck) => deck.volume(sending)));
      sentLevel = sending;
    }
    if (!wanted || disposed) {
      await discard(incoming);
      incoming = null;
      if (current) {
        await current.deck.fade(0, options.fadeSeconds);
        await discard(current);
        current = null;
      }
      return;
    }
    if (incoming && incoming.track !== chosen) {
      await discard(incoming);
      incoming = null;
    }
    if (current && !(await inspect(current, now, elapsed))) {
      const ended = current.track;
      await discard(current);
      current = null;
      if (!incoming && chosen === ended) advance();
    }
    if (incoming && !(await inspect(incoming, now, elapsed))) {
      await discard(incoming);
      incoming = null;
      advance();
    }
    if (!wanted || disposed) return;
    if (
      current &&
      !incoming &&
      // after a failure the playing track runs to its end, or the broken one would be asked for again on every update
      !failed.size &&
      current.track === chosen &&
      decks.length === 2 &&
      current.track.seconds !== undefined &&
      current.elapsed >= Math.max(0, current.track.seconds - options.fadeSeconds) * 1000
    )
      advance();
    if (!incoming && (!current || current.track !== chosen)) {
      if (decks.length === 1 && current) {
        await current.deck.fade(0, options.fadeSeconds);
        await discard(current);
        current = null;
      }
      if (!wanted || disposed) return;
      const deck = decks.find((candidate) => candidate !== current?.deck)!;
      await deck.fade(0, 0);
      incoming = { deck, track: chosen, requested: now, heard: false, playing: false, elapsed: 0 };
      await deck.start(chosen.url);
      return;
    }
    if (incoming?.playing) {
      const promoted = incoming;
      await Promise.all([
        promoted.deck.fade(1, options.fadeSeconds),
        ...(current ? [current.deck.fade(0, options.fadeSeconds)] : []),
      ]);
      await discard(current);
      current = promoted;
      incoming = null;
      failed.clear();
    }
  };
  const update = (now: number): Promise<void> => {
    if (disposed) return Promise.resolve();
    if (work) return work;
    work = step(now)
      .catch(async (error: unknown) => {
        wanted = false;
        if (!disposed) warn(TEXT.music.failed(chosen.id, errorCode(error)));
        await Promise.allSettled(decks.map((deck) => deck.stop()));
        current = incoming = null;
      })
      .finally(() => {
        work = null;
      });
    return work;
  };
  return {
    play() {
      if (!disposed) {
        wanted = true;
        failed.clear();
      }
    },
    pause() {
      wanted = false;
    },
    next: advance,
    previous() {
      chosen = history.pop() ?? tracks[(tracks.indexOf(chosen) + tracks.length - 1) % tracks.length]!;
    },
    choose(id) {
      const track = tracks.find((candidate) => candidate.id === id);
      if (!track || disposed) return false;
      chosen = track;
      failed.clear();
      return true;
    },
    volume(value) {
      if (Number.isFinite(value)) level = Math.max(0, Math.min(1, value));
    },
    update,
    view: () => ({
      wanted,
      playing: wanted && Boolean(current?.playing || incoming?.playing),
      track: { ...chosen },
      loading: Boolean(incoming && !incoming.playing),
    }),
    async dispose() {
      if (disposed) return;
      disposed = true;
      wanted = false;
      await Promise.allSettled(decks.map((deck) => deck.dispose()));
      await work;
      await Promise.allSettled(decks.map((deck) => deck.stop()));
      current = incoming = null;
    },
  };
}
