import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import os from "node:os";
import { COMPUTER_SWITCHES_FILE, SWITCHES, switchOn } from "../scripts/kit-switches.mjs";

const kitRoot = path.resolve(import.meta.dirname, "..");
const read = (file: string): string => fs.readFileSync(path.join(kitRoot, file), "utf8");

describe("the creator's switches", () => {
  it("are each documented in the switch table", () => {
    const table = read("docs/page-package.md");
    for (const name of Object.keys(SWITCHES)) assert.match(table, new RegExp(`^\\| \`${name}\` \\|`, "m"), name);
  });

  it("read the world's setting first, then the computer's, and stay on without either", () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), "kit-home-"));
    const page = fs.mkdtempSync(path.join(os.tmpdir(), "kit-page-"));
    const saved = { HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE };
    process.env.HOME = home;
    process.env.USERPROFILE = home;
    try {
      assert.equal(switchOn(page, "askBeforeBake"), true);
      fs.writeFileSync(path.join(home, COMPUTER_SWITCHES_FILE), JSON.stringify({ askBeforeBake: false }));
      assert.equal(switchOn(page, "askBeforeBake"), false, "the computer's setting holds for every world");
      assert.equal(switchOn(page, "bakerGuard"), true);
      fs.writeFileSync(path.join(page, "package.json"), JSON.stringify({ "altspacevr-kit": { askBeforeBake: true } }));
      assert.equal(switchOn(page, "askBeforeBake"), true, "the world's own setting wins");
    } finally {
      Object.assign(process.env, saved);
      fs.rmSync(home, { recursive: true, force: true });
      fs.rmSync(page, { recursive: true, force: true });
    }
  });

  it("use the same names in the Unity tools", () => {
    const unity = read("unity/Editor/KitSwitches.cs");
    for (const [, name] of unity.matchAll(/public const string \w+ = "(\w+)";/g))
      assert.ok(name !== undefined && name in SWITCHES, `${name} is read in Unity but not listed in kit-switches.mjs`);
  });
});
