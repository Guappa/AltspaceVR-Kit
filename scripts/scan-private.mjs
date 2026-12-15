// Fails on anything that would be a leak once this repository is public.
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const SKIP_DIRS = new Set(["node_modules", ".git", "dist", ".claude", "coverage"]);
const TERMS_FILE = ".private-terms";
// The list of terms and the scan that loads it name what they look for; nothing else may.
const NOT_SCANNED = new Set([TERMS_FILE, "scripts/scan-private.mjs"]);
// these name the account the repository lives under (GitHub reads it, installs fetch from it); the shapes still apply
const OWNER_FILES = new Set([".github/CODEOWNERS", ".github/ISSUE_TEMPLATE/config.yml", "README.md"]);
const BINARY = /\.(webp|png|jpe?g|gif|ico|pdf|zip|gz|woff2?)$/i;

// Shapes, not names: these mean the same thing in anyone's checkout.
const SHAPES = [
  ["a credential", /(gh[pousr]_[A-Za-z0-9]{16,}|(?<![A-Za-z0-9])sk-[A-Za-z0-9_-]{20,}|-----BEGIN [A-Z ]*PRIVATE KEY-----)/],
  // A Windows path in source or JSON is written with its separators doubled.
  [
    "a real home directory",
    /([A-Za-z]:[\\/]{1,2}Users[\\/]{1,2}(?!(?:your?|user|USER|me)[\\/])[A-Za-z0-9 ._-]{2,}[\\/]|\/home\/(?!(?:user|you|me|node)\/)[a-z0-9._-]{2,}\/|\/Users\/(?!(?:you|user|me)\/)[A-Za-z0-9 ._-]{2,}\/)/,
  ],
  ["an 8.3 short path", /[\\/][A-Za-z0-9]+~[0-9][\\/]/],
];

function localTerms() {
  const file = path.join(root, TERMS_FILE);
  if (!existsSync(file)) return [];
  return readFileSync(file, "utf8")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("#"));
}

function walk(directory) {
  const found = [];
  for (const entry of readdirSync(directory)) {
    if (SKIP_DIRS.has(entry)) continue;
    const full = path.join(directory, entry);
    if (statSync(full).isDirectory()) found.push(...walk(full));
    else found.push(full);
  }
  return found;
}

// What git would publish: every file it tracks, and every new one it does not ignore.
function publishable() {
  try {
    const listed = execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard"], {
      cwd: root,
      encoding: "utf8",
    });
    const files = listed.split("\0").filter((file) => file && existsSync(path.join(root, file)));
    return files.filter((file) => !BINARY.test(file)).map((file) => path.join(root, file));
  } catch {
    // Outside a checkout, an archive somebody downloaded for one, what is under the root is what there is to read.
    return walk(root).filter((file) => !BINARY.test(file));
  }
}

function lineOf(text, index) {
  return text.slice(0, index).split("\n").length;
}

function repositoryOwner() {
  try {
    const remote = execFileSync("git", ["remote", "get-url", "origin"], { cwd: root, encoding: "utf8" });
    return /github\.com[:/]([^/]+)\//.exec(remote)?.[1] ?? null;
  } catch {
    return null;
  }
}

function scan() {
  const terms = localTerms();
  const findings = [];
  for (const file of publishable()) {
    const relative = path.relative(root, file).split(path.sep).join("/");
    if (NOT_SCANNED.has(relative)) continue;
    const text = readFileSync(file, "utf8");
    for (const [label, pattern] of SHAPES) {
      const match = pattern.exec(text);
      if (match) findings.push({ file: relative, line: lineOf(text, match.index), label });
    }
    const owner = OWNER_FILES.has(relative) ? repositoryOwner() : null;
    // blanked to its own length, so an index into what is left is still a line in the file
    const lower = (owner ? text.split(owner).join(" ".repeat(owner.length)) : text).toLowerCase();
    for (const term of terms) {
      const at = lower.indexOf(term.toLowerCase());
      if (at !== -1) findings.push({ file: relative, line: lineOf(text, at), label: `a private term (${term.slice(0, 2)}***)` });
    }
  }
  return { findings, termCount: terms.length };
}

const { findings, termCount } = scan();
for (const finding of findings) console.error(`${finding.file}:${finding.line}  ${finding.label}`);
if (findings.length > 0) {
  console.error(`\n${findings.length} would leak once this repository is public. Remove them, or use an invented example.`);
  process.exit(1);
}
console.log(`Clean. Shapes checked everywhere, plus ${termCount} local terms from ${TERMS_FILE}.`);
