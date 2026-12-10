import { length, subtract, type Vec3 } from "../math/geometry.ts";
import { TEXT } from "../text.ts";
import { toVector3 } from "./bsValues.ts";
import { errorCode } from "./errors.ts";

export interface EffectPool {
  burstAt(point: Vec3): void;
  // switches every effect still on off and drops its timer, for a game that ends
  dispose(): void;
}

export interface PooledSound {
  object: BS.GameObject;
  audio: BS.AudioSource;
}

export interface SoundPool {
  playAt(clip: number, point: Vec3): void;
}

export interface SoundPoolOptions {
  // how long a source stays taken by one sound, so a long clip isn't cut short while a free source is left
  clipMs: number;
  // the same clip asked for this close to one already in the batch plays once
  mergeMetres?: number;
}

// A pool's members by when each is free again: a free one first, else the one that has played longest.
function poolSlots(count: number, clock: () => number): { take(lastsMs: number): number } {
  const freeAt = new Array<number>(count).fill(0);
  return {
    take(lastsMs) {
      let index = 0;
      for (let candidate = 1; candidate < count; candidate++) if (freeAt[candidate]! < freeAt[index]!) index = candidate;
      freeAt[index] = clock() + lastsMs;
      return index;
    },
  };
}

// Bursts from a fixed pool of scene-built effects: one is moved to the spot, switched on (which restarts its clips and particles) and off after `lastsMs`.
export function effectPool(effects: readonly BS.GameObject[], lastsMs: number, clock: () => number = Date.now): EffectPool {
  const slots = poolSlots(effects.length, clock);
  const endings = new Array<ReturnType<typeof setTimeout> | undefined>(effects.length);
  // on until its own off timer runs, as the clock can pass `lastsMs` a moment before that timer does
  const on = new Array<boolean>(effects.length).fill(false);
  const failed = (effect: BS.GameObject) => (error: unknown) =>
    console.warn(TEXT.pools.effectFailed(effect.name ?? "", errorCode(error)));
  const switchOff = (index: number): void => {
    on[index] = false;
    effects[index]!.SetActive(false).catch(failed(effects[index]!));
  };
  const restart = async (effect: BS.GameObject, point: Vec3, wasOn: boolean): Promise<void> => {
    if (wasOn) await effect.SetActive(false);
    await effect.SetPosition(toVector3(point));
    await effect.SetActive(true);
  };
  return {
    burstAt(point) {
      if (effects.length === 0) return;
      const index = slots.take(lastsMs);
      const effect = effects[index]!;
      clearTimeout(endings[index]);
      restart(effect, point, on[index]!).catch(failed(effect));
      on[index] = true;
      endings[index] = setTimeout(() => switchOff(index), lastsMs);
    },
    dispose() {
      for (let index = 0; index < effects.length; index++) {
        clearTimeout(endings[index]);
        if (on[index]) switchOff(index);
      }
    },
  };
}

// Sounds asked for in one turn of the page are merged and held to the pool's size; each source is moved, then plays.
export function soundPool(sources: readonly PooledSound[], options: SoundPoolOptions, clock: () => number = Date.now): SoundPool {
  const slots = poolSlots(sources.length, clock);
  const mergeMetres = options.mergeMetres ?? 0.5;
  let batch: { clip: number; point: Vec3 }[] = [];
  const play = async ({ object, audio }: PooledSound, clip: number, point: Vec3): Promise<void> => {
    await object.SetPosition(toVector3(point));
    audio.PlayOneShot(clip);
  };
  const flush = (): void => {
    const sounds = batch.slice(0, sources.length);
    batch = [];
    for (const { clip, point } of sounds) {
      const source = sources[slots.take(options.clipMs)]!;
      play(source, clip, point).catch((error: unknown) =>
        console.warn(TEXT.pools.soundFailed(source.object.name ?? "", errorCode(error))),
      );
    }
  };
  return {
    playAt(clip, point) {
      if (sources.length === 0) return;
      if (batch.some((sound) => sound.clip === clip && length(subtract(sound.point, point)) <= mergeMetres)) return;
      if (batch.length === 0) queueMicrotask(flush);
      batch.push({ clip, point });
    },
  };
}
