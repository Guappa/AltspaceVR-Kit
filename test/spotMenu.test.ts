import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import { spotMenu } from "../src/ui/spotMenu.ts";

interface Call {
  on: string;
  method: string;
  args: unknown[];
}

// the part of the app's objects the primitive uses, recording each call by the object's name
function stubScene(refuseMoves = false): Call[] {
  const calls: Call[] = [];
  class Vector3 {
    x: number;
    y: number;
    z: number;
    constructor(x: number, y: number, z: number) {
      this.x = x;
      this.y = y;
      this.z = z;
    }
  }
  class Quaternion {
    x: number;
    y: number;
    z: number;
    w: number;
    constructor(x: number, y: number, z: number, w: number) {
      this.x = x;
      this.y = y;
      this.z = z;
      this.w = w;
    }
  }
  class Billboard {
    options: unknown;
    constructor(options: unknown) {
      this.options = options;
    }
  }
  class GameObject {
    name: string;
    constructor(name: string) {
      this.name = name;
    }
    record(method: string, ...args: unknown[]): void {
      calls.push({ on: this.name, method, args });
    }
    AddComponent(component: unknown): Promise<unknown> {
      this.record("AddComponent", component);
      return Promise.resolve(component);
    }
    SetParent(parent: GameObject, stays: boolean): Promise<void> {
      this.record("SetParent", parent.name, stays);
      return Promise.resolve();
    }
    SetPosition(position: Vector3): Promise<void> {
      this.record("SetPosition", position);
      return refuseMoves ? Promise.reject(new Error("object_missing")) : Promise.resolve();
    }
    SetRotation(rotation: Quaternion): void {
      this.record("SetRotation", rotation);
    }
    SetLocalPosition(position: Vector3): void {
      this.record("SetLocalPosition", position);
    }
    SetLocalRotation(rotation: Quaternion): void {
      this.record("SetLocalRotation", rotation);
    }
  }
  (globalThis as unknown as { BS: unknown }).BS = { Vector3, Quaternion, Billboard, GameObject };
  return calls;
}

const holderNamed = (name: string): BS.GameObject => new BS.GameObject(name);
const spot = {
  centre: { x: 10, y: 0, z: 20 },
  home: { position: { x: 13, y: 1.5, z: 24 }, rotation: { x: 0, y: 1, z: 0, w: 0 } },
};
const plain = (value: unknown): unknown => JSON.parse(JSON.stringify(value));

describe("a spot's menu", () => {
  afterEach(() => mock.restoreAll());

  it("orbits by default: a pivot turned about Y alone to each viewer, the panel hanging toward them at the spot's distance", () => {
    const calls = stubScene();
    spotMenu(holderNamed("Menu")).place(spot);
    const billboard = calls.find((call) => call.method === "AddComponent")!;
    assert.deepEqual(plain(billboard.args[0]), {
      options: { smoothing: 0.2, enableXAxis: false, enableYAxis: true, enableZAxis: false },
    });
    assert.deepEqual(
      calls.filter((call) => call.on === "Menu").map((call) => [call.method, plain(call.args)]),
      [
        ["SetParent", [billboard.on, false]],
        ["SetLocalRotation", [{ x: 0, y: 0, z: 0, w: 1 }]],
        ["SetLocalPosition", [{ x: 0, y: 0, z: -5 }]],
      ],
    );
    assert.deepEqual(
      calls.filter((call) => call.on === billboard.on && call.method === "SetPosition").map((call) => plain(call.args[0])),
      [{ x: 10, y: 1.5, z: 20 }],
    );
  });

  it("hangs beyond the centre, away from the viewer, for a spot that asks to", () => {
    const calls = stubScene();
    spotMenu(holderNamed("Menu")).place({ ...spot, beyond: true });
    assert.deepEqual(
      calls.filter((call) => call.on === "Menu" && call.method === "SetLocalPosition").map((call) => plain(call.args[0])),
      [{ x: 0, y: 0, z: 5 }],
    );
  });

  it("stands at the scene's pose for a world that opts it out", () => {
    const calls = stubScene();
    spotMenu(holderNamed("Menu"), { orbit: false }).place(spot);
    assert.deepEqual(
      calls.map((call) => [call.on, call.method, plain(call.args)]),
      [
        ["Menu", "SetPosition", [{ x: 13, y: 1.5, z: 24 }]],
        ["Menu", "SetRotation", [{ x: 0, y: 1, z: 0, w: 0 }]],
      ],
    );
  });

  it("says why in the log when the app won't move it, rather than leaving the refusal unhandled", async () => {
    const warned: string[] = [];
    mock.method(console, "warn", (line: string) => warned.push(line));
    stubScene(true);
    spotMenu(holderNamed("Menu"), { orbit: false }).place(spot);
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(warned.length, 1);
    assert.match(warned[0]!, /Object Menu: .*object_missing/);
  });
});
