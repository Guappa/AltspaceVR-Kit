import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { unlinkedFacts } from "../scripts/skill-facts.mjs";

const page = (body: string): string => `---\nname: x\ndescription: "y"\n---\n\n${body}\n`;
const DOCS = "https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/reference/performance.md";

describe("SDK facts in skills", () => {
  it("flags a copied SDK figure with no link to the page that owns it", () => {
    const found = unlinkedFacts(page("- Textures stay at most 2048 px, under the 1024 MB budget."));
    assert.deepEqual(
      new Set(found.map(({ label }) => label)),
      new Set(["a size", "a pixel or frame-rate figure", "a platform limit"]),
    );
  });

  it("accepts the same bullet when it links the SDK page, or marks a value measured in the app", () => {
    assert.deepEqual(unlinkedFacts(page(`- Textures follow the [performance](${DOCS}) page's limits, at most 2048 px.`)), []);
    assert.deepEqual(unlinkedFacts(page("- A pool of particles costs about 115 KB each (measured on SDK 4.0.37).")), []);
  });

  it("flags versions, ports, layer numbers and menu paths, but not an IP address or code", () => {
    const labels = (body: string): string[] => unlinkedFacts(page(body)).map(({ label }) => label);
    assert.deepEqual(labels("- Install Unity 6000.3.21f1."), ["a version"]);
    assert.deepEqual(labels("- The app listens on localhost:42070."), ["a port"]);
    assert.deepEqual(labels("- Zones go on layer 13."), ["a layer number"]);
    assert.deepEqual(labels("- Open Creator SDK > Builder."), ["a menu path"]);
    assert.deepEqual(labels("- A bridge to 127.0.0.1 is unverified; `v1.2.3` in code is fine."), []);
  });

  it("leaves the SDK docs section alone", () => {
    assert.deepEqual(unlinkedFacts(page("- A method.\n\n## SDK docs\n\n- [layers](x), layer 13 and 1 GiB")), []);
  });
});
