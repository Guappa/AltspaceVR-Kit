// Reports a newer creator SDK for the kit itself: the docs pages it changed, the skills citing them, and the re-tests.
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { distOf, docsDiff, downloadPackage, isNewer, latestOf, workaroundsDue } from "../checks/sdk-watch.mjs";
import { kitRoot, readSkills } from "./skill-files.mjs";

// the one place the SDK's registry and package are named; a move of either is a change here alone
const SOURCE = JSON.parse(readFileSync(path.join(kitRoot, "checks", "sdk-source.json"), "utf8"));

async function fetchJson(url) {
  const response = await fetch(url).catch(() => null);
  if (!response?.ok) {
    throw new Error(
      `SDK report: ${url} didn't answer (${response ? `HTTP ${response.status}` : "no connection"}); the registry may be down, so the next run tries again.`,
    );
  }
  return response.json();
}

function packageAt(packument, version) {
  const fix = "set every skill's `sdk-checked` to a version the registry lists, then run again.";
  return downloadPackage(distOf(packument, version, fix));
}

// YAML reads an unquoted 4.1 as a number, so each skill's checked version is taken as text
function checkedVersion(skills) {
  return skills
    .map((skill) => skill.sdkChecked && String(skill.sdkChecked))
    .reduce((newest, version) => (version && isNewer(version, newest) ? version : newest), "0.0.0");
}

const skills = readSkills();
const packument = await fetchJson(`${SOURCE.registry.replace(/\/$/, "")}/${SOURCE.package}`);
const latest = latestOf(packument);
const checked = checkedVersion(skills);
const outFlag = process.argv.indexOf("--out");
const out = outFlag === -1 ? null : process.argv[outFlag + 1];
const output = (line) => process.env.GITHUB_OUTPUT && writeFileSync(process.env.GITHUB_OUTPUT, line, { flag: "a" });

if (!isNewer(latest, checked)) {
  console.log(`SDK report: the skills are checked against ${checked}, the newest SDK.`);
  output("status=current\n");
  process.exit(0);
}
const [before, after] = await Promise.all([packageAt(packument, checked), packageAt(packument, latest)]);
const diff = docsDiff(before, after);
const pages = new Set([...diff.added, ...diff.changed, ...diff.removed].map((page) => page.replace(/^Docs\//, "")));
const citing = skills.filter((skill) => skill.sdkPages.some((page) => pages.has(page)));
const workarounds = JSON.parse(readFileSync(path.join(kitRoot, "checks", "sdk-workarounds.json"), "utf8"));
const list = (items) => items.map((item) => `- ${item}`).join("\n") || "- none";
const body = [
  `SDK ${latest} is out; the kit's skills are checked against ${checked}.`,
  "",
  "## Docs pages",
  "",
  `Added:\n${list(diff.added)}`,
  "",
  `Changed:\n${list(diff.changed)}`,
  "",
  `Removed:\n${list(diff.removed)}`,
  "",
  "## Skills citing a changed page",
  "",
  list(citing.map((skill) => `${skill.relative}: ${skill.sdkPages.filter((page) => pages.has(page)).join(", ")}`)),
  "",
  "## Workarounds due for a re-test",
  "",
  list(
    workaroundsDue(workarounds, new Date().toISOString().slice(0, 10))
      // a re-test is due by its review date; listing every one with every release buries the due ones
      .filter(({ overdue }) => overdue)
      .map((item) => `**${item.id}**: ${item.recheck}`),
  ),
  "",
  "Update each listed skill under the methods-only rule (link the page, keep the method), add skills for new pages, set",
  `\`sdk-checked\` to ${latest}, and run \`npm run check\`.`,
].join("\n");
if (out) writeFileSync(out, `${body}\n`);
console.log(body);
output(`status=newer\nlatest=${latest}\n`);
