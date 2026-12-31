// Finds a rule written into two skills, so each method lives in one place and an agent never reads two versions of it.
import path from "node:path";
import { fileURLToPath } from "node:url";
import { passagesOf } from "./skill-facts.mjs";
import { readSkills } from "./skill-files.mjs";

const SHINGLE = 3;
// shorter passages share stock phrases by chance; a rule worth keeping once runs longer than this
const MIN_WORDS = 14;
// a line that says when to open a file beside the skill is a pointer, not a rule
const FILE_POINTER = /^- \[([\w-]+\.md)\]\(\1\):/;
// the share of the shorter passage's word runs found in the longer one at which the two say the same thing
const LIMIT = 0.35;

function shinglesOf(text) {
  const words = text
    .replace(/\]\([^)]*\)/g, "]")
    .toLowerCase()
    .replace(/[^a-z0-9' ]+/g, " ")
    .split(/\s+/)
    .filter(Boolean);
  const runs = new Set();
  for (let index = 0; index + SHINGLE <= words.length; index++) runs.add(words.slice(index, index + SHINGLE).join(" "));
  return { words: words.length, runs };
}

export function overlapsOf(skills) {
  const passages = skills.flatMap((skill) =>
    passagesOf(skill.text)
      .filter((passage) => !FILE_POINTER.test(passage.text))
      .map((passage) => ({ skill: skill.relative, line: passage.line, ...shinglesOf(passage.text) }))
      .filter((passage) => passage.words >= MIN_WORDS),
  );
  const found = [];
  for (let first = 0; first < passages.length; first++) {
    for (let second = first + 1; second < passages.length; second++) {
      const [one, two] = [passages[first], passages[second]];
      if (path.posix.dirname(one.skill) === path.posix.dirname(two.skill)) continue;
      const [small, large] = one.runs.size <= two.runs.size ? [one, two] : [two, one];
      let shared = 0;
      for (const run of small.runs) if (large.runs.has(run)) shared++;
      const share = shared / small.runs.size;
      if (share >= LIMIT) found.push({ share, one, two });
    }
  }
  return found.sort((left, right) => right.share - left.share);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const found = overlapsOf(readSkills().flatMap((skill) => skill.pages));
  for (const { share, one, two } of found)
    console.log(`${one.skill}:${one.line} and ${two.skill}:${two.line} share ${Math.round(share * 100)}% of their wording`);
  if (found.length > 0) {
    console.log(
      `\n${found.length} rule(s) appear in two skills. Keep each in the skill that owns it, and link that skill from the other.`,
    );
    process.exit(1);
  }
  console.log("Each rule lives in one skill.");
}
