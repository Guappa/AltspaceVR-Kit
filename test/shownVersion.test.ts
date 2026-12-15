import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { shownVersion } from "../src/features/versionBoard.ts";

const NOTES = { "0.1": { notes: ["Lights line the path"] }, "0.2": { notes: ["Boats cross the lake"] } };

describe("the version a board shows", () => {
  it("names the release a test build previews, never its build id", () => {
    assert.equal(shownVersion(NOTES, "0.1.0-test.abc1234-mx0x8cvc"), "0.2");
  });

  it("names a live build by its own version", () => {
    assert.equal(shownVersion(NOTES, "0.1.3"), "0.1.3");
  });
});
