import assert from "node:assert/strict";
import { it } from "node:test";
import type { Vec3 } from "../src/math/geometry.ts";
import { quadClicks } from "../src/sdk/quadClicks.ts";

it("reads a face's corners once per pointer visit or click, however often the face moves", async (context) => {
  const oldSdk = Object.getOwnPropertyDescriptor(globalThis, "BS");
  context.after(() => {
    if (oldSdk) Object.defineProperty(globalThis, "BS", oldSdk);
    else Reflect.deleteProperty(globalThis, "BS");
  });
  Object.defineProperty(globalThis, "BS", {
    configurable: true,
    value: {
      Unity: { Transform: class {} },
      PN: { position: "position", rotation: "rotation", localScale: "localScale" },
      Vector3: class {
        constructor(x: number, y: number, z: number) {
          Object.assign(this, { x, y, z });
        }
      },
    },
  });
  let reads = 0;
  let moved: (() => void) | null = null;
  const handlers = new Map<string, (event: CustomEvent<{ point: Vec3 }>) => Promise<void> | void>();
  const click = async (point: Vec3): Promise<void> => {
    await handlers.get("click")!({ detail: { point } } as CustomEvent<{ point: Vec3 }>);
  };
  const face = {
    GetComponentAsync: async () => ({
      TransformPoint: async (point: Vec3) => {
        reads += 1;
        return point;
      },
    }),
    WatchTransform: (_properties: unknown, handler: () => void) => {
      moved = handler;
    },
    On: (event: string, handler: (event: CustomEvent<{ point: Vec3 }>) => Promise<void> | void) => {
      handlers.set(event, handler);
    },
  } as unknown as BS.GameObject;
  const pressed: Vec3[] = [];
  quadClicks(face, (_corners, point) => pressed.push(point));
  for (let frame = 0; frame < 10; frame++) (moved as (() => void) | null)?.();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(reads, 0);
  await click({ x: 0, y: 0, z: 0 });
  assert.equal(reads, 3);
  assert.equal(pressed.length, 1);
  // a pointer that arrives reads the corners then, and every press during that visit uses them at once
  handlers.get("pointer-enter")!({} as CustomEvent<{ point: Vec3 }>);
  await click({ x: 0, y: 0, z: 0 });
  await click({ x: 0, y: 0, z: 0 });
  assert.equal(reads, 6);
  assert.equal(pressed.length, 3);
  handlers.get("pointer-exit")!({} as CustomEvent<{ point: Vec3 }>);
  await click({ x: 0, y: 0, z: 0 });
  assert.equal(reads, 9);
});
