import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it, type TestContext } from "node:test";
import { kitPinProblems } from "../template/score-server/scripts/check-world-copy.ts";

function fixture(context: TestContext): { root: string; server: string; page: string } {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "world-pins-"));
  context.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const server = path.join(root, "score-server/package.json");
  const page = path.join(root, "page/package.json");
  for (const file of [server, page]) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    writePin(file, "github:example/AltspaceVR-Kit#v1.2.3");
  }
  return { root, server, page };
}

function writePin(file: string, pin: unknown): void {
  fs.writeFileSync(file, JSON.stringify({ type: "module", dependencies: { "altspacevr-kit": pin } }));
}

describe("score-server kit pins", () => {
  it("compares release tags across the documented git dependency forms", (context) => {
    const { server, page } = fixture(context);
    writePin(page, "git+https://github.com/example/AltspaceVR-Kit.git#v1.2.3");
    assert.deepEqual(kitPinProblems(server, page), []);
    writePin(page, "github:example/AltspaceVR-Kit#v1.2.4");
    assert.match(kitPinProblems(server, page).join("\n"), /Kit pins differ:.*v1\.2\.3.*v1\.2\.4.*reinstall/);
  });

  it("explains missing, invalid and unpinned manifests", (context) => {
    const { server, page } = fixture(context);
    for (const pin of [null, 123, "^1.2.3", "github:example/AltspaceVR-Kit#main", "github:your-account/AltspaceVR-Kit#vX.Y.Z"]) {
      writePin(server, pin);
      assert.match(kitPinProblems(server, page).join("\n"), /no release-tagged altspacevr-kit dependency/);
    }
    fs.writeFileSync(server, "{");
    assert.match(kitPinProblems(server, page).join("\n"), /Cannot read the kit pin.*restore a valid package.json/);
    fs.rmSync(server);
    assert.match(kitPinProblems(server, page).join("\n"), /Cannot read the kit pin/);
  });

  it("checks the sibling page pin from the command even when WORLD_COPY points elsewhere", (context) => {
    const { root, server, page } = fixture(context);
    const scripts = path.join(path.dirname(server), "scripts");
    fs.cpSync(path.join(import.meta.dirname, "../template/score-server/scripts"), scripts, { recursive: true });
    const serverWorld = path.join(path.dirname(server), "src/world");
    const pageWorld = path.join(root, "custom-world");
    for (const folder of [serverWorld, pageWorld]) {
      fs.mkdirSync(folder, { recursive: true });
      fs.writeFileSync(path.join(folder, "game.ts"), `import { seededRandom } from ${JSON.stringify("altspacevr-kit/math")};\n`);
    }
    const check = () =>
      spawnSync(process.execPath, [path.join(scripts, "check-world-copy.ts")], {
        encoding: "utf8",
        env: { ...process.env, WORLD_COPY: pageWorld },
      });
    const matched = check();
    assert.equal(matched.status, 0, matched.stderr);
    assert.match(matched.stdout, /same src\/world and kit release tag/);
    writePin(page, "github:example/AltspaceVR-Kit#v1.2.4");
    const mismatched = check();
    assert.equal(mismatched.status, 1, mismatched.stderr);
    assert.match(mismatched.stderr, /Kit pins differ/);
  });
});
