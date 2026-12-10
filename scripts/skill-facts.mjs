// Finds SDK-owned facts written into skills (versions, sizes, ports, layer numbers, menu paths), which go stale with the SDK.
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { kitRoot, readSkills, SDK_DOCS_BASE } from "./skill-files.mjs";

// what the SDK owns and changes between releases; a skill links the page that states it instead of copying it
const SDK_FACTS = [
  ["a version", /(?<![\d.])\d+\.\d+\.\d+(?![\d.])|\b6000\.\d+/],
  ["a size", /\b\d[\d,.]*\s?(?:KB|MB|GB|KiB|MiB|GiB|bytes?)\b/],
  ["a port", /\b(?:localhost|127\.0\.0\.1):\d+|\bport \d{4,5}\b/i],
  ["a layer number", /\b(?:User)?Layer\s?\d+\b|\blayers? \d+\b|\(\d{1,2}\)/],
  ["a menu path", /\b[A-Z][\w-]*(?: [A-Z&][\w-]*)* > [A-Z][\w-]*/],
  ["a pixel or frame-rate figure", /\b\d[\d,]*\s?(?:px|Hz)\b/],
  ["a platform limit", /\b(?:at most|up to|no more than|a limit of|max(?:imum)? of) \d/i],
  ["a cache time", /\b(?:cache[sd]?|kept|keeps)\b[^.]*\b(?:\d+|one|two|three|four|five|ten) (?:seconds?|minutes?|hours?)\b/i],
];
// a fact the creator measured in the app stays, with the SDK version it held for
const MEASURED = /\(measured(?: on| with)? SDK \d+\.\d+\.\d+\)/;
// a fact owned by another tool (Unity, Bakery, Meta, ffmpeg) links that tool's own docs, which keep it current
const VENDOR_DOCS = /\]\(https:\/\/(?:docs\.unity3d\.com|docs\.unity\.com|geom\.io|developers\.meta\.com|ffmpeg\.org)\//;

// a bullet or paragraph is judged whole, so a fact and the link that owns it may sit on different lines of it
export function passagesOf(text) {
  // the frontmatter is blanked rather than cut, so line numbers stay the file's own
  const body = text.replace(/^---\n[\s\S]*?\n---\n/, (head) => head.replace(/[^\n]/g, "")).split(/\n## SDK docs\n/)[0];
  const passages = [];
  let start = 0;
  const lines = body.split("\n");
  for (let index = 0; index <= lines.length; index++) {
    const line = lines[index];
    const breaks = line === undefined || line.trim() === "" || /^\s*(?:[-*]|\d+\.)\s|^#|^\|/.test(line);
    if (breaks && index > start) {
      passages.push({ line: start + 1, text: lines.slice(start, index).join("\n") });
      start = index;
    }
    if (line !== undefined && line.trim() === "") start = index + 1;
  }
  return passages;
}

export function unlinkedFacts(text) {
  return passagesOf(text).flatMap(({ line, text: passage }) => {
    if (passage.includes(SDK_DOCS_BASE) || VENDOR_DOCS.test(passage) || MEASURED.test(passage)) return [];
    const plain = passage.replace(/`[^`]*`/g, "");
    return SDK_FACTS.filter(([, pattern]) => pattern.test(plain)).map(([label]) => ({ line, label }));
  });
}

export function skillFactFindings() {
  return readSkills().flatMap((skill) =>
    unlinkedFacts(readFileSync(path.join(kitRoot, skill.relative), "utf8").replace(/\r\n/g, "\n")).map(
      ({ line, label }) => `${skill.relative}:${line} ${label}`,
    ),
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const findings = skillFactFindings();
  for (const finding of findings) console.error(finding);
  if (findings.length > 0) {
    console.error(
      `\n${findings.length} SDK fact(s) in skills with no link to the SDK page that owns them. Link that page in the same bullet, or mark a value you measured in the app "(measured on SDK x.y.z)".`,
    );
    process.exit(1);
  }
  console.log("Skills hold methods; every SDK fact links its page.");
}
