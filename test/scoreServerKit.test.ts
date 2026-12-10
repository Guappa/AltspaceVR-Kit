import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { filesUnder } from "../checks/style-rules.ts";

const kitRoot = path.join(import.meta.dirname, "..");
const copyRoot = path.join(kitRoot, "template", "score-server", "src", "kit");
const RELATIVE_IMPORT = /\bfrom\s*["'](\.[^"']+)["']/g;

describe("the score server's copy of the kit's replay code", () => {
  const copies = filesUnder(copyRoot, [".ts"]);

  it("matches the kit's own files byte for byte, so a replay scores exactly what the page played", () => {
    assert.ok(copies.length > 0);
    for (const copy of copies) {
      const source = path.join(kitRoot, "src", path.relative(copyRoot, copy));
      assert.equal(
        fs.readFileSync(copy, "utf8"),
        fs.readFileSync(source, "utf8"),
        `${path.relative(kitRoot, copy)} differs from ${path.relative(kitRoot, source)}: copy the kit's file over it`,
      );
    }
  });

  it("holds every file its own files need", () => {
    for (const copy of copies)
      for (const [, specifier] of fs.readFileSync(copy, "utf8").matchAll(RELATIVE_IMPORT)) {
        const imported = path.resolve(path.dirname(copy), specifier!);
        assert.ok(copies.includes(imported), `${path.relative(kitRoot, copy)} imports ${specifier}, which the copy lacks`);
      }
  });
});
