import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { moduleSpecifiers } from "./moduleSpecifiers.ts";

const serverWorld = path.join(import.meta.dirname, "..", "src", "world");
// the page's copy of the world's own pure code; WORLD_COPY points elsewhere when the page keeps it in another folder
const DEFAULT_PAGE_WORLD = path.join(import.meta.dirname, "..", "..", "page", "src", "world");
const RELATIVE_PATH = /^\.\.?\//;
const KIT_MATH = "altspacevr-kit/math";

const staysInside = (folder: string, file: string, specifier: string): boolean =>
  RELATIVE_PATH.test(specifier) && !path.relative(folder, path.resolve(folder, path.dirname(file), specifier)).startsWith("..");

const filesIn = (folder: string): string[] =>
  fs.existsSync(folder) ? fs.readdirSync(folder, { recursive: true, encoding: "utf8" }).filter((name) => name.endsWith(".ts")).sort() : [];

// Every way the two copies differ, and every import that reaches outside the folder, so neither side checks a save its own way.
export function worldCopyProblems(serverFolder: string, pageFolder: string): string[] {
  const problems: string[] = [];
  const serverFiles = filesIn(serverFolder);
  const pageFiles = filesIn(pageFolder);
  for (const name of serverFiles) {
    const text = fs.readFileSync(path.join(serverFolder, name), "utf8");
    for (const specifier of moduleSpecifiers(text)) {
      if (specifier === null) problems.push(`${name} imports a path worked out at run time; name a file inside the folder instead`);
      else if (specifier !== KIT_MATH && !staysInside(serverFolder, name, specifier))
        problems.push(`${name} imports ${specifier}, outside the folder; use only local shared files or ${KIT_MATH}`);
    }
    if (!pageFiles.includes(name)) problems.push(`${name} is missing from ${pageFolder}; copy it over`);
    else if (fs.readFileSync(path.join(pageFolder, name), "utf8") !== text)
      problems.push(`${name} differs between ${serverFolder} and ${pageFolder}; copy the one you changed over the other`);
  }
  for (const name of pageFiles) if (!serverFiles.includes(name)) problems.push(`${name} is only in ${pageFolder}; copy it into ${serverFolder}`);
  return problems;
}

export function kitPinProblems(serverPackage: string, pagePackage: string): string[] {
  const problems: string[] = [];
  const tags = [serverPackage, pagePackage].map((file) => {
    try {
      const manifest: unknown = JSON.parse(fs.readFileSync(file, "utf8"));
      const dependencies = manifest && typeof manifest === "object" && "dependencies" in manifest ? manifest.dependencies : null;
      const pin = dependencies && typeof dependencies === "object" && "altspacevr-kit" in dependencies ? dependencies["altspacevr-kit"] : null;
      const tag = typeof pin === "string" ? /#(v\d+\.\d+\.\d+(?:-[\w.-]+)?(?:\+[\w.-]+)?)$/.exec(pin)?.[1] : undefined;
      if (!tag) problems.push(`${file} has no release-tagged altspacevr-kit dependency; pin it to the same #vX.Y.Z release as the other package`);
      return tag;
    } catch (error) {
      problems.push(`Cannot read the kit pin in ${file}: ${error instanceof Error ? error.message : String(error)}; restore a valid package.json with an altspacevr-kit release tag`);
      return undefined;
    }
  });
  if (tags[0] && tags[1] && tags[0] !== tags[1])
    problems.push(`Kit pins differ: ${serverPackage} uses ${tags[0]}, ${pagePackage} uses ${tags[1]}; set both altspacevr-kit dependencies to the same release tag and reinstall in both folders`);
  return problems;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const problems = [
    ...worldCopyProblems(serverWorld, process.env.WORLD_COPY ?? DEFAULT_PAGE_WORLD),
    ...kitPinProblems(path.join(import.meta.dirname, "..", "package.json"), path.join(import.meta.dirname, "..", "..", "page", "package.json")),
  ];
  for (const problem of problems) console.error(`World copy: ${problem}.`);
  if (problems.length === 0) console.log("World copy: the page and the server hold the same src/world and kit release tag.");
  process.exitCode = problems.length > 0 ? 1 : 0;
}
