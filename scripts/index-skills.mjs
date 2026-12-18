// Writes the skill index, grouped by category, into AGENTS.md, llms.txt and the index every world syncs, a skill list by name into the world rules every session loads, the kit feature catalogue into the index and the hooks' table, and AGENTS.md's agent steps into README.md and llms.txt; --check fails when one is stale.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { readAsks } from "./skill-asks.mjs";
import { kitRoot as root, readSkills, skillsByCategory } from "./skill-files.mjs";

const AGENTS_FILE = "AGENTS.md";
const LLMS_FILE = "llms.txt";
const README_FILE = "README.md";
// synced beside a world's rules and read on demand, with every skill's line, the kit features and the Asked for table
const RULES_INDEX_FILE = "rules/SKILL-INDEX.md";
// the world rules every session loads whole carry the skills by name only, since a long file loaded every turn is followed less
const WORLD_RULES_FILE = "rules/WORLD.md";
const LIST_START = "<!-- skill-list -->";
const LIST_END = "<!-- /skill-list -->";
// the skills and asks a world's prompt hook matches against, read without the kit's dev tooling
const CATALOGUE_FILE = "rules/skill-catalogue.json";
const START = "<!-- skills -->";
const END = "<!-- /skills -->";
// what an agent given only the repository's link does first, kept in AGENTS.md and copied to the other entry points
const STEPS_START = "<!-- agent-steps -->";
const STEPS_END = "<!-- /agent-steps -->";

function between(text, start, end, file) {
  const from = text.indexOf(start);
  const to = text.indexOf(end);
  if (from === -1 || to < from) throw new Error(`${file} needs the ${start} and ${end} markers.`);
  return { before: text.slice(0, from + start.length), inside: text.slice(from + start.length, to), after: text.slice(to) };
}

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

const rulesLink = (name) => `[${name}](../skills/${name}/SKILL.md)`;

function asksTable(skills, asks) {
  const rows = skillsByCategory(skills).flatMap(({ skills: grouped }) =>
    grouped.flatMap((skill) =>
      asks
        .filter((ask) => ask.skill === skill.name)
        .map(
          ({ ask, feature, entry }) =>
            `| ${ask} | ${rulesLink(skill.name)} | ${feature ? `\`${feature}\` (\`${entry}\`)` : ""} |`,
        ),
    ),
  );
  return [
    "## Asked for, look here",
    "",
    "What creators ask, the skill that owns it, and the kit feature that does it where one does. Asked for something",
    "close to a row, open that skill and use that feature before writing the page's own.",
    "",
    "| Asked for | Skill | Kit feature |",
    "| --- | --- | --- |",
    ...rows,
    "",
  ];
}

// One line per feature area: the first ask it answers, its features with their entry, and the skills that own them.
function featureCatalogue(skills, asks) {
  const areas = new Map();
  for (const { skills: grouped } of skillsByCategory(skills)) {
    for (const skill of grouped) {
      for (const ask of asks.filter((row) => row.skill === skill.name && row.feature)) {
        const key = `${ask.entry} ${ask.area}`;
        const area = areas.get(key) ?? { ask: ask.ask, entry: ask.entry, features: new Set(), skills: new Set() };
        area.features.add(ask.feature);
        area.skills.add(ask.skill);
        areas.set(key, area);
      }
    }
  }
  const lines = [...areas.values()].map(
    ({ ask, entry, features, skills: owners }) =>
      `- ${ask}: ${[...features].map((feature) => `\`${feature}\``).join(", ")} (\`${entry}\`), ${[...owners].map(rulesLink).join(", ")}`,
  );
  return [
    "## Kit features",
    "",
    "Each line: an ask it answers, the features, their entry, and the skill that explains them.",
    "",
    ...lines,
    "",
  ];
}

function skillList(skills) {
  const lines = skillsByCategory(skills).map(
    ({ title, skills: grouped }) => `- ${title}: ${grouped.map((skill) => skill.name).join(", ")}`,
  );
  return [LIST_START, ...lines, LIST_END].join("\n");
}

function hookCatalogue(skills, asks) {
  const catalogue = {
    skills: skills.map(({ name, description }) => ({ name, description })),
    asks: asks.map(({ ask, skill, feature, entry }) => ({ ask, skill, ...(feature ? { feature, entry } : {}) })),
  };
  return `${JSON.stringify(catalogue, null, 2)}\n`;
}

function rulesIndex(skills, asks) {
  const groups = skillsByCategory(skills).flatMap(({ title, skills: grouped }) => [
    `### ${title}`,
    "",
    ...grouped.map((skill) => `- ${rulesLink(skill.name)}: ${skill.description}`),
    "",
  ]);
  return [
    "## Skill index",
    "",
    "Before acting on a task, open every skill below whose line matches it. Each topic has one skill; a skill links the",
    "others where they meet. Each link is the skill's file, relative to this one.",
    "",
    ...groups,
    ...featureCatalogue(skills, asks),
    ...asksTable(skills, asks),
  ].join("\n");
}

function llmsText(skills, agents, steps) {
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
    steps.trim(),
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
const asks = readAsks(skills);
const agentsPath = path.join(root, AGENTS_FILE);
// a checkout that turns line endings into CRLF still holds the same index
const agents = readFileSync(agentsPath, "utf8").replace(/\r\n/g, "\n");
const from = agents.indexOf(START);
const to = agents.indexOf(END);
if (from === -1 || to === -1) throw new Error(`${AGENTS_FILE} needs the ${START} and ${END} markers around its skill table.`);
const nextAgents = agents.slice(0, from) + agentsIndex(skills) + agents.slice(to + END.length);
const steps = between(nextAgents, STEPS_START, STEPS_END, AGENTS_FILE).inside;
const nextLlms = llmsText(skills, nextAgents, steps);
const readmePath = path.join(root, README_FILE);
const readme = readFileSync(readmePath, "utf8").replace(/\r\n/g, "\n");
const readmeParts = between(readme, STEPS_START, STEPS_END, README_FILE);
const nextReadme = readmeParts.before + steps + readmeParts.after;
const llmsPath = path.join(root, LLMS_FILE);
const currentLlms = existsSync(llmsPath) ? readFileSync(llmsPath, "utf8").replace(/\r\n/g, "\n") : "";
const nextRules = rulesIndex(skills, asks);
const rulesPath = path.join(root, RULES_INDEX_FILE);
const currentRules = existsSync(rulesPath) ? readFileSync(rulesPath, "utf8").replace(/\r\n/g, "\n") : "";
const worldRulesPath = path.join(root, WORLD_RULES_FILE);
const worldRules = readFileSync(worldRulesPath, "utf8").replace(/\r\n/g, "\n");
const worldParts = between(worldRules, LIST_START, LIST_END, WORLD_RULES_FILE);
const nextWorldRules =
  worldParts.before.slice(0, -LIST_START.length) + skillList(skills) + worldParts.after.slice(LIST_END.length);
const cataloguePath = path.join(root, CATALOGUE_FILE);
const currentCatalogue = existsSync(cataloguePath) ? readFileSync(cataloguePath, "utf8").replace(/\r\n/g, "\n") : "";
const nextCatalogue = hookCatalogue(skills, asks);

if (process.argv.includes("--check")) {
  const stale = [
    nextAgents !== agents && AGENTS_FILE,
    nextLlms !== currentLlms && LLMS_FILE,
    nextRules !== currentRules && RULES_INDEX_FILE,
    nextReadme !== readme && README_FILE,
    nextWorldRules !== worldRules && WORLD_RULES_FILE,
    nextCatalogue !== currentCatalogue && CATALOGUE_FILE,
  ].filter(Boolean);
  if (stale.length > 0) {
    console.error(`${stale.join(" and ")} no longer match skills/ and AGENTS.md. Run npm run skills, then commit the result.`);
    process.exit(1);
  }
  console.log(`Skill index current: ${skills.length} skills.`);
} else {
  writeFileSync(agentsPath, nextAgents);
  writeFileSync(llmsPath, nextLlms);
  writeFileSync(rulesPath, nextRules);
  writeFileSync(readmePath, nextReadme);
  writeFileSync(worldRulesPath, nextWorldRules);
  writeFileSync(cataloguePath, nextCatalogue);
  console.log(
    `Indexed ${skills.length} skills in ${AGENTS_FILE}, ${LLMS_FILE}, ${RULES_INDEX_FILE} and ${WORLD_RULES_FILE}; kit ` +
      `features in ${RULES_INDEX_FILE} and ${CATALOGUE_FILE}; agent steps in ${README_FILE}.`,
  );
}
