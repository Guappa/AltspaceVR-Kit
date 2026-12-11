import assert from "node:assert/strict";
import { afterEach, it, mock } from "node:test";
import { surfaceArea } from "../src/sdk/surfaces.ts";

type ZoneEvent = CustomEvent<{ user?: { isLocal: boolean }; tag?: string }>;

const settle = (): Promise<void> => new Promise((resolve) => setImmediate(resolve));

function useSdk(log: string[], refuse = false): { physics: { changes: unknown }[] } {
  const made: { changes: unknown }[] = [];
  Object.assign(globalThis, {
    BS: {
      GameObject: class {
        name: string;
        constructor(name: string) {
          this.name = name;
          log.push(`made ${name}`);
        }
        async SetActive(on: boolean): Promise<void> {
          log.push(on ? "moving changed" : "moving as usual");
        }
        async Destroy(): Promise<void> {
          log.push(`removed ${this.name}`);
        }
        async AddComponent(component: { changes: unknown }): Promise<unknown> {
          if (refuse) throw new Error("script_physics");
          log.push("physics added");
          made.push(component);
          return component;
        }
      },
      PlayerPhysics: class {
        changes: unknown;
        constructor(options: { changes: unknown }) {
          this.changes = options.changes;
        }
      },
    },
  });
  return { physics: made };
}

function fakeZone() {
  const handlers = new Map<string, (event: ZoneEvent) => void>();
  const zone = {
    name: "Pond",
    On: (event: string, handler: (event: ZoneEvent) => void) => handlers.set(event, handler),
    Off: (event: string) => handlers.delete(event),
    SetActive: async () => {},
  } as unknown as BS.GameObject;
  // only the local player's colliders carry the local tags; another player's arrive untagged
  const step = (event: string, isLocal = true): void =>
    handlers.get(event)?.({
      detail: { user: { isLocal }, tag: isLocal ? "BSLocalCharacterFeet" : "Untagged" },
    } as ZoneEvent);
  return { zone, step };
}

afterEach(() => mock.restoreAll());

it("changes how the local player moves only while they stand in the area, and puts it back as they leave", async () => {
  const log: string[] = [];
  const { physics } = useSdk(log);
  const { zone, step } = fakeZone();
  const ice = { physics_move_acceleration: 2.2, physics_move_speed: 3 };
  const surface = await surfaceArea(zone, ice);
  assert.deepEqual(log.slice(0, 3), ["made Pond surface", "moving as usual", "physics added"]);
  assert.deepEqual(physics[0]!.changes, ice);
  log.length = 0;
  step("trigger-enter", false);
  step("trigger-enter");
  step("trigger-exit");
  await settle();
  assert.deepEqual(log, ["moving changed", "moving as usual"]);
  log.length = 0;
  step("trigger-enter");
  surface.change(null);
  surface.change({ physics_move_speed: 1.5 });
  await settle();
  assert.deepEqual(log, ["moving changed", "moving as usual", "moving changed"]);
  assert.deepEqual(physics[0]!.changes, { physics_move_speed: 1.5 });
});

it("says why when the app turns the change down, and leaves the area ordinary ground", async () => {
  const log: string[] = [];
  const warned: string[] = [];
  mock.method(console, "warn", (line: string) => warned.push(line));
  useSdk(log, true);
  const { zone, step } = fakeZone();
  await surfaceArea(zone, { physics_move_speed: 1.5 });
  step("trigger-enter");
  await settle();
  assert.equal(log.includes("moving changed"), false);
  assert.equal(warned.length, 1);
  assert.match(warned[0]!, /Surface Pond: .*script_physics.*Scripts may change physics/);
});

it("stops for good: ordinary ground, the zone no longer watched and its holder gone", async () => {
  const log: string[] = [];
  useSdk(log);
  const { zone, step } = fakeZone();
  const surface = await surfaceArea(zone, { physics_move_speed: 1.5 });
  step("trigger-enter");
  await settle();
  log.length = 0;
  surface.stop();
  await settle();
  step("trigger-exit");
  step("trigger-enter");
  await settle();
  assert.deepEqual(log, ["moving as usual", "removed Pond surface"]);
});
