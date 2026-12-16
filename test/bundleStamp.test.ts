import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import { build } from "esbuild";
import { bundleStampReport } from "../checks/bundle-stamp.ts";
import { buildBanner, readBuildBanner } from "../src/net/index.ts";
import { TEXT } from "../src/text.ts";

const folder = fs.mkdtempSync(path.join(os.tmpdir(), "bundle-stamp-"));
after(() => fs.rmSync(folder, { recursive: true, force: true }));

const bundle = (name: string, text: string): string => {
  const file = path.join(folder, name);
  fs.writeFileSync(file, text);
  return file;
};

describe("the bundle's build stamp, an optional report before an upload", () => {
  it("says nothing of a bundle whose first line is a readable build banner", () => {
    const stamped = buildBanner({ id: "a1b2c3d", builtAt: 1000, compatibility: 1, version: "1.0.0" });
    assert.equal(bundleStampReport(bundle("stamped.js", `${stamped}\n(() => {})();\n`)), "");
    assert.equal(bundleStampReport(bundle("crlf.js", `${stamped}\r\n(() => {})();\r\n`)), "", "Windows line ends");
  });

  it("names a bundle with no banner, quoting its first line", () => {
    const report = bundleStampReport(bundle("plain.js", '"use strict";\n(() => {})();\n'));
    assert.equal(report, TEXT.checks.bundleUnstamped("plain.js", '"use strict";'));
    assert.match(report, /buildBanner\(stamp\)/);
  });

  it("names a banner whose stamp lacks what makes it one build's", () => {
    const line = '// build {"id":"","builtAt":"today","compatibility":1}';
    assert.equal(bundleStampReport(bundle("broken.js", `${line}\n`)), TEXT.checks.bundleStampUnreadable("broken.js", line));
  });

  it("says when there is no bundle to check", () => {
    const missing = path.join(folder, "missing.js");
    assert.equal(bundleStampReport(missing), TEXT.checks.bundleMissing(missing));
  });
});

describe("the kit's credit under the stamp", () => {
  const stamp = { id: "a1b2c3d", builtAt: 1000, compatibility: 1, version: "1.0.0" };

  // a host that serves the bundle without a charset shows anything past ASCII as mojibake
  it("writes the stamp and credit in plain ASCII", () => {
    assert.match(buildBanner(stamp), /^[\x20-\x7E\n]*$/);
  });

  const kit = JSON.parse(fs.readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  const credit = `/*! Built with AltspaceVR-Kit v${kit.version} - github.com/Guappa/AltspaceVR-Kit */`;
  const minified = async (banner: string): Promise<string> => {
    const entry = bundle("entry.js", "export const greeting = () => console.log('hi');\n");
    const result = await build({
      entryPoints: [entry],
      bundle: true,
      minify: true,
      format: "iife",
      write: false,
      banner: { js: banner },
    });
    return result.outputFiles[0]?.text ?? "";
  };

  it("sits on the line after the stamp of a minified bundle, which still reads as stamped", async () => {
    const lines = (await minified(buildBanner(stamp))).split("\n");
    assert.deepEqual(readBuildBanner(lines.join("\n")), stamp);
    assert.equal(lines[1], credit);
    assert.equal(bundleStampReport(bundle("credited.js", lines.join("\n"))), "");
  });

  it("is left out when the world turns it off", async () => {
    const text = await minified(buildBanner(stamp, { credit: false }));
    assert.doesNotMatch(text, /AltspaceVR-Kit/);
    assert.deepEqual(readBuildBanner(text), stamp);
  });
});
