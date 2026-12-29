import assert from "node:assert/strict";
import { it } from "node:test";
import { hexColour } from "../src/sdk/bsValues.ts";
import { childrenOf, findObject, findObjects, lookUp, objectPath, objectsUnder } from "../src/sdk/objects.ts";

function sceneWith(names: string[]): { scene: BS.Scene; asked: string[]; add(name: string): void } {
  const asked: string[] = [];
  const objects: Record<string, BS.GameObject> = {};
  const add = (name: string): void => {
    objects[`id${Object.keys(objects).length}`] = { name } as BS.GameObject;
  };
  for (const name of names) add(name);
  const scene = {
    objects,
    Find: async (name: string) => {
      asked.push(name);
      return { name, fromUnity: true } as unknown as BS.GameObject;
    },
  } as unknown as BS.Scene;
  return { scene, asked, add };
}

it("reads a name from the object table without asking Unity", async () => {
  const { scene, asked } = sceneWith(["Fountain", "Bench1"]);
  const found = await findObjects(scene, ["Fountain", "Bench1"], "the test");
  assert.deepEqual(
    found.map((object) => object?.name),
    ["Fountain", "Bench1"],
  );
  assert.deepEqual(asked, []);
});

it("asks Unity for a name two objects share, so its own search picks one", async () => {
  const { scene, asked } = sceneWith(["Twin", "Twin"]);
  await lookUp(scene, "Twin");
  assert.deepEqual(asked, ["Twin"]);
});

it("asks Unity for a name the table lacks, and finds one the table gains later without asking", async () => {
  const { scene, asked, add } = sceneWith(["Fountain"]);
  await lookUp(scene, "Fountain");
  await lookUp(scene, "Late");
  assert.deepEqual(asked, ["Late"]);
  add("Later");
  const later = await lookUp(scene, "Later");
  assert.equal(later?.name, "Later");
  assert.deepEqual(asked, ["Late"]);
});

it("falls back to Unity when the SDK hands over no table", async () => {
  const asked: string[] = [];
  const scene = {
    Find: async (name: string) => {
      asked.push(name);
      return null;
    },
  } as unknown as BS.Scene;
  const warned: unknown[] = [];
  const original = console.warn;
  console.warn = (line: unknown) => warned.push(line);
  try {
    assert.equal(await findObject(scene, "Fountain", "the fountain"), null);
  } finally {
    console.warn = original;
  }
  assert.deepEqual(asked, ["Fountain"]);
  assert.equal(warned.length, 1);
});

it("finds an object's children in the object table, whether the app hands the parent id as text or a number", () => {
  const holder = { name: "Fountain", unityId: 7, parent: "0" } as BS.GameObject;
  const objects: Record<string, BS.GameObject> = {
    "7": holder,
    "8": { name: "DayLook", unityId: "8", parent: "7" } as BS.GameObject,
    "9": { name: "NightLook", unityId: "9", parent: "7" } as BS.GameObject,
    "10": { name: "DayLook", unityId: "10", parent: "11" } as BS.GameObject,
    "12": { name: "Organ", unityId: 12, parent: 7 as unknown as string } as BS.GameObject,
  };
  const scene = { objects } as unknown as BS.Scene;
  assert.deepEqual(
    childrenOf(scene, holder).map((child) => child.unityId),
    ["8", "9", 12],
  );
  assert.deepEqual(childrenOf(scene, { name: "Unlinked" } as BS.GameObject), []);
});

it("names an object by its full path from the table and lists a holder's family under it", () => {
  const objects: Record<string, BS.GameObject> = {
    "1": { name: "Yard", unityId: 1, parent: "0" } as BS.GameObject,
    "2": { name: "Lamps", unityId: 2, parent: "1" } as BS.GameObject,
    "3": { name: "Lamp", unityId: 3, parent: "2" } as BS.GameObject,
    "4": { name: "LampsSpare", unityId: 4, parent: "1" } as BS.GameObject,
  };
  const scene = { objects } as unknown as BS.Scene;
  assert.equal(objectPath(scene, objects["3"]!), "Yard/Lamps/Lamp");
  assert.deepEqual(
    objectsUnder(scene, "Yard/Lamps").map((entry) => entry.path),
    ["Yard/Lamps", "Yard/Lamps/Lamp"],
  );
});

it("sends a colour to a graph as a clamped hex triple", () => {
  assert.equal(hexColour([1, 0.5, 0, 1]), "#ff8000");
  assert.equal(hexColour([2, -1, 0.2]), "#ff0033");
});

it("finds the new object under a name whose first one was taken out of the scene", async () => {
  const named = (unityId: number): BS.GameObject => ({ name: "Lever", unityId }) as BS.GameObject;
  const objects: Record<number, BS.GameObject> = { 1: named(1) };
  const scene = { objects } as unknown as BS.Scene;
  assert.equal(await lookUp(scene, "Lever"), objects[1]);
  delete objects[1];
  objects[2] = named(2);
  assert.equal(await lookUp(scene, "Lever"), objects[2]);
});
