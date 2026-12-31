// Finds kit files and functions the guidance names that the kit doesn't hold, so no agent goes looking for them.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { kitRoot } from "./skill-files.mjs";

const GUIDANCE = ["skills/*.md", "docs/*.md", "rules/WORLD.md", "ARCHITECTURE.md", "README.md"];
const KIT_CODE = ["src", "build", "checks", "scripts", "unity", "tools", "template", "package.json"];
const CODE_SPAN = /`[^`\n]+`/g;
// a name in angle brackets is a placeholder for the reader's own
const CODE_FILE = /(?<![\w./<-])[\w./-]+\.(?:cs|shader|hlsl|py|mjs)\b/g;
const KIT_FUNCTION = /\bkit's(?:\s+own)?\s+`([A-Za-z_]\w*)[^`]*`/g;
// code files the guidance may name although the kit doesn't hold them, each with where it comes from
const HELD_ELSEWHERE = new Map([
  ["VsStubsAllowed.cs", "the SDK"],
  ["PictureMap.hlsl", "written out in light-a-wall-from-a-video"],
]);

function lineAt(text, index) {
  return text.slice(0, index).split("\n").length;
}

export function unknownNames(text, kitFiles, kitWords) {
  const files = [...text.matchAll(CODE_SPAN)]
    .flatMap((span) => [...span[0].matchAll(CODE_FILE)].map(([name]) => ({ index: span.index, name })))
    .filter(({ name }) => {
      const file = path.posix.basename(name);
      return !kitFiles.has(file) && !HELD_ELSEWHERE.has(file);
    });
  const functions = [...text.matchAll(KIT_FUNCTION)]
    .map(({ index, 1: name }) => ({ index, name }))
    .filter(({ name }) => !kitWords.has(name));
  return [...files, ...functions]
    .map(({ index, name }) => ({ line: lineAt(text, index), name }))
    .sort((left, right) => left.line - right.line);
}

function trackedFiles(patterns) {
  return execFileSync("git", ["ls-files", "--", ...patterns], { cwd: kitRoot, encoding: "utf8" })
    .split("\n")
    .filter(Boolean);
}

function readKitFile(file) {
  return readFileSync(path.join(kitRoot, file), "utf8").replace(/\r\n/g, "\n");
}

export function skillNameFindings() {
  const code = trackedFiles(KIT_CODE);
  const kitFiles = new Set(code.map((file) => path.posix.basename(file)));
  const kitWords = new Set(code.flatMap((file) => readKitFile(file).match(/[A-Za-z_]\w*/g) ?? []));
  return trackedFiles(GUIDANCE).flatMap((file) =>
    unknownNames(readKitFile(file), kitFiles, kitWords).map(({ line, name }) => `${file}:${line} ${name}`),
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const findings = skillNameFindings();
  for (const finding of findings) console.error(finding);
  if (findings.length > 0) {
    console.error(
      `\n${findings.length} name(s) the kit doesn't hold. Correct a renamed one, or describe what the world writes itself without a file name. A file that comes from elsewhere goes in HELD_ELSEWHERE in scripts/skill-names.mjs.`,
    );
    process.exit(1);
  }
  console.log("Every kit file and function the guidance names exists.");
}
