// Writes the skill index in AGENTS.md and llms.txt from each skill's frontmatter; --check fails when either is stale.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { kitRoot as root, readSkills } from "./skill-files.mjs";

const AGENTS_FILE = "AGENTS.md";
const LLMS_FILE = "llms.txt";
const START = "<!-- skills -->";
const END = "<!-- /skills -->";

function agentsIndex(skills) {
  const rows = skills.map((skill) => `| [${skill.name}](${skill.relative}) | ${skill.description} |`);
  return [START, "| Skill | Read it when |", "| --- | --- |", ...rows, END].join("\n");
}

function llmsText(skills, agents) {
  const summary = /^> (.+)$/m.exec(agents)?.[1] ?? "";
  const lines = skills.map((skill) => `- [${skill.name}](${skill.relative}): ${skill.description}`);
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
    "",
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

if (process.argv.includes("--check")) {
  const stale = [nextAgents !== agents && AGENTS_FILE, nextLlms !== currentLlms && LLMS_FILE].filter(Boolean);
  if (stale.length > 0) {
    console.error(`${stale.join(" and ")} no longer match skills/. Run npm run skills, then commit the result.`);
    process.exit(1);
  }
  console.log(`Skill index current: ${skills.length} skills.`);
} else {
  writeFileSync(agentsPath, nextAgents);
  writeFileSync(llmsPath, nextLlms);
  console.log(`Indexed ${skills.length} skills in ${AGENTS_FILE} and ${LLMS_FILE}.`);
}
