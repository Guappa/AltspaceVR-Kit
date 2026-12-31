// Where a session sits against its world, and whether the world's skills and hooks match the installed kit: one check for the start line and the status command.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { agentsWired } from "./hook-agents.mjs";
import { hookMessages } from "./hook-messages.mjs";

// .agents/skills serves Codex, Gemini CLI, Copilot and Cursor; .claude/skills serves Claude Code.
export const SKILL_HOMES = [".agents/skills", ".claude/skills"];
export const SKILLS_MANIFEST = ".altspacevr-kit-skills.json";
// the kit's Unity tools in the world's Packages/manifest.json, pinned to the same release as the page
export const UNITY_PACKAGE = "com.altspacevr-kit.creator-tools";
// a world is a folder the kit has synced its rules into
export const WORLD_MARK = ".agents/altspacevr-kit/RULES.md";
// the daily kit release check's answer, kept for every later start line and status run until the pin moves
export const UPDATE_CACHE = ".agents/altspacevr-kit/update-check.json";

const RELEASE = /^\d+\.\d+\.\d+$/;
export const laterRelease = (left, right) => {
  const [leftParts, rightParts] = [left, right].map((version) => version.split(".").map(Number));
  for (let index = 0; index < 3; index++) if (leftParts[index] !== rightParts[index]) return leftParts[index] > rightParts[index];
  return false;
};

const PINNED_RELEASE = /#v(\d+\.\d+\.\d+)$/;

// the kit release the page's package.json pins, or null for a branch, a local folder or a file that can't be read
function pinnedRelease(page) {
  try {
    const { dependencies, devDependencies } = JSON.parse(readFileSync(path.join(page, "package.json"), "utf8"));
    const pin = dependencies?.["altspacevr-kit"] ?? devDependencies?.["altspacevr-kit"];
    return PINNED_RELEASE.exec(pin)?.[1] ?? null;
  } catch {
    return null;
  }
}

// The release the world is written for: a pin moved on another computer runs ahead of the kit installed on this one.
export function worldRelease(page, version) {
  const pinned = pinnedRelease(page);
  return pinned && laterRelease(pinned, version) ? pinned : version;
}

// the newer release the last check found, while the page still pins an older one
function knownUpdate(root, version) {
  try {
    const { latest } = JSON.parse(readFileSync(path.join(root, UPDATE_CACHE), "utf8"));
    return typeof latest === "string" && RELEASE.test(latest) && laterRelease(latest, version) ? latest : null;
  } catch {
    return null;
  }
}

const isWorld = (folder) => existsSync(path.join(folder, WORLD_MARK));
// a clone of the kit's own repository, where a session works on the kit or on a creator's ask with no world yet
const isKitCheckout = (folder) =>
  existsSync(path.join(folder, "rules/WORLD.md")) && existsSync(path.join(folder, "skills/asks.json"));
// the build output exists once the kit is installed; a bare clone of the kit has none, and needs it only inside a world
const consoleAudit = await import("../dist/checks/console-audit.js").catch(() => null);

// The world a folder belongs to, and whether the folder is that world's root, inside it, or a folder holding worlds.
export function placeOf(cwd) {
  for (let folder = cwd; ; folder = path.dirname(folder)) {
    if (isWorld(folder)) return { root: folder, from: cwd, inRoot: folder === cwd };
    if (path.dirname(folder) === folder) break;
  }
  const below = existsSync(cwd)
    ? readdirSync(cwd, { withFileTypes: true })
        .filter((entry) => entry.isDirectory() && isWorld(path.join(cwd, entry.name)))
        .map((entry) => path.join(cwd, entry.name))
    : [];
  return { root: null, from: cwd, below, kit: isKitCheckout(cwd) };
}

function syncedVersion(root, home) {
  try {
    return JSON.parse(readFileSync(path.join(root, home, SKILLS_MANIFEST), "utf8")).kit ?? null;
  } catch {
    return null;
  }
}

// The facts, and a fix for each one that is wrong; only a session's start, naming its agent, checks the folder it began in.
export function kitStatus(place, version, { page, hooksOn, sessionAgent = null }) {
  if (!place.root) return { problems: [hookMessages.statusNoWorld(place)], facts: [] };
  const skills = SKILL_HOMES.map((home) => ({ home, kit: syncedVersion(place.root, home) }));
  const wired = agentsWired(place.root);
  const pinned = pinnedRelease(page);
  const problems = [
    ...(pinned !== null && pinned !== version ? [hookMessages.statusNotInstalled(pinned, version)] : []),
    ...skills.filter(({ kit }) => kit === null).map(({ home }) => hookMessages.statusNotSynced(home)),
    ...skills.filter(({ kit }) => kit !== null && kit !== version).map(({ home, kit }) => hookMessages.statusSkew(home, kit)),
    ...(hooksOn && wired.length === 0 ? [hookMessages.statusNotWired()] : []),
    ...(sessionAgent !== null && !place.inRoot ? [hookMessages.statusOutsideRoot(place.root)] : []),
  ];
  const facts = [
    ...(skills[0].kit ? [hookMessages.statusSkills(skills[0].kit)] : []),
    hookMessages.statusHooks(hooksOn, wired, sessionAgent),
    ...(sessionAgent !== null && place.inRoot ? [hookMessages.statusFolderOk()] : []),
  ];
  const latest = knownUpdate(place.root, worldRelease(page, version));
  return {
    problems,
    facts,
    console: consoleAudit?.consoleStatus(place.root) ?? null,
    update: latest ? hookMessages.statusUpdate(latest) : null,
  };
}

// The start line names only what is wrong when anything is; the status command names everything.
export const statusLine = (version, { problems, facts, console, update }) =>
  hookMessages.statusLine(version, [
    ...(problems.length > 0 ? problems : facts),
    ...(console ? [console] : []),
    ...(update ? [update] : []),
  ]);

export const statusReport = (version, { problems, facts, console, update }) =>
  hookMessages.statusLine(version, [...facts, ...problems, ...(console ? [console] : []), ...(update ? [update] : [])]);
