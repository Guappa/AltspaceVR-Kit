import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";

const kitRoot = path.resolve(import.meta.dirname, "..");
const read = (relative: string): string => fs.readFileSync(path.join(kitRoot, relative), "utf8");
const propertiesOf = (shader: string): Set<string> =>
  new Set([...shader.matchAll(/^\s*(?:\[[^\]]*\]\s*)*(_\w+)\s*\("/gm)].map((match) => match[1]!));

describe("the deep box shaders", () => {
  const panel = read("unity/Shaders/DeepBoxPanel.shader");
  const object = read("unity/Shaders/DeepBoxObject.shader");
  const skill = read("skills/show-the-outdoors-through-windows/SKILL.md");
  const queueOffset = (shader: string): number => Number(/"Queue" = "AlphaTest\+(\d+)"/.exec(shader)?.[1]);

  it("have every property the skill names", () => {
    const section = skill.split("## A deep box behind a flat panel")[1]!.split("\n## ")[0]!;
    const declared = new Set([...propertiesOf(panel), ...propertiesOf(object)]);
    const named = [...section.matchAll(/`(_\w+)`/g)].map((match) => match[1]!);
    assert.ok(named.length > 0);
    for (const name of named) assert.ok(declared.has(name), `the skill names ${name}, which neither shader declares`);
  });

  it("agree on the depth and stencil number a new material starts with", () => {
    for (const property of [/_BoxDepth \(.*\) = (\S+)/, /_StencilRef \(.*\) = (\S+)/])
      assert.equal(property.exec(panel)?.[1], property.exec(object)?.[1]);
  });

  it("draw the objects after the panel has marked its pixels", () => {
    assert.ok(queueOffset(object) > queueOffset(panel));
  });

  it("leave the stencil bits above the low four alone", () => {
    assert.match(panel, /WriteMask 15\n/);
    assert.match(object, /WriteMask 0\n/);
  });
});
