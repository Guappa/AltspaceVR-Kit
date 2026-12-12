// the veil's 0-to-1 timeline in _Tint's alpha: shut at VEIL_SHUT_AT for the jump, rush and flash to VEIL_OPEN_FROM, then open
export const VEIL_SHUT_AT = 0.4;
export const VEIL_OPEN_FROM = 0.62;
// about three seconds: long enough to read as a passage, short enough to stay out of the way
export const VEIL_TIMING = { closeMs: 1280, holdMs: 700, openMs: 1220, stepMs: 33 } as const;

type Rgb = { r: number; g: number; b: number };

export interface VeilLook {
  tint: Rgb;
  glow: Rgb;
}

export interface TravelVeil {
  // shuts the veil round this page's player, runs `move` once it is shut, and opens it on wherever they stand
  carry(look: VeilLook, move: () => Promise<void>): Promise<void>;
}

export interface VeilOptions {
  // clip 0 plays as the veil shuts, clip 1 as it opens
  sounds?: BS.AudioSource | null;
  timing?: { closeMs: number; holdMs: number; openMs: number; stepMs: number };
  wait?: (ms: number) => Promise<void>;
}

const sleep = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));

// a shell pinned round this page's own player's head: a jump plays as a portal on PC and in VR, and nothing moves past the eyes
export async function travelVeil(shell: BS.GameObject, options: VeilOptions = {}): Promise<TravelVeil> {
  const timing = options.timing ?? VEIL_TIMING;
  const wait = options.wait ?? sleep;
  const pin = await shell.AddComponent(
    new BS.AttachedObject({ avatarAttachmentPoint: BS.AvatarBoneName.HEAD, attachmentPosition: new BS.Vector3(0, 0, 0) }),
  );
  await pin.Attach("me");
  const renderers = await shell.GetComponentsInChildrenAsync(BS.Unity.Renderer, true);
  await shell.SetActive(false);
  let busy = false;
  // a carry made while the veil shuts moves at once, so the shutting carry's own move is stale by the time it runs
  let generation = 0;
  const paint = (look: VeilLook, progress: number): Promise<unknown> =>
    Promise.all(
      renderers.flatMap((renderer) => [
        renderer.SetMaterialColor("_Tint", { ...look.tint, a: progress }),
        renderer.SetMaterialColor("_Glow", { ...look.glow, a: 1 }),
      ]),
    );
  const run = async (look: VeilLook, from: number, to: number, ms: number): Promise<void> => {
    const steps = Math.max(1, Math.ceil(ms / timing.stepMs));
    for (let step = 1; step <= steps; step++) {
      await wait(timing.stepMs);
      await paint(look, from + ((to - from) * step) / steps);
    }
  };
  return {
    async carry(look, move) {
      generation += 1;
      const mine = generation;
      if (busy) return move();
      busy = true;
      let reached = 0;
      try {
        await paint(look, 0);
        await shell.SetActive(true);
        options.sounds?.PlayOneShot(0);
        await run(look, 0, VEIL_SHUT_AT, timing.closeMs);
        reached = VEIL_SHUT_AT;
        if (mine === generation) await move();
        await run(look, VEIL_SHUT_AT, VEIL_OPEN_FROM, timing.holdMs);
        reached = VEIL_OPEN_FROM;
      } finally {
        options.sounds?.PlayOneShot(1);
        await run(look, reached, 1, timing.openMs)
          .finally(() => shell.SetActive(false))
          .finally(() => {
            busy = false;
          });
      }
    },
  };
}
