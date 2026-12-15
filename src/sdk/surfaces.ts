import { TEXT } from "../text.ts";
import { errorCode } from "./errors.ts";
import { watchLocalPresence } from "./presence.ts";

export interface Surface {
  // null makes it ordinary ground again; a change reaches a player already standing on it
  change(changes: BS.MovementChanges | null): void;
  // ordinary ground for good: the zone is no longer watched and the page's own holder leaves the scene
  stop(): void;
}

// How the local player moves while standing in `zone` (ice, mud), through the SDK's Player Physics; leaving switches it off, which puts the world's own values back.
export async function surfaceArea(zone: BS.GameObject, changes: BS.MovementChanges | null): Promise<Surface> {
  const name = zone.name ?? "";
  const holder = new BS.GameObject(`${name} surface`);
  let current = changes;
  let inside = false;
  const failed = (error: unknown): void => console.warn(TEXT.surfaces.failed(name, errorCode(error)));
  // off before the component lands, or every player would slide wherever they stand until the first apply
  await holder.SetActive(false).catch(failed);
  const physics = await holder.AddComponent(new BS.PlayerPhysics({ changes: current ?? {} })).catch((error: unknown) => {
    failed(error);
    return null;
  });
  const apply = (): void => {
    holder.SetActive(inside && current !== null && physics !== null).catch(failed);
  };
  apply();
  const presence = watchLocalPresence(zone, (nowInside) => {
    inside = nowInside;
    apply();
  });
  return {
    change(next) {
      current = next;
      if (physics && next) physics.changes = next;
      apply();
    },
    stop() {
      presence.stop();
      inside = false;
      holder
        .SetActive(false)
        .then(() => holder.Destroy())
        .catch(failed);
    },
  };
}
