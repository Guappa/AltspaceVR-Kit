import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const serverWorld = path.join(import.meta.dirname, "..", "src", "world");
// the page's copy of the world's own pure code; WORLD_COPY points elsewhere when the page keeps it in another folder
const DEFAULT_PAGE_WORLD = path.join(import.meta.dirname, "..", "..", "page", "src", "world");
const RELATIVE_IMPORT = /\bfrom\s*["'](\.[^"']+)["']/g;

const filesIn = (folder: string): string[] =>
  fs.existsSync(folder) ? fs.readdirSync(folder, { recursive: true, encoding: "utf8" }).filter((name) => name.endsWith(".ts")).sort() : [];

// Every way the two copies differ, and every import that reaches outside the folder, so neither side checks a save its own way.
export function worldCopyProblems(serverFolder: string, pageFolder: string): string[] {
  const problems: string[] = [];
  const serverFiles = filesIn(serverFolder);
  const pageFiles = filesIn(pageFolder);
  for (const name of serverFiles) {
    const text = fs.readFileSync(path.join(serverFolder, name), "utf8");
    for (const [, specifier] of text.matchAll(RELATIVE_IMPORT))
      if (path.relative(serverFolder, path.resolve(serverFolder, path.dirname(name), specifier!)).startsWith(".."))
        problems.push(`${name} imports ${specifier}, outside the folder; keep the world's shared code to itself`);
    if (!pageFiles.includes(name)) problems.push(`${name} is missing from ${pageFolder}; copy it over`);
    else if (fs.readFileSync(path.join(pageFolder, name), "utf8") !== text)
      problems.push(`${name} differs between ${serverFolder} and ${pageFolder}; copy the one you changed over the other`);
  }
  for (const name of pageFiles) if (!serverFiles.includes(name)) problems.push(`${name} is only in ${pageFolder}; copy it into ${serverFolder}`);
  return problems;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const problems = worldCopyProblems(serverWorld, process.env.WORLD_COPY ?? DEFAULT_PAGE_WORLD);
  for (const problem of problems) console.error(`World copy: ${problem}.`);
  if (problems.length === 0) console.log("World copy: the page and the server hold the same src/world.");
  process.exitCode = problems.length > 0 ? 1 : 0;
}
