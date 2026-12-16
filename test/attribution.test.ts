import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { aiAuthor, aiCredits } from "../scripts/check-attribution.mjs";

const script = path.join(import.meta.dirname, "..", "scripts", "check-attribution.mjs");

interface Repository {
  commit: (message: string, author?: { name: string; email: string }) => void;
  check: (body?: string) => number | null;
}

// commits through git's plumbing, which runs no hooks, so a machine's own attribution hook can't refuse the fixtures
function repository(): Repository {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "kit-attribution-"));
  const git = (args: string[], author = { name: "Creator", email: "creator@example.com" }): string =>
    execFileSync("git", args, {
      cwd: root,
      encoding: "utf8",
      env: {
        ...process.env,
        GIT_AUTHOR_NAME: author.name,
        GIT_AUTHOR_EMAIL: author.email,
        GIT_COMMITTER_NAME: author.name,
        GIT_COMMITTER_EMAIL: author.email,
      },
    }).trim();
  git(["init", "-q"]);
  const tree = git(["write-tree"]);
  const base = git(["commit-tree", tree, "-m", "first"]);
  git(["update-ref", "HEAD", base]);
  const commit: Repository["commit"] = (message, author) => {
    const next = git(["commit-tree", tree, "-p", "HEAD", "-m", message], author);
    git(["update-ref", "HEAD", next]);
  };
  const check: Repository["check"] = (body = "") =>
    spawnSync(process.execPath, [script, base, "HEAD"], { cwd: root, env: { ...process.env, PR_BODY: body } }).status;
  return { commit, check };
}

describe("AI attribution in a pull request", () => {
  it("finds an AI co-author and a generated-with line", () => {
    const message =
      "fix: a thing\n\nGenerated with [Claude Code](https://claude.com)\n\nCo-Authored-By: Claude <noreply@anthropic.com>";
    assert.equal(aiCredits(message).length, 2);
  });

  it("leaves a human co-author and ordinary prose alone", () => {
    assert.deepEqual(aiCredits("Co-authored-by: Sam <sam@example.com>\n\nThe page is generated with esbuild."), []);
  });

  it("knows an AI author by name or address", () => {
    assert.equal(aiAuthor("Claude", "someone@example.com"), true);
    assert.equal(aiAuthor("Someone", "noreply@anthropic.com"), true);
    assert.equal(aiAuthor("Creator", "creator@example.com"), false);
  });

  it("fails a pull request with an AI trailer or description and passes a clean one", () => {
    const { commit, check } = repository();
    commit("feat: clean");
    assert.equal(check(), 0);
    assert.equal(check("Co-Authored-By: Claude <noreply@anthropic.com>"), 1);
    commit("feat: credited\n\nCo-Authored-By: Claude <noreply@anthropic.com>");
    assert.equal(check(), 1);
  });

  it("fails a commit an AI tool authored", () => {
    const { commit, check } = repository();
    commit("feat: x", { name: "Claude", email: "noreply@anthropic.com" });
    assert.equal(check(), 1);
  });
});
