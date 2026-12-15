import assert from "node:assert/strict";
import { it } from "node:test";
import { travelVeil, VEIL_SHUT_AT } from "../src/features/travelVeil.ts";

// the SDK's constructors exist only in the app, so the test supplies stand-ins
Object.assign(globalThis, {
  BS: { AttachedObject: class {}, AvatarBoneName: { HEAD: 0 }, Vector3: class {}, Unity: { Renderer: class {} } },
});

const LOOK = { tint: { r: 0.2, g: 0.9, b: 0.6 }, glow: { r: 1, g: 1, b: 1 } };

function fakeShell() {
  const events: string[] = [];
  const shades: number[] = [];
  const renderer = {
    SetMaterialColor: async (name: string, colour: { a: number }) => {
      if (name === "_Tint") shades.push(colour.a);
    },
  };
  const shell = {
    AddComponent: async () => ({
      Attach: async (uid: string) => {
        events.push(`attach ${uid}`);
      },
    }),
    GetComponentsInChildrenAsync: async () => [renderer],
    SetActive: async (on: boolean) => {
      events.push(on ? "show" : "hide");
    },
  };
  const sounds = {
    PlayOneShot: (index: number) => {
      events.push(`sound ${index}`);
    },
  };
  return {
    shell: shell as unknown as BS.GameObject,
    sounds: sounds as unknown as BS.AudioSource,
    events,
    shades,
  };
}

const instant = async (): Promise<void> => {};

it("closes over the player's own view, moves them only once it is shut, then opens with the arrival sound", async () => {
  const { shell, sounds, events, shades } = fakeShell();
  const veil = await travelVeil(shell, { sounds, wait: instant });
  let shadeWhenMoved = -1;
  await veil.carry(LOOK, async () => {
    shadeWhenMoved = shades.at(-1)!;
    events.push("move");
  });
  assert.deepEqual(events, ["attach me", "hide", "show", "sound 0", "move", "sound 1", "hide"]);
  assert.equal(shadeWhenMoved, VEIL_SHUT_AT);
  assert.equal(shades.at(-1), 1);
  assert.ok(
    shades.every((shade, at) => at === 0 || shade >= shades[at - 1]!),
    "the timeline only runs forward",
  );
  assert.ok(shades.indexOf(VEIL_SHUT_AT) > 1, "it closes over time rather than snapping shut");
});

it("opens again even when the move fails, so nobody is left blind", async () => {
  const { shell, events, shades } = fakeShell();
  const veil = await travelVeil(shell, { wait: instant });
  await assert.rejects(
    veil.carry(LOOK, async () => {
      throw new Error("teleport refused");
    }),
  );
  assert.equal(events.at(-1), "hide");
  assert.equal(shades.at(-1), 1);
});

it("moves a player carried again mid-veil without stacking a second veil", async () => {
  const { shell, events } = fakeShell();
  let release = (): void => {};
  const veil = await travelVeil(shell, {
    wait: () => new Promise<void>((done) => (release = done)),
  });
  const first = veil.carry(LOOK, async () => {});
  let movedAgain = false;
  await veil.carry(LOOK, async () => {
    movedAgain = true;
  });
  assert.equal(movedAgain, true);
  assert.equal(events.filter((event) => event === "show").length, 1);
  for (let step = 0; step < 200 && events.at(-1) !== "hide"; step++) {
    release();
    await new Promise((done) => setImmediate(done));
  }
  await first;
});

it("hides the veil and takes the next carry even when painting it open fails", async () => {
  const { shell, events } = fakeShell();
  let failing = false;
  const renderer = {
    SetMaterialColor: async () => {
      if (failing) throw new Error("renderer gone");
    },
  };
  Object.assign(shell, { GetComponentsInChildrenAsync: async () => [renderer] });
  const veil = await travelVeil(shell, { wait: instant });
  await assert.rejects(
    veil.carry(LOOK, async () => {
      failing = true;
    }),
  );
  assert.equal(events.at(-1), "hide");
  failing = false;
  await veil.carry(LOOK, async () => {});
  assert.equal(events.filter((event) => event === "show").length, 2);
});

it("never runs a carry's move once a later carry has taken over while the veil was closing", async () => {
  const { shell } = fakeShell();
  let release = (): void => {};
  const veil = await travelVeil(shell, {
    wait: () => new Promise<void>((done) => (release = done)),
  });
  const moves: string[] = [];
  const first = veil.carry(LOOK, async () => {
    moves.push("older");
  });
  await veil.carry(LOOK, async () => {
    moves.push("newer");
  });
  let settled = false;
  void first.then(() => (settled = true));
  for (let step = 0; step < 400 && !settled; step++) {
    release();
    await new Promise((done) => setImmediate(done));
  }
  await first;
  assert.deepEqual(moves, ["newer"]);
});
