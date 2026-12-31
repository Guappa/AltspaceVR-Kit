// Reads every skill's SKILL.md, its frontmatter and the files beside it, for the scripts that index and review the skills.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";

export const kitRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const SKILLS_DIR = "skills";
// the headings the skill indexes group by, in reading order; every skill names one in its metadata
export const CATEGORIES = JSON.parse(readFileSync(path.join(kitRoot, SKILLS_DIR, "categories.json"), "utf8"));
export const SDK_DOCS_BASE = "https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/";
// the Agent Skills format's limits on the two fields every agent reads
const NAME_LIMIT = 64;
const DESCRIPTION_LIMIT = 1024;
const NAME_FORM = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
// past these an agent reads the skill in parts and misses some; long material moves to a file the skill links
const BODY_LINE_LIMIT = 500;
// about 5,000 tokens, the Agent Skills format's advice
const BODY_CHARACTER_LIMIT = 20_000;

function frontmatter(file, text) {
  const block = /^---\n([\s\S]*?)\n---\n/.exec(text);
  if (!block) throw new Error(`${file} has no frontmatter: start it with ---, name: and description:, then ---.`);
  let fields;
  try {
    fields = parse(block[1]);
  } catch (error) {
    throw new Error(
      `${file} has frontmatter that isn't valid YAML (${error.message}); GitHub and agents can't read it. ` +
        `Quote a value that holds a colon: description: "Use when ...: ...".`,
    );
  }
  if (typeof fields?.name !== "string" || typeof fields?.description !== "string") {
    throw new Error(`${file} needs both name: and description: as text in its frontmatter.`);
  }
  if (!NAME_FORM.test(fields.name))
    throw new Error(`${file} is named "${fields.name}"; a skill's name is lowercase words joined by hyphens.`);
  const body = text.slice(block[0].length);
  const bodyLines = body.split("\n").length;
  if (bodyLines > BODY_LINE_LIMIT)
    throw new Error(
      `${file} has ${bodyLines} lines after its frontmatter; keep it under ${BODY_LINE_LIMIT} by moving long material into a file beside it that the skill links.`,
    );
  if (body.length > BODY_CHARACTER_LIMIT)
    throw new Error(
      `${file} has ${body.length} characters after its frontmatter; keep it under ${BODY_CHARACTER_LIMIT} by moving long material into a file beside it that the skill links.`,
    );
  if (fields.name.length > NAME_LIMIT || fields.description.length > DESCRIPTION_LIMIT) {
    throw new Error(
      `${file} needs a name of at most ${NAME_LIMIT} and a description of at most ${DESCRIPTION_LIMIT} characters.`,
    );
  }
  return fields;
}

function citedSdkPages(text) {
  const escaped = SDK_DOCS_BASE.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
  return [...text.matchAll(new RegExp(`${escaped}([\\w./-]+\\.md)`, "g"))].map((match) => match[1]);
}

// every Markdown file of a skill, its SKILL.md first
export function skillPages(folder) {
  const read = (name) => ({
    relative: `${folder}/${name}`,
    text: readFileSync(path.join(kitRoot, folder, name), "utf8").replace(/\r\n/g, "\n"),
  });
  const beside = readdirSync(path.join(kitRoot, folder)).filter((name) => name.endsWith(".md") && name !== "SKILL.md");
  const [skill, ...others] = ["SKILL.md", ...beside.sort()].map(read);
  // an agent opens only what the skill points it to
  const unlinked = others.find(({ relative }) => !skill.text.includes(`](${path.posix.basename(relative)})`));
  if (unlinked)
    throw new Error(`${skill.relative} never links ${unlinked.relative}; link it and say when to open it, or delete the file.`);
  return [skill, ...others];
}

export function readSkills() {
  return readdirSync(path.join(kitRoot, SKILLS_DIR), { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(path.join(kitRoot, SKILLS_DIR, entry.name, "SKILL.md")))
    .map((entry) => {
      const relative = `${SKILLS_DIR}/${entry.name}/SKILL.md`;
      const pages = skillPages(`${SKILLS_DIR}/${entry.name}`);
      const fields = frontmatter(relative, pages[0].text);
      if (fields.name !== entry.name)
        throw new Error(`${relative} is named "${fields.name}"; a skill's name matches its folder.`);
      const category = fields.metadata?.category;
      if (!CATEGORIES.some(({ id }) => id === category))
        throw new Error(
          `${relative} has category "${category}"; give it one of ${CATEGORIES.map(({ id }) => id).join(", ")} under metadata, as listed in skills/categories.json.`,
        );
      return {
        name: fields.name,
        description: fields.description,
        relative,
        category,
        sdkChecked: fields.metadata?.["sdk-checked"],
        sdkCheckedOn: fields.metadata?.["sdk-checked-on"],
        pages,
        sdkPages: citedSdkPages(pages.map(({ text }) => text).join("\n")),
      };
    })
    .sort((left, right) => left.name.localeCompare(right.name));
}

// the skills under each category heading, in the categories' order
export function skillsByCategory(skills) {
  return CATEGORIES.map(({ id, title }) => ({ title, skills: skills.filter((skill) => skill.category === id) })).filter(
    (group) => group.skills.length > 0,
  );
}
