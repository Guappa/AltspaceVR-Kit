import assert from "node:assert/strict";
import { it } from "node:test";
import { watchTransform } from "../src/sdk/transformWatch.ts";

const position = { name: "position" } as unknown as BS.PropertyName;
const rotation = { name: "rotation" } as unknown as BS.PropertyName;

// as the SDK does: a later watch on an object replaces the earlier one
function watchedObject(): { object: BS.GameObject; move(): void; watched: () => BS.PropertyName[] } {
  let current: { properties: BS.PropertyName[]; handler: (transform: BS.TransformValue) => void } | null = null;
  const object = {
    WatchTransform(properties: BS.PropertyName[], handler: (transform: BS.TransformValue) => void) {
      current = { properties, handler };
    },
  } as unknown as BS.GameObject;
  const transform = { position: { x: 1, y: 2, z: 3 }, rotation: { x: 0, y: 0, z: 0, w: 1 } } as unknown as BS.TransformValue;
  return { object, move: () => current?.handler(transform), watched: () => current?.properties ?? [] };
}

it("tells every watcher of a shared object when it moves", () => {
  const { object, move } = watchedObject();
  const heard: string[] = [];
  watchTransform(object, [position], () => heard.push("yard"));
  watchTransform(object, [position], () => heard.push("harbour"));
  move();
  assert.deepEqual(heard, ["yard", "harbour"]);
});

it("watches every property any watcher asked for", () => {
  const { object, watched } = watchedObject();
  watchTransform(object, [position], () => {});
  watchTransform(object, [rotation], () => {});
  assert.deepEqual(watched(), [position, rotation]);
});

it("keeps the watchers of different objects apart", () => {
  const first = watchedObject();
  const second = watchedObject();
  const heard: string[] = [];
  watchTransform(first.object, [position], () => heard.push("first"));
  watchTransform(second.object, [position], () => heard.push("second"));
  first.move();
  assert.deepEqual(heard, ["first"]);
});

it("stops telling a watcher that stopped, and keeps telling the rest", () => {
  const { object, move } = watchedObject();
  const heard: string[] = [];
  const stopYard = watchTransform(object, [position], () => heard.push("yard"));
  watchTransform(object, [position], () => heard.push("harbour"));
  stopYard();
  stopYard();
  move();
  assert.deepEqual(heard, ["harbour"]);
});

it("forwards nothing once the last watcher stops, and watches afresh for the next one", () => {
  const { object, move, watched } = watchedObject();
  const heard: string[] = [];
  const stop = watchTransform(object, [position], () => heard.push("first"));
  stop();
  move();
  assert.equal(heard.length, 0);
  watchTransform(object, [rotation], () => heard.push("next"));
  move();
  assert.deepEqual(heard, ["next"]);
  assert.deepEqual(watched(), [rotation]);
});
