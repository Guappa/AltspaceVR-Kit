import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { overlapsOf } from "../scripts/skill-overlap.mjs";

const page = (body: string): string => `---\nname: x\ndescription: "y"\n---\n\n${body}\n`;
const RULE =
  "- Moving things get no colliders at all; a script works out their hits by distance, since a moving collider costs physics every frame.";

describe("one rule, one skill", () => {
  it("finds a rule written into two skills, reworded only a little", () => {
    const found = overlapsOf([
      { relative: "skills/a/SKILL.md", text: page(RULE) },
      { relative: "skills/b/SKILL.md", text: page(RULE.replace("at all; a script", "; instead a script")) },
    ]);
    assert.equal(found.length, 1);
    assert.deepEqual([found[0]?.one.skill, found[0]?.two.skill], ["skills/a/SKILL.md", "skills/b/SKILL.md"]);
  });

  it("leaves a skill that links the rule instead of restating it", () => {
    const link = "- Moving things get no colliders ([optimize-meshes-and-materials](../optimize-meshes-and-materials/SKILL.md)).";
    assert.deepEqual(
      overlapsOf([
        { relative: "skills/a/SKILL.md", text: page(RULE) },
        { relative: "skills/b/SKILL.md", text: page(link) },
      ]),
      [],
    );
  });

  it("never compares a skill with itself", () => {
    assert.deepEqual(overlapsOf([{ relative: "skills/a/SKILL.md", text: page(`${RULE}\n${RULE}`) }]), []);
    assert.deepEqual(
      overlapsOf([
        { relative: "skills/a/SKILL.md", text: page(RULE) },
        { relative: "skills/a/detail.md", text: page(RULE) },
      ]),
      [],
    );
  });
});
