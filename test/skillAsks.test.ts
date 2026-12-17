import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ASKS_PER_SKILL, asksProblems, kitFeatures, readAsks } from "../scripts/skill-asks.mjs";
import { readSkills } from "../scripts/skill-files.mjs";
import { skillsFor, wordsOf } from "../scripts/skill-words.mjs";

const skills = readSkills();
const asks = readAsks(skills);

describe("creator asks reach their skill", () => {
  it("ranks each ask's own skill first, alone, by the words in its description", () => {
    const missed = asks.flatMap(({ ask, skill }) => {
      const [first, second] = skillsFor(ask, skills);
      if (first?.name === skill && (second?.score ?? 0) < first.score) return [];
      return [`"${ask}" should reach ${skill}; it reaches ${first?.name ?? "no skill"}${second ? ` and ${second.name}` : ""}`];
    });
    assert.deepEqual(missed, []);
  });

  it(`gives every skill at least ${ASKS_PER_SKILL} asks`, () => {
    const thin = skills.filter((skill) => asks.filter((ask) => ask.skill === skill.name).length < ASKS_PER_SKILL);
    assert.deepEqual(
      thin.map((skill) => skill.name),
      [],
    );
  });

  it("names a kit feature for every area of the features, net and ui entries", () => {
    const areaOf = (entry?: string, area?: string): string => `${entry}/${area}`;
    const covered = new Set(asks.filter((ask) => ask.feature).map((ask) => areaOf(ask.entry, ask.area)));
    const areas = new Set(
      [...kitFeatures().values()]
        .filter((feature) => feature.entry !== "altspacevr-kit/math" && feature.entry !== "altspacevr-kit/sdk")
        .map((feature) => areaOf(feature.entry, feature.area)),
    );
    assert.deepEqual(
      [...areas].filter((area) => !covered.has(area)),
      [],
    );
  });

  it("refuses an ask two skills claim, a feature the kit doesn't export and a skill with too few asks", () => {
    const features = new Map([["wireVisibility", { entry: "altspacevr-kit/features", area: "visibility" }]]);
    const problems = asksProblems(
      {
        one: [{ ask: "Show a menu only to the owner", feature: "wireVisibility" }, { ask: "a door" }],
        two: [{ ask: "show the owner a menu only" }, { ask: "a lift", feature: "liftEverything" }],
      },
      [{ name: "one" }, { name: "two" }, { name: "three" }],
      features,
    );
    assert.equal(problems.length, 3);
    assert.match(problems[0] ?? "", /claimed by one and two/);
    assert.match(problems[1] ?? "", /liftEverything/);
    assert.match(problems[2] ?? "", /three has 0 ask/);
  });

  it("matches the words a creator types to a description's own forms", () => {
    assert.deepEqual(wordsOf("Players baked the stairs"), wordsOf("a player bakes a stair"));
  });
});
