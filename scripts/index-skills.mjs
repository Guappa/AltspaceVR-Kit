// Writes the skill index, grouped by category, into AGENTS.md, llms.txt and the rules every world loads; --check fails when one is stale.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { kitRoot as root, readSkills, skillsByCategory } from "./skill-files.mjs";

const AGENTS_FILE = "AGENTS.md";
const LLMS_FILE = "llms.txt";
// synced beside a world's rules, so the index sits in every world's context whatever the agent's skill listing drops
const RULES_INDEX_FILE = "rules/SKILL-INDEX.md";
const START = "<!-- skills -->";
const END = "<!-- /skills -->";

function agentsIndex(skills) {
  const groups = skillsByCategory(skills).flatMap(({ title, skills: grouped }) => [
    `### ${title}`,
    "",
    "| Skill | Read it when |",
    "| --- | --- |",
    ...grouped.map((skill) => `| [${skill.name}](${skill.relative}) | ${skill.description} |`),
    "",
  ]);
  return [START, ...groups, END].join("\n");
}

function rulesIndex(skills) {
  const groups = skillsByCategory(skills).flatMap(({ title, skills: grouped }) => [
    `### ${title}`,
    "",
    ...grouped.map((skill) => `- [${skill.name}](../skills/${skill.name}/SKILL.md): ${skill.description}`),
    "",
  ]);
  return [
    "## Skill index",
    "",
    "Before acting on a task, open every skill below whose line matches it. Each topic has one skill; a skill links the",
    "others where they meet.",
    "",
    ...groups,
  ].join("\n");
}

function llmsText(skills, agents) {
  const summary = /^> (.+)$/m.exec(agents)?.[1] ?? "";
  const lines = skillsByCategory(skills).flatMap(({ title, skills: grouped }) => [
    `### ${title}`,
    "",
    ...grouped.map((skill) => `- [${skill.name}](${skill.relative}): ${skill.description}`),
    "",
  ]);
  return [
    "# AltspaceVR-Kit",
    "",
    `> ${summary}`,
    "",
    "## Start here",
    "",
    `- [${AGENTS_FILE}](${AGENTS_FILE}): where to start, what the kit holds, using it in a world, and the skill index`,
    "- [README.md](README.md): what the kit is, installing it and a quick start",
    "- [docs/page-package.md](docs/page-package.md): the page package, with examples",
    "- [ARCHITECTURE.md](ARCHITECTURE.md): where each part of the page package lives",
    "",
    "## Skills",
    "",
    ...lines,
  ].join("\n");
}

const skills = readSkills();
const agentsPath = path.join(root, AGENTS_FILE);
// a checkout that turns line endings into CRLF still holds the same index
const agents = readFileSync(agentsPath, "utf8").replace(/\r\n/g, "\n");
const from = agents.indexOf(START);
const to = agents.indexOf(END);
if (from === -1 || to === -1) throw new Error(`${AGENTS_FILE} needs the ${START} and ${END} markers around its skill table.`);
const nextAgents = agents.slice(0, from) + agentsIndex(skills) + agents.slice(to + END.length);
const nextLlms = llmsText(skills, nextAgents);
const llmsPath = path.join(root, LLMS_FILE);
const currentLlms = existsSync(llmsPath) ? readFileSync(llmsPath, "utf8").replace(/\r\n/g, "\n") : "";
const nextRules = rulesIndex(skills);
const rulesPath = path.join(root, RULES_INDEX_FILE);
const currentRules = existsSync(rulesPath) ? readFileSync(rulesPath, "utf8").replace(/\r\n/g, "\n") : "";

if (process.argv.includes("--check")) {
  const stale = [
    nextAgents !== agents && AGENTS_FILE,
    nextLlms !== currentLlms && LLMS_FILE,
    nextRules !== currentRules && RULES_INDEX_FILE,
  ].filter(Boolean);
  if (stale.length > 0) {
    console.error(`${stale.join(" and ")} no longer match skills/. Run npm run skills, then commit the result.`);
    process.exit(1);
  }
  console.log(`Skill index current: ${skills.length} skills.`);
} else {
  writeFileSync(agentsPath, nextAgents);
  writeFileSync(llmsPath, nextLlms);
  writeFileSync(rulesPath, nextRules);
  console.log(`Indexed ${skills.length} skills in ${AGENTS_FILE}, ${LLMS_FILE} and ${RULES_INDEX_FILE}.`);
}
