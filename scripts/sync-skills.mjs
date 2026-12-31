#!/usr/bin/env node
// Copies the kit's skills, world rules and skill hooks into a world where agents look for them; --check reports version skew instead, and hook answers an agent's hook.
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, globSync, lstatSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { wireHooks } from "./hook-agents.mjs";
import { hookMessages } from "./hook-messages.mjs";
import { kitStatus, placeOf, SKILL_HOMES, SKILLS_MANIFEST as MANIFEST, statusReport, UNITY_PACKAGE } from "./kit-status.mjs";
import { kitVersion, pageRoot, runHook, skillHooksOn } from "./skill-hooks.mjs";
import { leavesWorld } from "./world-links.mjs";
import { kitUpdateCheck } from "./kit-updates.mjs";

// a bare clone of the kit has no build output; only its hook runs there, and every world command needs the build
const built = await Promise.all([import("../dist/checks/page-attributes.js"), import("../dist/checks/world-build.js")]).catch(
  () => null,
);
function checks() {
  if (built) return { ...built[0], ...built[1] };
  console.error(
    "The kit's build output is missing, so it can't sync or check a world. Run npm install in the kit, then try again.",
  );
  process.exit(1);
}

const kitScript = fileURLToPath(import.meta.url);
const kitRoot = path.join(path.dirname(kitScript), "..");
const kitSkills = path.join(kitRoot, "skills");
const RULES_HOME = ".agents/altspacevr-kit";
const RULES_FILE = `${RULES_HOME}/RULES.md`;
// each agent's own instruction file at the world's root, from the kit's template: AGENTS.md for most, CLAUDE.md and GEMINI.md import it
const ENTRY_FILES = ["AGENTS.md", "CLAUDE.md", "GEMINI.md"];
const SDK_DOCS_BASE = "https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/";
const SDK_DOCS_LOCAL = "Library/PackageCache/com.sidequest.creator-sdk@*/Docs";
const SDK_PACKAGE = JSON.parse(readFileSync(path.join(kitRoot, "checks", "sdk-source.json"), "utf8")).package;
const UNITY_PIN = /AltspaceVR-Kit\.git\?path=\/unity#v(\d+\.\d+\.\d+)$/i;
// a manifest entry is deleted from its skill home, so it may only name a folder directly inside it
const SKILL_FOLDER = /^[\w-]+$/;
const IGNORE_START = "# altspacevr-kit-skills: the kit's copies, rewritten on every sync";
const IGNORE_END = "# end of altspacevr-kit-skills";

function worldRoot() {
  const flag = process.argv.indexOf("--to");
  if (flag !== -1) return path.resolve(process.argv[flag + 1] ?? ".");
  // a world in a subfolder of its repository is the folder holding the page the sync runs from
  const parent = path.dirname(process.cwd());
  if (path.basename(process.cwd()) === "page" && existsSync(path.join(parent, "ProjectSettings"))) return parent;
  try {
    return execFileSync("git", ["rev-parse", "--show-toplevel"], { encoding: "utf8" }).trim();
  } catch {
    console.error("No world to sync into: run this inside the world's git checkout, or pass --to <world folder>.");
    process.exit(1);
  }
}

function syncedManifest(home) {
  const file = path.join(home, MANIFEST);
  if (!existsSync(file)) return { kit: null, skills: [] };
  const manifest = JSON.parse(readFileSync(file, "utf8"));
  const odd = manifest.skills.filter((name) => !SKILL_FOLDER.test(name));
  if (odd.length > 0) {
    console.error(
      `${file} lists ${odd.join(", ")}, which is not a skill folder in ${home}, so the sync deleted nothing. ` +
        "Delete that manifest and the kit's skill folders beside it, then sync again.",
    );
    process.exit(1);
  }
  return manifest;
}

// the world's installed SDK has its docs on disk; a skill pointing there reads the SDK the world runs, not the newest
function withInstalledDocs(text, skillFile, docsRoot) {
  if (!docsRoot) return text;
  const local = path.relative(path.dirname(skillFile), docsRoot).split(path.sep).join("/");
  return text.split(SDK_DOCS_BASE).join(`${local}/`);
}

function packageManifest(root) {
  const file = path.join(root, "Packages", "manifest.json");
  if (!existsSync(file)) return null;
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch (error) {
    console.error(
      `${file} is not valid JSON (${error.message}), so the kit could not read the world's package pins. ` +
        "Fix the JSON there (a trailing comma or a missing quote is the usual cause) " +
        "or restore it with git checkout -- Packages/manifest.json, then run again.",
    );
    process.exit(1);
  }
}

// Unity's cache can hold several SDK versions; only the pinned one's docs describe the SDK the world runs.
function installedDocs(root, manifest) {
  if (!manifest) return null;
  const pinned = manifest.dependencies?.[SDK_PACKAGE];
  const versionOf = (docs) => {
    const packageFile = path.join(docs, "..", "package.json");
    return existsSync(packageFile) ? JSON.parse(readFileSync(packageFile, "utf8")).version : null;
  };
  return (
    globSync(SDK_DOCS_LOCAL, { cwd: root })
      .map((found) => path.join(root, found))
      .find((docs) => versionOf(docs) === pinned) ?? null
  );
}

// the world's own skills at a kit skill's path, read before any write; asking the disk also catches a case-only clash
function clashesIn(home, names) {
  if (!existsSync(home)) return [];
  const synced = syncedManifest(home).skills;
  return names.filter((name) => !synced.includes(name) && existsSync(path.join(home, name)));
}

// The copies come from the pinned kit, so git ignores them and every checkout syncs its own; the world's own lines stay.
function ignoreCopies(home, names, previous) {
  const file = path.join(home, ".gitignore");
  const text = existsSync(file) ? readFileSync(file, "utf8").replace(/\r\n/g, "\n") : "";
  const start = text.indexOf(IGNORE_START);
  const end = text.indexOf(IGNORE_END);
  const outside = start !== -1 && end > start ? text.slice(0, start) + text.slice(end + IGNORE_END.length) : text;
  const kitLines = new Set([".gitignore", MANIFEST, ...previous.map((name) => `${name}/`)]);
  const own = outside
    .split("\n")
    .filter((line) => !kitLines.has(line))
    .join("\n")
    .trim();
  const block = [IGNORE_START, ...(own ? [] : [".gitignore"]), MANIFEST, ...names.map((name) => `${name}/`), IGNORE_END];
  writeFileSync(file, `${own ? `${own}\n\n` : ""}${block.join("\n")}\n`);
}

function record(home, kit, names, previous) {
  writeFileSync(path.join(home, MANIFEST), `${JSON.stringify({ kit, skills: names }, null, 2)}\n`);
  ignoreCopies(home, names, previous);
}

function syncInto(home, names, version, docsRoot) {
  mkdirSync(home, { recursive: true });
  const previous = syncedManifest(home);
  // listing the old and new copies before touching them lets a sync that stops partway run again over its own copies
  const either = [...new Set([...previous.skills, ...names])];
  record(home, previous.kit, either, previous.skills);
  for (const name of previous.skills) rmSync(path.join(home, name), { recursive: true, force: true });
  for (const name of names) {
    cpSync(path.join(kitSkills, name), path.join(home, name), { recursive: true });
    if (docsRoot) {
      for (const page of globSync("**/*.md", { cwd: path.join(home, name) })) {
        const file = path.join(home, name, page);
        writeFileSync(file, withInstalledDocs(readFileSync(file, "utf8"), file, docsRoot));
      }
    }
  }
  record(home, version, names, either);
}

function syncRules(root) {
  const home = path.join(root, RULES_HOME);
  mkdirSync(home, { recursive: true });
  writeFileSync(path.join(home, "RULES.md"), readFileSync(path.join(kitRoot, "rules", "WORLD.md"), "utf8"));
  writeFileSync(path.join(home, "SKILL-INDEX.md"), readFileSync(path.join(kitRoot, "rules", "SKILL-INDEX.md"), "utf8"));
  writeFileSync(path.join(home, ".gitignore"), "*\n");
}

// A world without an agent's entry file gets the template's; a world's own is never touched, only named when it points nowhere.
function addEntryFiles(root) {
  const added = [];
  const unpointed = [];
  for (const name of ENTRY_FILES) {
    const file = path.join(root, name);
    if (!lstatSync(file, { throwIfNoEntry: false })) {
      writeFileSync(file, readFileSync(path.join(kitRoot, "template", name), "utf8"));
      added.push(name);
      continue;
    }
    const text = readFileSync(file, "utf8");
    if (!text.includes(RULES_FILE) && (name === "AGENTS.md" || !text.includes("AGENTS.md"))) unpointed.push(name);
  }
  return { added, unpointed };
}

function checkCopy(root, relative, source, docsRoot) {
  const installed = path.join(root, relative);
  if (leavesWorld(root, installed)) return `${relative} links outside the world`;
  const expected = docsRoot
    ? Buffer.from(withInstalledDocs(readFileSync(source, "utf8"), installed, docsRoot))
    : readFileSync(source);
  const stat = lstatSync(installed, { throwIfNoEntry: false });
  if (!stat?.isFile() || stat.size !== expected.length || !expected.equals(readFileSync(installed)))
    return `${relative} is missing or differs from the kit`;
  return null;
}

function checkHome(root, home, version, names, docsRoot) {
  const folder = path.join(root, home);
  if (existsSync(folder) && leavesWorld(root, folder)) return `${home} links outside the world`;
  const file = path.join(folder, MANIFEST);
  if (!existsSync(file)) return `${home} is not synced`;
  if (leavesWorld(root, file)) return `${home}'s skill manifest links outside the world`;
  let recorded;
  try {
    recorded = JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return `${home} has an unreadable skill manifest`;
  }
  if (recorded?.kit !== version) return `${home} is not synced to ${version}`;
  if (
    !Array.isArray(recorded.skills) ||
    recorded.skills.length !== names.length ||
    !names.every((name) => recorded.skills.includes(name))
  )
    return `${home} has an incomplete skill manifest`;
  for (const name of names) {
    const skill = path.join(kitSkills, name);
    for (const entry of readdirSync(skill, { recursive: true, withFileTypes: true })) {
      if (!entry.isFile()) continue;
      const source = path.join(entry.parentPath, entry.name);
      const file = path.relative(skill, source).split(path.sep).join("/");
      // syncInto rewrites the SDK links in every Markdown file
      const problem = checkCopy(root, `${home}/${name}/${file}`, source, file.endsWith(".md") ? docsRoot : null);
      if (problem) return problem;
    }
  }
  return null;
}

function checkInstall(root, version, names) {
  for (const warning of checks().templateDrift(root)) console.warn(`Template drift: ${warning}`);
  const stampProblem = checks().kitStampProblem(root);
  if (stampProblem) {
    console.error(stampProblem);
    process.exitCode = 1;
  }
  const pageProblem = checks().checkPageAttributes(checks().worldPageFile(root));
  if (pageProblem) {
    console.error(pageProblem);
    process.exitCode = 1;
  }
  const manifest = packageManifest(root);
  const docsRoot = installedDocs(root, manifest);
  const homes = SKILL_HOMES.map((home) => checkHome(root, home, version, names, docsRoot)).filter(Boolean);
  for (const [copy, source] of [
    ["RULES.md", "WORLD.md"],
    ["SKILL-INDEX.md", "SKILL-INDEX.md"],
  ]) {
    const problem = checkCopy(root, `${RULES_HOME}/${copy}`, path.join(kitRoot, "rules", source));
    if (problem) homes.push(problem);
  }
  const ref = manifest?.dependencies?.[UNITY_PACKAGE];
  const unity = typeof ref === "string" ? UNITY_PIN.exec(ref)?.[1] : undefined;
  const pagePin = checks().pinnedKitVersion(root);
  const skew = [
    pagePin &&
      pagePin !== version &&
      `page/package.json pins v${pagePin}, but the installed kit is v${version}; run npm install in page/ and sync again`,
    homes.length && `${homes.join("; ")}; review any local edits, then run npx --no -- altspacevr-kit-skills in page/`,
    ref !== undefined &&
      !unity &&
      `the Unity package ref is ${JSON.stringify(ref)}, not a kit release tag; set Packages/manifest.json to ` +
        `https://github.com/<account>/AltspaceVR-Kit.git?path=/unity#v${version} (a local file: ref is for kit ` +
        "development only and fails this check on purpose)",
    unity && unity !== version && `the Unity package is pinned at v${unity}; set Packages/manifest.json to #v${version}`,
  ].filter(Boolean);
  if (skew.length === 0) {
    if (!pageProblem && !stampProblem)
      console.log(
        `AltspaceVR-Kit ${version}: page, skills${unity ? " and Unity package" : ""} agree; world-asset and kit stamp are valid.`,
      );
    return;
  }
  console.error(`AltspaceVR-Kit: the page is on ${version}, but ${skew.join(", and ")}.`);
  process.exit(1);
}

function syncHooks(root) {
  const enabled = skillHooksOn(pageRoot(root));
  let touched;
  try {
    touched = wireHooks(root, kitScript, enabled);
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
  console.log(enabled ? hookMessages.wired(touched) : hookMessages.unwired(touched));
}

function syncWorld(root, names, version) {
  const docsRoot = installedDocs(root, packageManifest(root));
  const homes = SKILL_HOMES.map((home) => path.join(root, home));
  const pageFile = checks().worldPageFile(root);
  const buildFile = path.join(root, "page/build.mjs");
  const linkedOut = [...homes, path.join(root, RULES_HOME), pageFile, buildFile].filter((home) => leavesWorld(root, home));
  for (const home of linkedOut) {
    console.error(
      `${home} is a link to a folder outside the world, so the sync wrote nothing; make it a plain folder, then sync again.`,
    );
  }
  if (linkedOut.length > 0) process.exit(1);
  const clashes = homes.map((home) => [home, clashesIn(home, names)]).filter(([, clash]) => clash.length > 0);
  for (const [home, clash] of clashes) {
    console.error(`${home} already has its own ${clash.join(", ")}; rename the world's copy, then sync again.`);
  }
  if (clashes.length > 0) process.exit(1);
  for (const home of homes) syncInto(home, names, version, docsRoot);
  syncRules(root);
  if (!lstatSync(pageFile, { throwIfNoEntry: false })) {
    mkdirSync(path.dirname(pageFile), { recursive: true });
    cpSync(path.join(kitRoot, "template", "WebRoot", "index.html"), pageFile, { errorOnExist: true, force: false });
    console.log(`Added ${pageFile} from the kit's page template.`);
  }
  const pageProblem = checks().checkPageAttributes(pageFile);
  if (pageProblem) console.warn(pageProblem);
  if (!lstatSync(buildFile, { throwIfNoEntry: false })) {
    mkdirSync(path.dirname(buildFile), { recursive: true });
    cpSync(path.join(kitRoot, "template/page/build.mjs"), buildFile, { errorOnExist: true, force: false });
    console.log(`Added ${buildFile} from the kit's build template.`);
  }
  const { added, unpointed } = addEntryFiles(root);
  const docs = docsRoot ? ", linked to the installed SDK's docs" : "";
  console.log(`Synced ${names.length} skills and the world rules from AltspaceVR-Kit ${version}${docs}.`);
  if (added.length > 0) console.log(`Added ${added.join(", ")} from the kit's template, pointing agents at ${RULES_FILE}.`);
  if (unpointed.length > 0)
    console.log(
      `${unpointed.join(", ")}: no mention of ${RULES_FILE}, so an agent reading only that file misses the kit's rules ` +
        `and skill index. Add a line telling agents to read ${RULES_FILE} (CLAUDE.md and GEMINI.md can import it with @${RULES_FILE}).`,
    );
  syncHooks(root);
  console.log(hookMessages.restart(root));
}

async function printStatus(root) {
  const version = kitVersion();
  const page = pageRoot(root);
  await kitUpdateCheck(root, page, version);
  const status = kitStatus(placeOf(root), version, { page, hooksOn: skillHooksOn(page) });
  console.log(statusReport(version, status));
  if (status.problems.length > 0) process.exit(1);
}

if (process.argv[2] === "hook") process.stdout.write(await runHook(process.argv[3], readFileSync(0, "utf8")));
else if (process.argv[2] === "status") await printStatus(worldRoot());
else {
  const names = readdirSync(kitSkills, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
  const { version } = JSON.parse(readFileSync(path.join(kitRoot, "package.json"), "utf8"));
  const root = worldRoot();
  if (process.argv.includes("--check")) checkInstall(root, version, names);
  else syncWorld(root, names, version);
}
