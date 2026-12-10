import { length, subtract, type Vec3 } from "../math/geometry.ts";
import { TEXT } from "../text.ts";
import { toVector3 } from "./bsValues.ts";
import { errorCode } from "./errors.ts";

export interface EffectPool {
  burstAt(point: Vec3): void;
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
function poolSlots(count: number, clock: () => number): { take(lastsMs: number): { index: number; wasBusy: boolean } } {
  const freeAt = new Array<number>(count).fill(0);
  return {
    take(lastsMs) {
      const now = clock();
      let index = 0;
      for (let candidate = 1; candidate < count; candidate++) if (freeAt[candidate]! < freeAt[index]!) index = candidate;
      const wasBusy = freeAt[index]! > now;
      freeAt[index] = now + lastsMs;
      return { index, wasBusy };
    },
  };
}

// Bursts from a fixed pool of scene-built effects: one is moved to the spot, switched on (which restarts its clips and particles) and off after `lastsMs`.
export function effectPool(effects: readonly BS.GameObject[], lastsMs: number, clock: () => number = Date.now): EffectPool {
  const slots = poolSlots(effects.length, clock);
  const endings = new Array<ReturnType<typeof setTimeout> | undefined>(effects.length);
  const failed = (effect: BS.GameObject) => (error: unknown) =>
    console.warn(TEXT.pools.effectFailed(effect.name ?? "", errorCode(error)));
  const restart = async (effect: BS.GameObject, point: Vec3, wasOn: boolean): Promise<void> => {
    if (wasOn) await effect.SetActive(false);
    effect.SetPosition(toVector3(point));
    await effect.SetActive(true);
  };
  return {
    burstAt(point) {
      if (effects.length === 0) return;
      const { index, wasBusy } = slots.take(lastsMs);
      const effect = effects[index]!;
      clearTimeout(endings[index]);
      restart(effect, point, wasBusy).catch(failed(effect));
      endings[index] = setTimeout(() => effect.SetActive(false).catch(failed(effect)), lastsMs);
    },
  };
}

// Sounds asked for in one turn of the page go out together: their sources' places in one SetComponents message, then a play each.
export function soundPool(
  scene: Pick<BS.Scene, "SetComponents">,
  sources: readonly PooledSound[],
  options: SoundPoolOptions,
  clock: () => number = Date.now,
): SoundPool {
  const slots = poolSlots(sources.length, clock);
  const mergeMetres = options.mergeMetres ?? 0.5;
  let batch: { clip: number; point: Vec3 }[] = [];
  const place = async (taken: { source: PooledSound; point: Vec3 }[]): Promise<void> => {
    const transforms = taken.map(({ source }) => source.object.GetComponent(BS.CT.Transform));
    if (typeof BS.ComponentQuery !== "function" || transforms.some((transform) => !transform?.position)) {
      for (const { source, point } of taken) source.object.SetPosition(toVector3(point));
      return;
    }
    const query = new BS.ComponentQuery();
    taken.forEach(({ point }, at) => {
      const position = transforms[at]!.position;
      [position.x, position.y, position.z] = [point.x, point.y, point.z];
      query.Add(transforms[at]!, [BS.PN.position]);
    });
    await scene.SetComponents(query, true);
  };
  const flush = (): void => {
    const sounds = batch.slice(0, sources.length);
    batch = [];
    const taken = sounds.map((sound) => ({ ...sound, source: sources[slots.take(options.clipMs).index]! }));
    place(taken)
      .then(() => {
        for (const { source, clip } of taken) source.audio.PlayOneShot(clip);
      })
      .catch((error: unknown) => console.warn(TEXT.pools.soundsFailed(taken.length, errorCode(error))));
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
