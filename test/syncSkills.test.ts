import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, it } from "node:test";
import { pathToFileURL } from "node:url";

const kitRoot = path.join(import.meta.dirname, "..");
const script = path.join(kitRoot, "scripts", "sync-skills.mjs");
const kitSkills = fs
  .readdirSync(path.join(kitRoot, "skills"), { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name);
const HOMES = [".agents/skills", ".claude/skills"];
const worlds: string[] = [];

function world(files: Record<string, string> = {}): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "kit-sync-"));
  worlds.push(root);
  for (const [name, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
    fs.writeFileSync(path.join(root, name), text);
  }
  return root;
}

// every directory and file under root with its bytes, so a run that changes anything at all shows up
function snapshot(root: string): Map<string, string | null> {
  const found = new Map<string, string | null>();
  for (const entry of fs.readdirSync(root, { recursive: true, withFileTypes: true })) {
    const full = path.join(entry.parentPath, entry.name);
    const key = path.relative(root, full).split(path.sep).join("/");
    found.set(key, entry.isDirectory() ? null : fs.readFileSync(full, "base64"));
  }
  return found;
}

function sync(root: string, preload: string[] = []): { status: number | null; stderr: string } {
  const run = spawnSync(process.execPath, [...preload, script, "--to", root], { encoding: "utf8" });
  return { status: run.status, stderr: run.stderr };
}

afterEach(() => {
  for (const root of worlds.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

describe("syncing the kit's skills into a world", () => {
  it("copies every skill into each home with its manifest and ignore file", () => {
    const root = world();
    assert.equal(sync(root).status, 0);
    for (const home of HOMES) {
      for (const name of kitSkills) assert.ok(fs.existsSync(path.join(root, home, name, "SKILL.md")), `${home}/${name}`);
      assert.ok(fs.existsSync(path.join(root, home, ".altspacevr-kit-skills.json")));
      assert.ok(fs.existsSync(path.join(root, home, ".gitignore")));
    }
    assert.ok(fs.existsSync(path.join(root, ".agents/altspacevr-kit/RULES.md")));
  });

  it("refuses a skill home or rules folder linked to a folder outside the world, and writes nothing there", () => {
    for (const linked of [".claude", ".agents/skills", ".agents/altspacevr-kit"]) {
      const root = world();
      const outside = world({ "keep.txt": "mine" });
      fs.mkdirSync(path.dirname(path.join(root, linked)), { recursive: true });
      fs.symlinkSync(outside, path.join(root, linked), "junction");
      const before = snapshot(outside);
      const run = sync(root);
      assert.equal(run.status, 1, linked);
      assert.match(run.stderr, /outside the world/);
      assert.deepEqual(snapshot(outside), before, `${linked}: nothing written outside the world`);
    }
  });

  it("syncs again over its own earlier copies", () => {
    const root = world();
    assert.equal(sync(root).status, 0);
    assert.equal(sync(root).status, 0);
  });

  for (const [index, home] of HOMES.entries()) {
    it(`changes nothing in any home when the world's own skill in ${home} shares a kit skill's name`, () => {
      const root = world();
      assert.equal(sync(root).status, 0);
      const clash = kitSkills[0]!;
      const own = path.join(root, home, clash);
      fs.rmSync(own, { recursive: true });
      fs.mkdirSync(own);
      fs.writeFileSync(path.join(own, "SKILL.md"), "the world's own skill\n");
      const manifest = path.join(root, home, ".altspacevr-kit-skills.json");
      const kept = JSON.parse(fs.readFileSync(manifest, "utf8"));
      fs.writeFileSync(manifest, JSON.stringify({ ...kept, skills: kept.skills.filter((name: string) => name !== clash) }));
      const other = path.join(root, HOMES[1 - index]!, kitSkills[1]!, "SKILL.md");
      fs.writeFileSync(other, "a stale copy from an older kit\n");
      const before = snapshot(root);

      const { status, stderr } = sync(root);

      assert.equal(status, 1);
      assert.match(stderr, new RegExp(`already has its own ${clash}`));
      assert.deepEqual(snapshot(root), before);
    });
  }

  it("leaves a world with no skill homes untouched when it stops on a clash", () => {
    const root = world({ [`.claude/skills/${kitSkills[0]}/SKILL.md`]: "the world's own skill\n" });
    const before = snapshot(root);
    assert.equal(sync(root).status, 1);
    assert.deepEqual(snapshot(root), before);
  });

  it("treats a world skill whose name differs only in case as a clash where the file system does", () => {
    const shouted = kitSkills[0]!.toUpperCase();
    const root = world({ [`.claude/skills/${shouted}/SKILL.md`]: "the world's own skill\n" });
    const caseBlind = fs.existsSync(path.join(root, ".claude/skills", kitSkills[0]!));
    const before = snapshot(root);

    const { status } = sync(root);

    if (caseBlind) {
      assert.equal(status, 1);
      assert.deepEqual(snapshot(root), before);
    } else {
      assert.equal(status, 0);
      assert.equal(fs.readFileSync(path.join(root, ".claude/skills", shouted, "SKILL.md"), "utf8"), "the world's own skill\n");
    }
  });

  it("refuses a manifest naming anything but a plain skill folder, and deletes nothing", () => {
    const root = world({
      ".claude/skills/.altspacevr-kit-skills.json": JSON.stringify({ kit: "0.1.0", skills: ["../keep"] }),
      ".claude/keep/notes.md": "the world's own notes\n",
    });

    const { status, stderr } = sync(root);

    assert.equal(status, 1);
    assert.match(stderr, /\.\.\/keep/);
    assert.ok(fs.existsSync(path.join(root, ".claude/keep/notes.md")));
  });

  it("syncs again after a sync stopped partway through copying", () => {
    const root = world();
    const stopper = path.join(root, "stop-copying.mjs");
    fs.writeFileSync(
      stopper,
      [
        'import fs from "node:fs";',
        'import { syncBuiltinESMExports } from "node:module";',
        "const copy = fs.cpSync;",
        "let copies = 0;",
        'fs.cpSync = (...args) => { if (++copies === 3) throw new Error("stopped"); return copy(...args); };',
        "syncBuiltinESMExports();",
      ].join("\n"),
    );
    assert.notEqual(sync(root, [`--import=${pathToFileURL(stopper).href}`]).status, 0);

    assert.equal(sync(root).status, 0);
  });

  it("keeps the world's own lines in a skill home's .gitignore", () => {
    const root = world({ ".claude/skills/.gitignore": "drafts/\n" });
    assert.equal(sync(root).status, 0);
    assert.equal(sync(root).status, 0);

    const lines = fs.readFileSync(path.join(root, ".claude/skills/.gitignore"), "utf8").split("\n");
    assert.ok(lines.includes("drafts/"));
    assert.equal(lines.filter((line) => line === `${kitSkills[0]}/`).length, 1);
  });

  it("links the skills to the docs of the SDK version the world pins", () => {
    const sdk = "com.sidequest.creator-sdk";
    const root = world({
      "Packages/manifest.json": JSON.stringify({ dependencies: { [sdk]: "4.0.44" } }),
      [`Library/PackageCache/${sdk}@bbbb/package.json`]: JSON.stringify({ version: "4.0.1" }),
      [`Library/PackageCache/${sdk}@bbbb/Docs/index.md`]: "old\n",
      [`Library/PackageCache/${sdk}@aaaa/package.json`]: JSON.stringify({ version: "4.0.44" }),
      [`Library/PackageCache/${sdk}@aaaa/Docs/index.md`]: "pinned\n",
    });
    assert.equal(sync(root).status, 0);

    const skills = kitSkills.map((name) => fs.readFileSync(path.join(root, ".claude/skills", name, "SKILL.md"), "utf8"));
    assert.ok(skills.some((text) => text.includes(`${sdk}@aaaa/Docs/`)));
    assert.ok(skills.every((text) => !text.includes(`${sdk}@bbbb`)));
  });
});
