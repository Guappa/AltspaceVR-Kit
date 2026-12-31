import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, it } from "node:test";
import { pathToFileURL } from "node:url";
import { kitCredit } from "../src/net/builds.ts";

const kitRoot = path.join(import.meta.dirname, "..");
const script = path.join(kitRoot, "scripts", "sync-skills.mjs");
const kitSkills = fs
  .readdirSync(path.join(kitRoot, "skills"), { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name);
const HOMES = [".agents/skills", ".claude/skills"];
const kitVersion = JSON.parse(fs.readFileSync(path.join(kitRoot, "package.json"), "utf8")).version;
const worlds: string[] = [];

function world(files: Record<string, string> = {}): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "kit-sync-"));
  worlds.push(root);
  for (const [name, text] of Object.entries({
    "page/package.json": JSON.stringify({
      dependencies: { "altspacevr-kit": `git+https://github.com/example/AltspaceVR-Kit.git#v${kitVersion}` },
    }),
    "Assets/WebRoot/script.js": kitCredit(),
    ...files,
  })) {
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

function check(root: string) {
  return spawnSync(process.execPath, [script, "--check", "--to", root], { encoding: "utf8" });
}

afterEach(() => {
  for (const root of worlds.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

describe("syncing the kit's skills into a world", () => {
  it("fails a missing or stale kit stamp while template drift stays a warning", () => {
    const root = world();
    assert.equal(sync(root).status, 0);
    const original = snapshot(root);
    assert.match(check(root).stderr, /Template drift/);
    assert.equal(check(root).status, 0);
    assert.deepEqual(snapshot(root), original);
    fs.writeFileSync(path.join(root, "Assets/WebRoot/script.js"), "unstamped bundle");
    assert.equal(check(root).status, 1);
    assert.match(check(root).stderr, /stamp is missing/);
    fs.writeFileSync(path.join(root, "Assets/WebRoot/script.js"), kitCredit().replace(kitVersion, "0.0.1"));
    assert.match(check(root).stderr, /stamp is v0.0.1/);
    const build = path.join(root, "page/build.mjs");
    assert.match(fs.readFileSync(build, "utf8"), /buildPage/);
    fs.writeFileSync(build, "world's own build");
    assert.equal(sync(root).status, 0);
    assert.equal(fs.readFileSync(build, "utf8"), "world's own build");
  });
  it("creates a missing page from the template, then preserves it", () => {
    const root = world();
    assert.equal(sync(root).status, 0);
    const file = path.join(root, "Assets/WebRoot/index.html");
    assert.equal(fs.readFileSync(file, "utf8"), fs.readFileSync(path.join(kitRoot, "template/WebRoot/index.html"), "utf8"));
    fs.writeFileSync(file, '<html lang="sv" world-asset><body>Own page</body></html>');
    const before = fs.readFileSync(file, "utf8");
    assert.equal(sync(root).status, 0);
    assert.equal(fs.readFileSync(file, "utf8"), before);
    assert.equal(check(root).status, 0);
  });

  it("warns on an invalid existing page and fails check without changing it", () => {
    const html = '<html hide-space-info lang="en">';
    const root = world({ "Assets/WebRoot/index.html": html });
    const synced = sync(root);
    assert.equal(synced.status, 0);
    assert.match(synced.stderr, /missing world-asset/);
    const before = snapshot(root);
    const checked = check(root);
    assert.equal(checked.status, 1);
    assert.match(checked.stderr, /missing world-asset/);
    assert.deepEqual(snapshot(root), before);
    fs.unlinkSync(path.join(root, "Assets/WebRoot/index.html"));
    assert.match(check(root).stderr, /page file is missing/);
  });

  it("refuses to create a template through a WebRoot linked outside the world", () => {
    const root = world();
    const outside = world();
    fs.unlinkSync(path.join(root, "Assets/WebRoot/script.js"));
    fs.rmdirSync(path.join(root, "Assets/WebRoot"));
    fs.symlinkSync(outside, path.join(root, "Assets/WebRoot"), "junction");
    const result = sync(root);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /outside the world/);
    assert.equal(fs.existsSync(path.join(outside, "index.html")), false);
  });

  it("checks both installed homes and their owned skill contents without modifying the world", () => {
    const root = world();
    assert.equal(check(root).status, 1);
    assert.equal(sync(root).status, 0);
    assert.equal(check(root).status, 0);
    const entry = path.join(root, HOMES[1]!, kitSkills[0]!, "SKILL.md");
    fs.writeFileSync(entry, "stale skill");
    const before = snapshot(root);
    assert.equal(check(root).status, 1);
    assert.deepEqual(snapshot(root), before);
    fs.unlinkSync(entry);
    assert.equal(check(root).status, 1);
    assert.equal(sync(root).status, 0);
    fs.unlinkSync(path.join(root, HOMES[1]!, ".altspacevr-kit-skills.json"));
    assert.equal(check(root).status, 1);
  });

  for (const relative of [
    ".agents/skills/write-the-page-script/words.md",
    ".claude/skills/write-the-page-script/following-panel.md",
    ".agents/altspacevr-kit/RULES.md",
    ".agents/altspacevr-kit/SKILL-INDEX.md",
  ]) {
    it(`spots stale or missing ${relative} without overwriting local work`, () => {
      const root = world();
      assert.equal(sync(root).status, 0);
      const file = path.join(root, relative);
      const bytes = fs.readFileSync(file);
      bytes[0] = 33;
      fs.writeFileSync(file, bytes);
      const before = snapshot(root);
      const result = check(root);
      assert.equal(result.status, 1);
      assert.ok(result.stderr.includes(relative));
      assert.deepEqual(snapshot(root), before);
      fs.unlinkSync(file);
      assert.equal(check(root).status, 1);
      assert.equal(fs.existsSync(file), false);
    });
  }

  it("rejects a matching skill home linked outside the world in check mode", () => {
    const root = world();
    assert.equal(sync(root).status, 0);
    const home = path.join(root, ".claude/skills");
    const outside = path.join(world(), "skills");
    fs.renameSync(home, outside);
    fs.symlinkSync(outside, home, "junction");
    const result = check(root);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /outside the world/);
  });

  it("compares only the Kit dependency and distinguishes an incomparable ref from a mismatched release", () => {
    const root = world({ "Packages/manifest.json": "{}" });
    assert.equal(sync(root).status, 0);
    const ref = "https://example.org/kit/AltspaceVR-Kit.git?path=/unity#v";
    const checkRef = (value: string) => {
      fs.writeFileSync(
        path.join(root, "Packages/manifest.json"),
        JSON.stringify({
          dependencies: { "com.example.other": ref + kitVersion, "com.altspacevr-kit.creator-tools": value },
        }),
      );
      return check(root);
    };
    assert.equal(checkRef(ref + kitVersion).status, 0);
    const stale = checkRef(ref + "0.0.1");
    assert.equal(stale.status, 1);
    assert.match(stale.stderr, /pinned at v0\.0\.1/);
    const branch = checkRef(ref + kitVersion + "-preview");
    assert.equal(branch.status, 1);
    assert.match(branch.stderr, /not a kit release tag/);
    assert.doesNotMatch(branch.stderr, /pinned at v/);
  });

  it("names the found Unity ref and the release-tag form it expects", () => {
    const root = world({ "Packages/manifest.json": "{}" });
    assert.equal(sync(root).status, 0);
    const expected = `https://github.com/<account>/AltspaceVR-Kit.git?path=/unity#v${kitVersion}`;
    for (const ref of ["file:../../AltspaceVR-Kit/unity", "https://example.org/kit/AltspaceVR-Kit.git?path=/unity#main"]) {
      fs.writeFileSync(
        path.join(root, "Packages/manifest.json"),
        JSON.stringify({ dependencies: { "com.altspacevr-kit.creator-tools": ref } }),
      );
      const result = check(root);
      assert.equal(result.status, 1);
      assert.ok(result.stderr.includes(`"${ref}"`), result.stderr);
      assert.ok(result.stderr.includes(expected), result.stderr);
      assert.match(result.stderr, /local file: ref is for kit development only/);
    }
  });

  it("reports a malformed package manifest by name instead of crashing", () => {
    const root = world({ "Packages/manifest.json": '{ "dependencies": { , } }' });
    for (const result of [check(root), sync(root)]) {
      assert.equal(result.status, 1);
      assert.match(result.stderr, /manifest\.json is not valid JSON/);
      assert.match(result.stderr, /git checkout -- Packages\/manifest\.json/);
      assert.doesNotMatch(result.stderr, /at JSON\.parse/);
    }
  });

  it("adds each agent's entry file from the template where the world has none, pointing at the rules", () => {
    const root = world();
    assert.equal(sync(root).status, 0);
    for (const name of ["AGENTS.md", "CLAUDE.md", "GEMINI.md"])
      assert.equal(
        fs.readFileSync(path.join(root, name), "utf8"),
        fs.readFileSync(path.join(kitRoot, "template", name), "utf8"),
        name,
      );
    assert.match(fs.readFileSync(path.join(root, "AGENTS.md"), "utf8"), /\.agents\/altspacevr-kit\/RULES\.md/);
  });

  it("leaves a world's own entry files as they are and names one that points nowhere", () => {
    const own = "# Our world\n\nBuild carefully.\n";
    const root = world({ "AGENTS.md": own, "CLAUDE.md": "@AGENTS.md\n" });
    const run = spawnSync(process.execPath, [script, "--to", root], { encoding: "utf8" });
    assert.equal(run.status, 0, run.stderr);
    assert.equal(fs.readFileSync(path.join(root, "AGENTS.md"), "utf8"), own);
    assert.equal(fs.readFileSync(path.join(root, "CLAUDE.md"), "utf8"), "@AGENTS.md\n");
    assert.ok(fs.existsSync(path.join(root, "GEMINI.md")));
    assert.match(run.stdout, /^AGENTS\.md: no mention of \.agents\/altspacevr-kit\/RULES\.md/m);
  });

  it("syncs a world in a subfolder of its repository into that world, run from its page", () => {
    const repository = world();
    const nested = path.join(repository, "worlds", "room");
    for (const name of ["page/package.json", "Assets/WebRoot/script.js"]) {
      fs.mkdirSync(path.dirname(path.join(nested, name)), { recursive: true });
      fs.copyFileSync(path.join(repository, name), path.join(nested, name));
    }
    fs.mkdirSync(path.join(nested, "ProjectSettings"));
    spawnSync("git", ["init", "-q"], { cwd: repository });
    const run = spawnSync(process.execPath, [script], { cwd: path.join(nested, "page"), encoding: "utf8" });
    assert.equal(run.status, 0, run.stderr);
    assert.ok(fs.existsSync(path.join(nested, ".agents/altspacevr-kit/RULES.md")));
    assert.ok(fs.existsSync(path.join(nested, "Assets/WebRoot/index.html")));
    assert.ok(!fs.existsSync(path.join(repository, ".agents/altspacevr-kit/RULES.md")));
  });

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
      [`Library/PackageCache/${sdk}@aaaa/Docs/getting-started/installation.md`]: "pinned\n",
    });
    assert.equal(sync(root).status, 0);

    for (const home of HOMES) {
      const file = path.join(root, home, "start-a-world", "SKILL.md");
      const skill = fs.readFileSync(file, "utf8");
      const link = /\[installation\]\(([^)]+)\)/.exec(skill)?.[1];
      assert.ok(link);
      assert.equal(fs.readFileSync(path.resolve(path.dirname(file), link), "utf8"), "pinned\n");
      assert.ok(!skill.includes(`${sdk}@bbbb`));
    }
    const beside = fs.readFileSync(path.join(root, HOMES[0]!, "make-grabbables-and-seats", "mounts.md"), "utf8");
    assert.ok(beside.includes(`${sdk}@aaaa/Docs/building-in-unity/seats.md`));
    assert.ok(!beside.includes("BanterSDK/blob/main/Docs/"));
    const verified = check(root);
    assert.equal(verified.status, 0, verified.stderr);
    const file = path.join(root, HOMES[0]!, "start-a-world", "SKILL.md");
    fs.writeFileSync(file, fs.readFileSync(file, "utf8").replace(`${sdk}@aaaa`, `${sdk}@bbbb`));
    const stale = check(root);
    assert.equal(stale.status, 1);
    assert.match(stale.stderr, /\.agents\/skills\/start-a-world\/SKILL\.md/);
  });
});

describe("the scripts a world installs", () => {
  it("import only scripts the package ships", () => {
    const { files } = JSON.parse(fs.readFileSync("package.json", "utf8")) as { files: string[] };
    const shipped = files.filter((file) => /^scripts\/.+\.mjs$/.test(file));
    const missing = shipped.flatMap((file) =>
      [...fs.readFileSync(file, "utf8").matchAll(/from "\.\/([\w-]+\.mjs)"/g)]
        .map((match) => `scripts/${match[1]}`)
        .filter((imported) => !shipped.includes(imported))
        .map((imported) => `${file} imports ${imported}`),
    );
    assert.deepEqual(missing, []);
  });
});
