import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { SWITCHES } from "../scripts/kit-switches.mjs";

const kitRoot = path.resolve(import.meta.dirname, "..");
const read = (file: string): string => fs.readFileSync(path.join(kitRoot, file), "utf8");

describe("the creator's switches", () => {
  it("are each documented in the switch table", () => {
    const table = read("docs/page-package.md");
    for (const name of Object.keys(SWITCHES)) assert.match(table, new RegExp(`^\\| \`${name}\` \\|`, "m"), name);
  });

  it("use the same names in the Unity tools", () => {
    const unity = read("unity/Editor/KitSwitches.cs");
    for (const [, name] of unity.matchAll(/public const string \w+ = "(\w+)";/g))
      assert.ok(name !== undefined && name in SWITCHES, `${name} is read in Unity but not listed in kit-switches.mjs`);
  });
});
