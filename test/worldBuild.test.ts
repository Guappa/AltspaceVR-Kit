import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { it } from "node:test";
import { kitStampProblem, templateDrift } from "../checks/world-build.ts";
import kitPackage from "../package.json" with { type: "json" };
import { kitCredit } from "../src/net/builds.ts";

it("checks the shipped kit version and semantic template drift without writing world content", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "world-build-"));
  const write = (file: string, value: string): void => {
    fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    fs.writeFileSync(path.join(root, file), value);
  };
  try {
    write(
      "page/package.json",
      JSON.stringify({
        dependencies: { "altspacevr-kit": `git+https://github.com/example/AltspaceVR-Kit.git#v${kitPackage.version}` },
      }),
    );
    assert.match(kitStampProblem(root) ?? "", /stamp is missing/);
    write("Assets/WebRoot/script.js", kitCredit());
    assert.equal(kitStampProblem(root), null);
    write("Assets/WebRoot/script.js", `const forged = ${JSON.stringify(kitCredit())};`);
    assert.match(kitStampProblem(root) ?? "", /stamp is missing/);
    write("Assets/WebRoot/script.js", kitCredit().replace(kitPackage.version, "0.0.1"));
    assert.match(kitStampProblem(root) ?? "", /stamp is v0.0.1/);
    write(
      "Assets/WebRoot/index.html",
      '<html lang="sv" hide-space-info world-asset="https://world.example"><head><script src="https://world.example/script.js" defer></script></head><body>Own content</body></html>',
    );
    write(
      "page/build.mjs",
      fs
        .readFileSync(new URL("../template/page/build.mjs", import.meta.url), "utf8")
        .replace("{ buildPage }", "{ buildPage as build }")
        .replace("await buildPage", "await build"),
    );
    write(
      ".github/workflows/checks.yml",
      ["world-checks", "secret-scan", "sdk-watch"]
        .map((name) => `  ${name}:\n    uses: example/AltspaceVR-Kit/.github/workflows/${name}.yml@v${kitPackage.version}`)
        .join("\n"),
    );
    assert.deepEqual(templateDrift(root), []);
    write("page/build.mjs", 'import { build } from "esbuild"; build({});');
    write(
      ".github/workflows/checks.yml",
      "jobs:\n  checks:\n    uses: example/AltspaceVR-Kit/.github/workflows/world-checks.yml@v0.0.1",
    );
    assert.equal(templateDrift(root).length, 4);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
