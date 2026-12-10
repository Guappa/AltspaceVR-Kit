#!/usr/bin/env node
// Copies the kit's skills and world rules into a world where agents look for them; --check reports version skew instead.
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, globSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const kitRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const kitSkills = path.join(kitRoot, "skills");
// .agents/skills serves Codex, Gemini CLI, Copilot and Cursor; .claude/skills serves Claude Code.
const SKILL_HOMES = [".agents/skills", ".claude/skills"];
const MANIFEST = ".altspacevr-kit-skills.json";
const RULES_HOME = ".agents/altspacevr-kit";
const SDK_DOCS_BASE = "https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/";
const SDK_DOCS_LOCAL = "Library/PackageCache/com.sidequest.creator-sdk@*/Docs";
const UNITY_PIN = /AltspaceVR-Kit\.git\?path=\/unity#v(\d+\.\d+\.\d+)/i;

function worldRoot() {
  const flag = process.argv.indexOf("--to");
  if (flag !== -1) return path.resolve(process.argv[flag + 1] ?? ".");
  try {
    return execFileSync("git", ["rev-parse", "--show-toplevel"], { encoding: "utf8" }).trim();
  } catch {
    console.error("No world to sync into: run this inside the world's git checkout, or pass --to <world folder>.");
    process.exit(1);
  }
}

function previouslySynced(home) {
  const file = path.join(home, MANIFEST);
  return existsSync(file) ? JSON.parse(readFileSync(file, "utf8")).skills : [];
}

// the world's installed SDK has its docs on disk; a skill pointing there reads the SDK the world runs, not the newest
function pointAtInstalledDocs(skillFile, docsRoot) {
  const text = readFileSync(skillFile, "utf8");
  const local = path.relative(path.dirname(skillFile), docsRoot).split(path.sep).join("/");
  writeFileSync(skillFile, text.split(SDK_DOCS_BASE).join(`${local}/`));
}

// the world's own skills at a kit skill's path, read before any write; asking the disk also catches a case-only clash
function clashesIn(home, names) {
  if (!existsSync(home)) return [];
  const synced = previouslySynced(home);
  return names.filter((name) => !synced.includes(name) && existsSync(path.join(home, name)));
}

function syncInto(home, names, version, docsRoot) {
  mkdirSync(home, { recursive: true });
  for (const name of previouslySynced(home)) rmSync(path.join(home, name), { recursive: true, force: true });
  for (const name of names) {
    cpSync(path.join(kitSkills, name), path.join(home, name), { recursive: true });
    if (docsRoot) pointAtInstalledDocs(path.join(home, name, "SKILL.md"), docsRoot);
  }
  writeFileSync(path.join(home, MANIFEST), `${JSON.stringify({ kit: version, skills: names }, null, 2)}\n`);
  // The copies come from the pinned kit, so git ignores them and every checkout syncs its own.
  writeFileSync(path.join(home, ".gitignore"), [".gitignore", MANIFEST, ...names.map((name) => `${name}/`)].join("\n") + "\n");
}

function syncRules(root) {
  const home = path.join(root, RULES_HOME);
  mkdirSync(home, { recursive: true });
  const rules = ["WORLD.md", "SKILL-INDEX.md"].map((file) => readFileSync(path.join(kitRoot, "rules", file), "utf8"));
  writeFileSync(path.join(home, "RULES.md"), rules.join("\n"));
  writeFileSync(path.join(home, ".gitignore"), "*\n");
}

function checkInstall(root, version) {
  const synced = path.join(root, SKILL_HOMES[0], MANIFEST);
  const skills = existsSync(synced) ? JSON.parse(readFileSync(synced, "utf8")).kit : null;
  const manifest = path.join(root, "Packages", "manifest.json");
  const unity = existsSync(manifest) ? (UNITY_PIN.exec(readFileSync(manifest, "utf8"))?.[1] ?? null) : null;
  const skew = [
    skills !== null && skills !== version && `the synced skills are from ${skills}; run npx altspacevr-kit-skills in page/`,
    unity !== null && unity !== version && `the Unity package is pinned at v${unity}; set Packages/manifest.json to #v${version}`,
  ].filter(Boolean);
  if (skew.length === 0) {
    console.log(`AltspaceVR-Kit ${version}: page, skills${unity ? " and Unity package" : ""} agree.`);
    return;
  }
  console.error(`AltspaceVR-Kit: the page is on ${version}, but ${skew.join(", and ")}.`);
  process.exit(1);
}

const names = readdirSync(kitSkills, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)
  .sort();
const { version } = JSON.parse(readFileSync(path.join(kitRoot, "package.json"), "utf8"));
const root = worldRoot();
if (process.argv.includes("--check")) checkInstall(root, version);
else {
  const docsRoot = globSync(SDK_DOCS_LOCAL, { cwd: root }).map((found) => path.join(root, found))[0] ?? null;
  const homes = SKILL_HOMES.map((home) => path.join(root, home));
  const clashes = homes.map((home) => [home, clashesIn(home, names)]).filter(([, clash]) => clash.length > 0);
  for (const [home, clash] of clashes) {
    console.error(`${home} already has its own ${clash.join(", ")}; rename the world's copy, then sync again.`);
  }
  if (clashes.length > 0) process.exit(1);
  for (const home of homes) syncInto(home, names, version, docsRoot);
  syncRules(root);
  const docs = docsRoot ? ", linked to the installed SDK's docs" : "";
  console.log(`Synced ${names.length} skills and the world rules from AltspaceVR-Kit ${version}${docs}.`);
}
