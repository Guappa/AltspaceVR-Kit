import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, it } from "node:test";
import { fakeFetch } from "./support/fakeFetch.ts";

const kitRoot = path.join(import.meta.dirname, "..");
const SDK_DOCS_BASE = "https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/";
const folders: string[] = [];

function folder(files: Record<string, string> = {}): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "kit-scripts-"));
  folders.push(root);
  for (const [name, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
    fs.writeFileSync(path.join(root, name), text);
  }
  return root;
}

function run(args: string[], cwd = kitRoot): { status: number | null; stdout: string; stderr: string } {
  const result = spawnSync(process.execPath, args, { cwd, encoding: "utf8" });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

const kitFile = (name: string): string => fs.readFileSync(path.join(kitRoot, name), "utf8");

afterEach(() => {
  for (const root of folders.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

describe("the kit's own scripts", () => {
  it("fails the boot check on a folder with no module to load", () => {
    const { status, stderr } = run([path.join(kitRoot, "checks", "check-boot.mjs"), folder()]);
    assert.equal(status, 1);
    assert.match(stderr, /holds no \.ts module/);
  });

  it("puts a private term in an owner file on its own line", () => {
    const owner = "someowner";
    const root = folder({
      "scripts/scan-private.mjs": kitFile("scripts/scan-private.mjs"),
      ".private-terms": "hiddenword\n",
      "README.md": `${owner} ${owner} ${owner}\nab\nhiddenword\n`,
    });
    execFileSync("git", ["init", "-q"], { cwd: root });
    execFileSync("git", ["remote", "add", "origin", `https://github.com/${owner}/kit.git`], { cwd: root });

    const { status, stderr } = run([path.join(root, "scripts", "scan-private.mjs")], root);

    assert.equal(status, 1);
    assert.match(stderr, /^README\.md:3 /m);
  });

  it("finds the skill index current in a checkout with CRLF line endings", () => {
    const crlf = (text: string): string => text.replace(/\r?\n/g, "\r\n");
    const root = folder({
      "scripts/index-skills.mjs": kitFile("scripts/index-skills.mjs"),
      "scripts/skill-files.mjs": kitFile("scripts/skill-files.mjs"),
      "scripts/skill-asks.mjs": kitFile("scripts/skill-asks.mjs"),
      "scripts/skill-words.mjs": kitFile("scripts/skill-words.mjs"),
      "AGENTS.md": crlf(kitFile("AGENTS.md")),
      "llms.txt": crlf(kitFile("llms.txt")),
      "README.md": crlf(kitFile("README.md")),
      "rules/SKILL-INDEX.md": crlf(kitFile("rules/SKILL-INDEX.md")),
      "rules/WORLD.md": crlf(kitFile("rules/WORLD.md")),
      "rules/skill-catalogue.json": crlf(kitFile("rules/skill-catalogue.json")),
    });
    for (const tree of ["skills", "src"]) fs.cpSync(path.join(kitRoot, tree), path.join(root, tree), { recursive: true });
    fs.symlinkSync(path.join(kitRoot, "node_modules"), path.join(root, "node_modules"), "junction");

    const { status, stderr } = run([path.join(root, "scripts", "index-skills.mjs"), "--check"], root);

    assert.equal(status, 0, stderr);
  });

  for (const { fault, file, text, message } of [
    {
      fault: "too long to read in one go",
      file: "SKILL.md",
      text: `\n${"A sentence that goes on. ".repeat(1000)}\n`,
      message: /add-bot-players\/SKILL\.md has \d+ characters .* keep it under 20000/,
    },
    {
      fault: "with a file beside it that it never links",
      file: "forgotten.md",
      text: "# Forgotten\n",
      message: /add-bot-players\/SKILL\.md never links skills\/add-bot-players\/forgotten\.md/,
    },
  ]) {
    it(`refuses a skill ${fault}`, () => {
      const root = folder();
      for (const tree of ["skills", "scripts", "src"])
        fs.cpSync(path.join(kitRoot, tree), path.join(root, tree), { recursive: true });
      fs.symlinkSync(path.join(kitRoot, "node_modules"), path.join(root, "node_modules"), "junction");
      fs.appendFileSync(path.join(root, "skills", "add-bot-players", file), text);

      const { status, stderr } = run([path.join(root, "scripts", "skill-facts.mjs")], root);

      assert.equal(status, 1);
      assert.match(stderr, message);
    });
  }

  it("flags a skill whose cited docs page changed on the day it was checked", () => {
    const skills = fs
      .readdirSync(path.join(kitRoot, "skills"), { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map(({ name }) => ({
        name,
        text: fs.readFileSync(path.join(kitRoot, "skills", name, "SKILL.md"), "utf8"),
      }));
    const checkedOn = (text: string): string | undefined => /sdk-checked-on: "?(\d{4}-\d{2}-\d{2})/.exec(text)?.[1];
    const oldest = skills
      .map(({ text }) => checkedOn(text))
      .filter(Boolean)
      .sort()[0];
    const cited = new RegExp(`${SDK_DOCS_BASE.replaceAll(".", "\\.")}([\\w./-]+\\.md)`);
    const citing = skills.find(({ text }) => checkedOn(text) === oldest && cited.test(text))!;
    const page = cited.exec(citing.text)?.[1] ?? "";
    const sha = "a".repeat(40);
    const api = "https://api.github.com/repos/SideQuestVR/BanterSDK";
    const root = folder();
    const preload = fakeFetch(root, {
      [`${api}/commits?path=Docs&since=${oldest}T00:00:00Z&per_page=100&page=1`]: {
        body: JSON.stringify([{ sha, commit: { committer: { date: `${oldest}T15:00:00Z` } } }]),
      },
      [`${api}/commits/${sha}`]: { body: JSON.stringify({ files: [{ filename: `Docs/${page}` }] }) },
    });

    const { status, stdout } = run([...preload, path.join(kitRoot, "scripts", "check-sdk-docs.mjs")]);

    assert.equal(status, 1);
    assert.match(stdout, new RegExp(`\\[${citing.name}\\].*${page.replaceAll(".", "\\.")}`));
  });
});
