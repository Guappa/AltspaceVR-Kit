import assert from "node:assert/strict";
import { it } from "node:test";
import { wireScreenAim } from "../src/features/pageScreens.ts";
import { aimFilter } from "../src/math/aimFilter.ts";

// the SDK's constructors exist only in the app, so the test supplies stand-ins
Object.assign(globalThis, {
  BS: {
    Vector3: class {
      constructor(x: number, y: number, z: number) {
        Object.assign(this, { x, y, z });
      }
    },
    Unity: { Transform: class {} },
  },
});

it("holds a resting aim far stiller than the shaking hand that points it", () => {
  const filter = aimFilter();
  const shakes = [...Array(90).keys()].map((frame) => ({ x: 500 + (frame % 2 ? 6 : -6), y: 300 + (frame % 3) * 4 }));
  const steadied = shakes.map((point, frame) => filter.next(point, frame * 16));
  const spread = (points: readonly { x: number }[]): number =>
    Math.max(...points.map((point) => point.x)) - Math.min(...points.map((point) => point.x));
  assert.equal(spread(shakes.slice(30)), 12);
  assert.ok(spread(steadied.slice(30)) < 2);
});

it("keeps up with a fast sweep, lagging only a little", () => {
  const filter = aimFilter();
  let last = { x: 0, y: 0 };
  for (let frame = 0; frame <= 30; frame++) last = filter.next({ x: frame * 40, y: 200 }, frame * 16);
  assert.ok(1200 - last.x < 60);
});

it("starts afresh after a reset and ignores a sample that doesn't move the clock on", () => {
  const filter = aimFilter();
  filter.next({ x: 0, y: 0 }, 0);
  assert.deepEqual(filter.next({ x: 900, y: 900 }, 0), { x: 0, y: 0 });
  filter.reset();
  assert.deepEqual(filter.next({ x: 900, y: 900 }, 10), { x: 900, y: 900 });
});

// a unit quad facing the viewer, 2 m wide and 1 m tall, centred on the origin
function fakeFace() {
  const handlers = new Map<string, (event: CustomEvent<{ point?: { x: number; y: number; z: number } }>) => void>();
  const transform = {
    TransformPoint: async (point: { x: number; y: number; z: number }) => ({ x: point.x * 2, y: point.y, z: 0 }),
  };
  const face = {
    name: "Aim board",
    GetComponentAsync: async () => transform,
    On: (event: string, handler: (event: CustomEvent<{ point?: { x: number; y: number; z: number } }>) => void) =>
      handlers.set(event, handler),
  };
  const send = async (event: string, point?: { x: number; y: number; z: number }): Promise<void> => {
    handlers.get(event)!(new CustomEvent(event, { detail: { point } }));
    await new Promise((resolve) => setImmediate(resolve));
  };
  return { face: face as unknown as BS.GameObject, send };
}

it("reports where the laser is on the screen in sheet pixels, and null once it leaves", async () => {
  const { face, send } = fakeFace();
  const aimed: ({ x: number; y: number } | null)[] = [];
  let now = 0;
  wireScreenAim(
    face,
    { x: 100, y: 50, width: 400, height: 200 },
    (point) => aimed.push(point),
    undefined,
    () => now,
  );
  await send("pointer-enter", { x: 0, y: 0, z: 0 });
  now = 16;
  await send("pointer-move", { x: -1, y: 0.5, z: 0 });
  await send("pointer-exit");
  assert.deepEqual(aimed[0], { x: 300, y: 150 });
  assert.ok(aimed[1]!.x < 300 && aimed[1]!.x > 100, "a jump is eased toward, not snapped to");
  assert.equal(aimed[2], null);
});
