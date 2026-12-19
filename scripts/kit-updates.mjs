// At most once a day, whether a newer kit release is out than the one the world's page pins, and what it changes.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { hookMessages } from "./hook-messages.mjs";
import { laterRelease, UNITY_PACKAGE, UPDATE_CACHE } from "./kit-status.mjs";
import { leavesWorld } from "./world-links.mjs";

const CHECK_EVERY_MS = 24 * 60 * 60 * 1000;
// a session start waits on these, so a slow or absent network costs seconds at most, once a day
const FETCH_TIMEOUT_MS = 3000;
const GITHUB_PIN = /github(?:\.com[/:]|:)([\w.-]+)\/([\w.-]+?)(?:\.git)?(?:#|$)/;
const RELEASE_TAG = /^v(\d+)\.(\d+)\.(\d+)$/;
const RELEASE_HEADING = /^## \[(\d+\.\d+\.\d+)\]/;
// past this the releases are handed over as headings and breaking entries, so the session's context stays small
const RANGE_CHARS = 5000;

async function fetched(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
  if (!response.ok) throw new Error(`${url} answered ${response.status}`);
  return response;
}

async function latestRelease(owner, repo) {
  const tags = await (await fetched(`https://api.github.com/repos/${owner}/${repo}/tags?per_page=100`)).json();
  return tags
    .map((tag) => RELEASE_TAG.exec(tag.name))
    .filter(Boolean)
    .map((match) => match.slice(1).join("."))
    .reduce((best, version) => (best === null || laterRelease(version, best) ? version : best), null);
}

// The releases after the installed one up to the latest; a long range keeps only headings and breaking entries with their migrations.
function changesBetween(changelog, installed, latest) {
  const releases = [];
  let current = null;
  for (const line of changelog.replace(/\r\n/g, "\n").split("\n")) {
    if (line.startsWith("## ")) {
      const version = RELEASE_HEADING.exec(line)?.[1];
      current = version && laterRelease(version, installed) && !laterRelease(version, latest) ? { version, lines: [line] } : null;
      if (current) releases.push(current);
    } else if (current) current.lines.push(line);
  }
  const whole = releases.map(({ lines }) => lines.join("\n").trim()).join("\n\n");
  if (whole.length <= RANGE_CHARS) return { text: whole, shortened: false };
  // too long to hand over whole: each entry keeps its first line, and a breaking one keeps its migration steps
  const text = releases
    .map(({ lines }) => {
      const kept = [];
      let inBreaking = false;
      for (const line of lines) {
        if (line.startsWith("- ")) inBreaking = line.startsWith("- **Breaking:**");
        else if (!/^\s/.test(line)) inBreaking = false;
        if (line.startsWith("#") || line.startsWith("- ") || inBreaking) kept.push(line);
      }
      return kept.join("\n");
    })
    .join("\n\n");
  return { text, shortened: true };
}

// the world's Unity tools pin moved to the release the page moves to, or null for a world without them
function unityBump(world, latest) {
  const file = path.join(world, "Packages", "manifest.json");
  if (!existsSync(file)) return null;
  const ref = JSON.parse(readFileSync(file, "utf8")).dependencies?.[UNITY_PACKAGE];
  return typeof ref === "string" ? `"${UNITY_PACKAGE}": "${ref.replace(/#.*$/, "")}#v${latest}"` : null;
}

async function updateNote(world, pin, installed) {
  const [, owner, repo] = GITHUB_PIN.exec(pin) ?? [];
  if (!owner) return { latest: null, note: null };
  const latest = await latestRelease(owner, repo);
  if (!latest || !laterRelease(latest, installed)) return { latest: null, note: null };
  const changelog = await (await fetched(`https://raw.githubusercontent.com/${owner}/${repo}/v${latest}/CHANGELOG.md`)).text();
  const bump = `npm install ${pin.replace(/#.*$/, "")}#v${latest}`;
  const unity = unityBump(world, latest);
  const { text: changes, shortened } = changesBetween(changelog, installed, latest);
  const fullChanges = shortened ? `https://github.com/${owner}/${repo}/blob/v${latest}/CHANGELOG.md` : null;
  return { latest, note: hookMessages.kitUpdate({ installed, latest, bump, unity, changes, fullChanges }) };
}

// Offline, rate-limited or any other failure says nothing; the next check is a day later either way.
export async function kitUpdateCheck(world, page, installed, now = Date.now()) {
  const cacheFile = path.join(world, UPDATE_CACHE);
  let cached = null;
  try {
    cached = existsSync(cacheFile) ? JSON.parse(readFileSync(cacheFile, "utf8")) : null;
  } catch {
    // an unreadable cache is checked again, as if there were none
  }
  if (cached && now - cached.checkedAt < CHECK_EVERY_MS) return null;
  // a failed check keeps the release an earlier one found, so the status line goes on naming it
  let found = { latest: cached?.latest ?? null, note: null };
  try {
    const pin = JSON.parse(readFileSync(path.join(page, "package.json"), "utf8")).dependencies?.["altspacevr-kit"];
    if (typeof pin === "string") found = await updateNote(world, pin, installed);
  } catch {
    // offline or rate-limited: the found release stays as it was
  }
  const { latest, note } = found;
  try {
    // a cache linked out of the world would have every session start write over whatever it points at
    if (leavesWorld(world, cacheFile)) return note;
    mkdirSync(path.dirname(cacheFile), { recursive: true });
    writeFileSync(cacheFile, `${JSON.stringify({ checkedAt: now, installed, latest })}\n`);
  } catch {
    // a cache that can't be written only means the next session checks again
  }
  return note;
}
