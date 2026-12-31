import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { unknownNames } from "../scripts/skill-names.mjs";

const FILES = new Set(["FlickerScan.cs", "sound.py"]);
const WORDS = new Set(["wireRoom"]);
const namesIn = (text: string): string[] => unknownNames(text, FILES, WORDS).map(({ name }) => name);

describe("kit names in the guidance", () => {
  it("flags a code file the kit doesn't hold, and passes one it does", () => {
    assert.deepEqual(namesIn("Run `tools/paint.py`, then `tools/sound.py` and `FlickerScan.cs`."), ["tools/paint.py"]);
  });

  it("finds a file inside a command, with arguments on either side", () => {
    assert.deepEqual(namesIn("Run `python tools/paint.py --all`, then `python tools/sound.py sfx`."), ["tools/paint.py"]);
  });

  it("flags a function called the kit's own that its code doesn't hold", () => {
    assert.deepEqual(namesIn("Use the kit's `wireRoom(scene)`, never the kit's `lobShot`."), ["lobShot"]);
  });

  it("finds a name wrapped onto the next line and gives the line it starts on", () => {
    assert.deepEqual(unknownNames("A rule.\n\n- Call the kit's\n  `lobShot` here.", FILES, WORDS), [
      { line: 3, name: "lobShot" },
    ]);
  });

  it("leaves a world's own files, other file types and names without the kit's claim alone", () => {
    assert.deepEqual(namesIn("The world's `script.js`, `Packages/manifest.json` and its `lobShot`."), []);
  });

  it("passes a file that is known to come from elsewhere", () => {
    assert.deepEqual(namesIn("The SDK's list is `VsStubsAllowed.cs`."), []);
  });
});
