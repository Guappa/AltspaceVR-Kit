import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

// a pinned tag written into the docs goes stale with the next release
const CONCRETE_PIN = /(?:altspacevr-kit|AltspaceVR-Kit)(?:\.git)?#v\d+\.\d+\.\d+/g;

describe("the docs' install lines", () => {
  for (const doc of ["README.md", "ARCHITECTURE.md", "docs/page-package.md"]) {
    it(`${doc} names no concrete kit tag`, () => {
      const pins = readFileSync(new URL(`../${doc}`, import.meta.url), "utf8").match(CONCRETE_PIN) ?? [];
      assert.deepEqual(pins, [], `${doc} pins ${pins.join(", ")}; write #vX.Y.Z and point at the newest tag instead`);
    });
  }
});
