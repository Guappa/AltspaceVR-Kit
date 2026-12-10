import assert from "node:assert/strict";
import { it } from "node:test";
import { radialMenu } from "../src/ui/radial.ts";

it("warns instead of leaving a rejection unhandled when the app turns a radial button down", async (context) => {
  class GameObject {
    AddComponent(): Promise<void> {
      return Promise.reject(new Error("no world options"));
    }
    On(): void {}
    SetActive(): Promise<void> {
      return Promise.resolve();
    }
  }
  Object.defineProperty(globalThis, "BS", { configurable: true, value: { GameObject, WorldOption: class {} } });
  context.after(() => Reflect.deleteProperty(globalThis, "BS"));
  const warn = context.mock.method(console, "warn", () => {});
  radialMenu(Promise.resolve(true))
    .add({ label: "Lights", press: () => {} })
    .show(false);
  await new Promise((settle) => setImmediate(settle));
  assert.equal(warn.mock.callCount(), 1);
  assert.match(String(warn.mock.calls[0]!.arguments[0]), /Lights.*no world options/);
});
