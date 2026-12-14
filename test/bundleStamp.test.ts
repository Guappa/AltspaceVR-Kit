import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import { bundleStampReport } from "../checks/bundle-stamp.ts";
import { buildBanner } from "../src/net/index.ts";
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
