// Flags every skill whose cited SDK docs pages changed, or whose SDK version is behind, since the skill was last checked.
import { writeFileSync } from "node:fs";
import { readSkills } from "./skill-files.mjs";

const REPO = "SideQuestVR/BanterSDK";
const API = `https://api.github.com/repos/${REPO}`;
const PAGE_LIMIT = 100;

async function getJson(url) {
  const token = process.env.GH_TOKEN ?? process.env.GITHUB_TOKEN;
  const headers = { accept: "application/vnd.github+json", ...(token ? { authorization: `Bearer ${token}` } : {}) };
  const response = await fetch(url, { headers });
  if (!response.ok) {
    throw new Error(
      `GitHub answered ${response.status} for ${url}. Without a token the API allows 60 calls an hour; set GH_TOKEN (for example GH_TOKEN=$(gh auth token)) and run again.`,
    );
  }
  return response.json();
}

async function docsCommitsSince(since) {
  const commits = [];
  for (let page = 1; ; page += 1) {
    const batch = await getJson(`${API}/commits?path=Docs&since=${since}T00:00:00Z&per_page=${PAGE_LIMIT}&page=${page}`);
    commits.push(...batch);
    if (batch.length < PAGE_LIMIT) return commits;
  }
}

async function changedPages(commit) {
  const detail = await getJson(`${API}/commits/${commit.sha}`);
  return detail.files
    .map((file) => file.filename)
    .filter((name) => name.startsWith("Docs/"))
    .map((name) => name.slice(5));
}

function reviewSkill(skill, changes) {
  const reasons = [];
  // a new SDK version alone changes nothing a skill says; only a change to a page it cites can
  if (!skill.sdkChecked || !skill.sdkCheckedOn) reasons.push("no `sdk-checked` / `sdk-checked-on` in its metadata");
  const touched = changes
    // a check records only its day, so a change that same day may have come after it
    .filter((change) => !skill.sdkCheckedOn || change.date.slice(0, 10) >= skill.sdkCheckedOn)
    .flatMap((change) =>
      change.pages.filter((page) => skill.sdkPages.includes(page)).map((page) => `${page} (${change.sha.slice(0, 7)})`),
    );
  if (touched.length > 0) reasons.push(`cited docs changed: ${[...new Set(touched)].join(", ")}`);
  return reasons;
}

const skills = readSkills();
const oldest =
  skills
    .map((skill) => skill.sdkCheckedOn)
    .filter(Boolean)
    .sort()[0] ?? "2026-01-01";
const changes = [];
for (const commit of await docsCommitsSince(oldest)) {
  changes.push({ sha: commit.sha, date: commit.commit.committer.date, pages: await changedPages(commit) });
}

const flagged = skills
  .map((skill) => ({ skill, reasons: reviewSkill(skill, changes) }))
  .filter((entry) => entry.reasons.length > 0);
const lines = flagged.map(({ skill, reasons }) => `- [${skill.name}](${skill.relative}): ${reasons.join("; ")}`);
const report = flagged.length
  ? `# Skills to review against the SDK\n\nRead each changed page, update the skill, then set its \`sdk-checked\` to the SDK version you read and \`sdk-checked-on\` to today.\n\n${lines.join("\n")}\n`
  : `# Skills to review against the SDK\n\nNo page a skill cites has changed since its check.\n`;

const outFlag = process.argv.indexOf("--out");
if (outFlag !== -1) writeFileSync(process.argv[outFlag + 1], report);
console.log(report);
if (flagged.length > 0) process.exitCode = 1;
